-- Harden order target validation and idempotent request replay.
-- Existing migrations are intentionally left unchanged.

-- Explicit host allowlist for supported social platforms. Keep this list in one
-- place so adding/removing supported domains is an auditable migration change.
create or replace function public.is_allowed_order_target_host(p_host text)
returns boolean
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select p_host = lower(p_host)
    and p_host ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$'
    and (
      p_host = any (array[
        'instagram.com', 'tiktok.com', 'youtube.com', 'youtu.be',
        'facebook.com', 'fb.watch', 'x.com', 'twitter.com'
      ]::text[])
      or p_host like '%.instagram.com'
      or p_host like '%.tiktok.com'
      or p_host like '%.youtube.com'
      or p_host like '%.youtu.be'
      or p_host like '%.facebook.com'
      or p_host like '%.fb.watch'
      or p_host like '%.x.com'
      or p_host like '%.twitter.com'
    );
$$;

create or replace function public.is_valid_order_target(p_target text)
returns boolean
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  v_normalized text := lower(btrim(p_target));
  v_host text;
begin
  -- Raw whitespace must be percent-encoded. Only HTTPS and the default HTTPS
  -- port are accepted; user-info, arbitrary ports, IPs, and lookalike domains fail.
  if v_normalized !~ '^https://' or v_normalized ~ '[[:space:]]' then
    return false;
  end if;

  -- Capture an ASCII DNS hostname, optional :443, and a URL path/query/fragment
  -- delimiter (or end). The pattern intentionally rejects user-info and other ports.
  v_host := substring(v_normalized from '^https://([a-z0-9.-]+)(:443)?([/?#]|$)');
  if v_host is null then
    return false;
  end if;

  return public.is_allowed_order_target_host(v_host);
end;
$$;

-- Helpers are callable only by their owner and security-definer callers.
revoke all on function public.is_allowed_order_target_host(text) from public, anon, authenticated, service_role;
revoke all on function public.is_valid_order_target(text) from public, anon, authenticated, service_role;

-- CREATE OR REPLACE retains place_order's owner; grant the owner only the helper
-- permission needed by that SECURITY DEFINER RPC, without exposing it to clients.
do $helper_owner_grant$
declare
  v_function_owner name;
begin
  select r.rolname into v_function_owner
  from pg_catalog.pg_proc p
  join pg_catalog.pg_roles r on r.oid = p.proowner
  where p.oid = 'public.place_order(uuid,text,integer,uuid)'::pg_catalog.regprocedure;
  execute pg_catalog.format(
    'grant execute on function public.is_valid_order_target(text) to %I',
    v_function_owner
  );
  execute pg_catalog.format(
    'grant execute on function public.is_allowed_order_target_host(text) to %I',
    v_function_owner
  );
end;
$helper_owner_grant$;

