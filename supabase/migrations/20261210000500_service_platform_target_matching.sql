-- Add explicit, trusted service platform metadata and bind order targets to it.
-- Existing service rows are intentionally not backfilled: prior schema/catalog
-- data has no reliable platform mapping. Legacy rows must be classified by an
-- administrator before they can be ordered.

alter table public.services add column platform text;
alter table public.services
  add constraint services_platform_supported_check
  check (platform is not null and platform in ('instagram', 'tiktok', 'youtube', 'facebook', 'x')) not valid;
comment on column public.services.platform is
  'Explicit supported target platform. Legacy rows remain unclassified until reviewed; place_order rejects NULL platforms.';

-- Return the canonical platform for an already-validated allowlisted URL.
create or replace function public.order_target_platform(p_target text)
returns text
language plpgsql
immutable
strict
parallel safe
set search_path = ''
as $$
declare
  v_host text;
begin
  v_host := substring(lower(btrim(p_target)) from '^https://([a-z0-9.-]+)(:443)?([/?#]|$)');
  if v_host is null or not public.is_allowed_order_target_host(v_host) then
    return null;
  end if;

  if v_host = 'instagram.com' or v_host like '%.instagram.com' then return 'instagram'; end if;
  if v_host = 'tiktok.com' or v_host like '%.tiktok.com' then return 'tiktok'; end if;
  if v_host = 'youtube.com' or v_host like '%.youtube.com'
     or v_host = 'youtu.be' or v_host like '%.youtu.be' then return 'youtube'; end if;
  if v_host = 'facebook.com' or v_host like '%.facebook.com'
     or v_host = 'fb.watch' or v_host like '%.fb.watch' then return 'facebook'; end if;
  if v_host = 'x.com' or v_host like '%.x.com'
     or v_host = 'twitter.com' or v_host like '%.twitter.com' then return 'x'; end if;
  return null;
end;
$$;

revoke all on function public.order_target_platform(text) from public, anon, authenticated, service_role;

-- CREATE OR REPLACE retains the established RPC owner; let it call the private helper.
do $helper_owner_grant$
declare
  v_function_owner name;
begin
  select r.rolname into v_function_owner
  from pg_catalog.pg_proc p
  join pg_catalog.pg_roles r on r.oid = p.proowner
  where p.oid = 'public.place_order(uuid,text,integer,uuid)'::pg_catalog.regprocedure;
  execute pg_catalog.format(
    'grant execute on function public.order_target_platform(text) to %I',
    v_function_owner
  );
end;
$helper_owner_grant$;

-- Keep atomic wallet charging and the existing customer-only RPC grant. Resolve
-- and verify service platform before idempotency lookup, order insertion, or wallet lock.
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
  v_target_platform text;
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
  v_target_platform := public.order_target_platform(v_target);
  if v_target_platform is null then
    raise exception 'Order target platform is unsupported';
  end if;

  select s.* into v_service
  from public.services s
  join public.provider_connections pc on pc.id = s.provider_connection_id
  where s.id = p_service_id and s.is_active and pc.is_enabled
  for share of s, pc;
  if not found then
    raise exception 'Service is unavailable';
  end if;
  if v_service.platform is null then
    raise exception 'Service platform has not been configured';
  end if;
  if v_service.platform is distinct from v_target_platform then
    raise exception 'Target URL platform does not match the selected service';
  end if;

  -- Validate details before replaying or creating an order.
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

  -- Serialize concurrent retries and retain the original idempotency behavior.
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

revoke all on function public.place_order(uuid, text, integer, uuid) from public, anon;
grant execute on function public.place_order(uuid, text, integer, uuid) to authenticated;