create or replace function public.place_order(
  p_service_id uuid,
  p_target text,
  p_quantity integer,
  p_idempotency_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_target text := btrim(p_target);
  v_service public.services%rowtype;
  v_category_id uuid;
  v_wallet public.wallets%rowtype;
  v_existing public.orders%rowtype;
  v_charge bigint;
  v_balance_after bigint;
  v_order_id uuid;
begin
  if v_user_id is null or not public.is_active_customer() then
    raise exception 'Active customer account required';
  end if;
  if p_service_id is null or p_idempotency_key is null
     or p_quantity is null or p_quantity <= 0
     or v_target is null or length(v_target) not between 1 and 2048 then
    raise exception 'Invalid order parameters';
  end if;
  if not public.is_valid_order_target(v_target) then
    raise exception 'Order target must be an HTTPS URL on an allowed platform host';
  end if;

  -- Validate the submitted details before replaying or creating an order.
  select o.* into v_existing
  from public.orders o
  where o.customer_id = v_user_id and o.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.service_id is distinct from p_service_id
       or v_existing.target is distinct from v_target
       or v_existing.quantity is distinct from p_quantity then
      raise exception 'Idempotency key was already used with different order details';
    end if;
    return v_existing.id;
  end if;

  select s.* into v_service
  from public.services s
  join public.provider_connections pc on pc.id = s.provider_connection_id
  where s.id = p_service_id and s.is_active and pc.is_enabled
  for share of s, pc;
  if not found then
    raise exception 'Service is unavailable';
  end if;
  v_category_id := v_service.category_id;
  if v_category_id is not null then
    perform 1 from public.service_categories c
    where c.id = v_category_id and c.is_active
    for share;
    if not found then raise exception 'Service is unavailable'; end if;
  end if;
  if p_quantity < v_service.min_quantity or p_quantity > v_service.max_quantity then
    raise exception 'Quantity is outside the service limits';
  end if;

  v_charge := ceil(v_service.sell_price_per_1000_minor * p_quantity::numeric / 1000)::bigint;
  if v_charge <= 0 then
    raise exception 'Calculated order charge is invalid';
  end if;

  select w.* into v_wallet
  from public.wallets w
  where w.user_id = v_user_id and w.currency = v_service.currency
  for update;
  if not found then
    raise exception 'Wallet for service currency does not exist';
  end if;

  -- The wallet lock serializes concurrent retries before the idempotency recheck.
  select o.* into v_existing
  from public.orders o
  where o.customer_id = v_user_id and o.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.service_id is distinct from p_service_id
       or v_existing.target is distinct from v_target
       or v_existing.quantity is distinct from p_quantity then
      raise exception 'Idempotency key was already used with different order details';
    end if;
    return v_existing.id;
  end if;

  if v_wallet.balance_minor < v_charge then
    raise exception 'Insufficient wallet balance';
  end if;

  insert into public.orders (
    customer_id, wallet_id, service_id, provider_connection_id, external_service_id,
    service_name_snapshot, target, quantity, sell_price_per_1000_minor,
    charged_amount_minor, currency, supports_refill, supports_cancellation, idempotency_key
  ) values (
    v_user_id, v_wallet.id, v_service.id, v_service.provider_connection_id,
    v_service.external_service_id, v_service.name, v_target, p_quantity,
    v_service.sell_price_per_1000_minor, v_charge, v_service.currency,
    v_service.supports_refill, v_service.supports_cancellation, p_idempotency_key
  ) returning id into v_order_id;

  update public.wallets
  set balance_minor = balance_minor - v_charge
  where id = v_wallet.id
  returning balance_minor into v_balance_after;

  insert into public.wallet_transactions (
    wallet_id, entry_type, amount_minor, balance_after_minor,
    order_id, idempotency_key, memo
  ) values (
    v_wallet.id, 'order_charge', -v_charge, v_balance_after,
    v_order_id, 'order:' || p_idempotency_key::text, 'Order charge'
  );

  return v_order_id;
end;
$$;

create or replace function public.request_refill(
  p_order_id uuid,
  p_idempotency_key uuid,
  p_message text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_order public.orders%rowtype;
  v_existing public.refill_requests%rowtype;
  v_request_id uuid;
  v_message text := nullif(btrim(p_message), '');
begin
  if v_user_id is null or not public.is_active_customer()
     or p_order_id is null or p_idempotency_key is null then
    raise exception 'Active customer account, order ID, and idempotency key required';
  end if;

  select r.* into v_existing from public.refill_requests r
  where r.customer_id = v_user_id and r.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.order_id is distinct from p_order_id
       or v_existing.message is distinct from v_message then
      raise exception 'Idempotency key was already used with different refill details';
    end if;
    return v_existing.id;
  end if;

  select o.* into v_order from public.orders o
  where o.id = p_order_id and o.customer_id = v_user_id
  for update;
  if not found then raise exception 'Order not found'; end if;

  -- Recheck after locking the order to serialize a retry for that order.
  select r.* into v_existing from public.refill_requests r
  where r.customer_id = v_user_id and r.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.order_id is distinct from p_order_id
       or v_existing.message is distinct from v_message then
      raise exception 'Idempotency key was already used with different refill details';
    end if;
    return v_existing.id;
  end if;
  if not v_order.supports_refill or v_order.status not in ('submitted', 'in_progress', 'completed', 'partial') then
    raise exception 'This order is not eligible for refill';
  end if;

  insert into public.refill_requests (order_id, customer_id, idempotency_key, message)
  values (v_order.id, v_user_id, p_idempotency_key, v_message)
  returning id into v_request_id;
  return v_request_id;
end;
$$;

create or replace function public.request_cancellation(
  p_order_id uuid,
  p_idempotency_key uuid,
  p_message text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_order public.orders%rowtype;
  v_existing public.cancellation_requests%rowtype;
  v_request_id uuid;
  v_message text := nullif(btrim(p_message), '');
begin
  if v_user_id is null or not public.is_active_customer()
     or p_order_id is null or p_idempotency_key is null then
    raise exception 'Active customer account, order ID, and idempotency key required';
  end if;

  select r.* into v_existing from public.cancellation_requests r
  where r.customer_id = v_user_id and r.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.order_id is distinct from p_order_id
       or v_existing.message is distinct from v_message then
      raise exception 'Idempotency key was already used with different cancellation details';
    end if;
    return v_existing.id;
  end if;

  select o.* into v_order from public.orders o
  where o.id = p_order_id and o.customer_id = v_user_id
  for update;
  if not found then raise exception 'Order not found'; end if;

  -- Recheck after locking the order to serialize a retry for that order.
  select r.* into v_existing from public.cancellation_requests r
  where r.customer_id = v_user_id and r.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.order_id is distinct from p_order_id
       or v_existing.message is distinct from v_message then
      raise exception 'Idempotency key was already used with different cancellation details';
    end if;
    return v_existing.id;
  end if;
  if not v_order.supports_cancellation or v_order.status not in ('queued', 'submitted', 'in_progress') then
    raise exception 'This order is not eligible for cancellation';
  end if;

  insert into public.cancellation_requests (order_id, customer_id, idempotency_key, message)
  values (v_order.id, v_user_id, p_idempotency_key, v_message)
  returning id into v_request_id;
  return v_request_id;
end;
$$;

-- Reassert the pre-existing RPC grants; no authenticated table privileges changed.
revoke all on function public.place_order(uuid, text, integer, uuid) from public, anon;
grant execute on function public.place_order(uuid, text, integer, uuid) to authenticated;
revoke all on function public.request_refill(uuid, uuid, text) from public, anon;
grant execute on function public.request_refill(uuid, uuid, text) to authenticated;
revoke all on function public.request_cancellation(uuid, uuid, text) from public, anon;
grant execute on function public.request_cancellation(uuid, uuid, text) to authenticated;
