-- Mutations that affect wallet funds are serialized and idempotent.
-- Browser clients never receive direct write privileges on balances or the ledger.

create function public.request_deposit(
  p_amount_minor bigint,
  p_currency text,
  p_idempotency_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_currency text := upper(btrim(p_currency));
  v_wallet public.wallets%rowtype;
  v_existing public.deposits%rowtype;
  v_deposit_id uuid;
begin
  if v_user_id is null or not public.is_active_customer() then
    raise exception 'Active customer account required';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'Deposit amount must be positive';
  end if;
  if v_currency is null or v_currency !~ '^[A-Z]{3}$' or p_idempotency_key is null then
    raise exception 'Valid currency and idempotency key required';
  end if;

  select d.* into v_existing
  from public.deposits d
  where d.customer_id = v_user_id and d.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.amount_minor <> p_amount_minor or v_existing.currency <> v_currency then
      raise exception 'Idempotency key was already used with different deposit details';
    end if;
    return v_existing.id;
  end if;

  insert into public.wallets (user_id, currency)
  values (v_user_id, v_currency)
  on conflict (user_id, currency) do nothing;

  select w.* into v_wallet
  from public.wallets w
  where w.user_id = v_user_id and w.currency = v_currency
  for update;

  -- Recheck after locking the wallet to serialize concurrent retries with the same key.
  select d.* into v_existing
  from public.deposits d
  where d.customer_id = v_user_id and d.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.amount_minor <> p_amount_minor or v_existing.currency <> v_currency then
      raise exception 'Idempotency key was already used with different deposit details';
    end if;
    return v_existing.id;
  end if;

  insert into public.deposits (customer_id, wallet_id, amount_minor, currency, idempotency_key)
  values (v_user_id, v_wallet.id, p_amount_minor, v_currency, p_idempotency_key)
  returning id into v_deposit_id;
  return v_deposit_id;
end;
$$;

create function public.place_order(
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

  select o.* into v_existing
  from public.orders o
  where o.customer_id = v_user_id and o.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.service_id <> p_service_id or v_existing.target <> v_target or v_existing.quantity <> p_quantity then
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

  -- Recheck after the wallet lock so a simultaneous retry cannot charge twice.
  select o.* into v_existing
  from public.orders o
  where o.customer_id = v_user_id and o.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.service_id <> p_service_id or v_existing.target <> v_target or v_existing.quantity <> p_quantity then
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

create function public.request_refill(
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
begin
  if v_user_id is null or not public.is_active_customer() or p_idempotency_key is null then
    raise exception 'Active customer account and idempotency key required';
  end if;

  select r.* into v_existing from public.refill_requests r
  where r.customer_id = v_user_id and r.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.order_id <> p_order_id then raise exception 'Idempotency key belongs to another request'; end if;
    return v_existing.id;
  end if;

  select o.* into v_order from public.orders o
  where o.id = p_order_id and o.customer_id = v_user_id
  for update;
  if not found then raise exception 'Order not found'; end if;

  select r.* into v_existing from public.refill_requests r
  where r.customer_id = v_user_id and r.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.order_id <> p_order_id then raise exception 'Idempotency key belongs to another request'; end if;
    return v_existing.id;
  end if;
  if not v_order.supports_refill or v_order.status not in ('submitted', 'in_progress', 'completed', 'partial') then
    raise exception 'This order is not eligible for refill';
  end if;

  insert into public.refill_requests (order_id, customer_id, idempotency_key, message)
  values (v_order.id, v_user_id, p_idempotency_key, nullif(btrim(p_message), ''))
  returning id into v_request_id;
  return v_request_id;
end;
$$;

create function public.request_cancellation(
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
begin
  if v_user_id is null or not public.is_active_customer() or p_idempotency_key is null then
    raise exception 'Active customer account and idempotency key required';
  end if;

  select r.* into v_existing from public.cancellation_requests r
  where r.customer_id = v_user_id and r.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.order_id <> p_order_id then raise exception 'Idempotency key belongs to another request'; end if;
    return v_existing.id;
  end if;

  select o.* into v_order from public.orders o
  where o.id = p_order_id and o.customer_id = v_user_id
  for update;
  if not found then raise exception 'Order not found'; end if;

  select r.* into v_existing from public.cancellation_requests r
  where r.customer_id = v_user_id and r.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.order_id <> p_order_id then raise exception 'Idempotency key belongs to another request'; end if;
    return v_existing.id;
  end if;
  if not v_order.supports_cancellation or v_order.status not in ('queued', 'submitted', 'in_progress') then
    raise exception 'This order is not eligible for cancellation';
  end if;

  insert into public.cancellation_requests (order_id, customer_id, idempotency_key, message)
  values (v_order.id, v_user_id, p_idempotency_key, nullif(btrim(p_message), ''))
  returning id into v_request_id;
  return v_request_id;
end;
$$;

-- Call only after a payment gateway webhook has been authenticated server-side.
create function public.confirm_deposit(
  p_deposit_id uuid,
  p_gateway text,
  p_external_payment_id text,
  p_amount_minor bigint,
  p_currency text,
  p_sanitized_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deposit public.deposits%rowtype;
  v_existing public.payment_records%rowtype;
  v_wallet public.wallets%rowtype;
  v_payment_id uuid;
  v_balance_after bigint;
  v_currency text := upper(btrim(p_currency));
  v_gateway text := lower(btrim(p_gateway));
  v_external_payment_id text := btrim(p_external_payment_id);
begin
  if p_deposit_id is null or p_amount_minor is null or p_amount_minor <= 0
     or v_gateway is null or v_gateway !~ '^[a-z][a-z0-9_]{1,47}$'
     or p_external_payment_id is null or length(btrim(p_external_payment_id)) = 0
     or v_currency is null or v_currency !~ '^[A-Z]{3}$'
     or p_sanitized_metadata is null or jsonb_typeof(p_sanitized_metadata) <> 'object' then
    raise exception 'Invalid payment confirmation';
  end if;

  select d.* into v_deposit from public.deposits d
  where d.id = p_deposit_id for update;
  if not found then raise exception 'Deposit not found'; end if;

  select p.* into v_existing from public.payment_records p
  where p.gateway = v_gateway and p.external_payment_id = v_external_payment_id;
  if found then
    if v_existing.deposit_id <> v_deposit.id
       or v_existing.amount_minor <> p_amount_minor
       or v_existing.currency <> v_currency
       or v_existing.status <> 'succeeded' then
      raise exception 'Payment reference was already used with different details';
    end if;
    if v_deposit.status = 'paid' then return v_existing.id; end if;
    raise exception 'Payment record exists but deposit is not paid; reconcile manually';
  end if;

  if v_deposit.status <> 'pending'
     or v_deposit.amount_minor <> p_amount_minor
     or v_deposit.currency <> v_currency then
    raise exception 'Deposit amount, currency, or state does not match';
  end if;

  insert into public.payment_records (
    deposit_id, gateway, external_payment_id, status, amount_minor, currency, sanitized_metadata
  ) values (
    v_deposit.id, v_gateway, v_external_payment_id, 'succeeded',
    p_amount_minor, v_currency, p_sanitized_metadata
  ) returning id into v_payment_id;

  select w.* into v_wallet from public.wallets w where w.id = v_deposit.wallet_id for update;
  if not found then raise exception 'Deposit wallet not found'; end if;

  update public.wallets set balance_minor = balance_minor + p_amount_minor
  where id = v_wallet.id returning balance_minor into v_balance_after;

  insert into public.wallet_transactions (
    wallet_id, entry_type, amount_minor, balance_after_minor,
    payment_record_id, idempotency_key, memo
  ) values (
    v_wallet.id, 'deposit_credit', p_amount_minor, v_balance_after,
    v_payment_id, 'payment:' || v_payment_id::text, 'Deposit credit'
  );

  update public.deposits set status = 'paid', paid_at = now() where id = v_deposit.id;
  return v_payment_id;
end;
$$;

create function public.apply_order_refund(
  p_order_id uuid,
  p_amount_minor bigint,
  p_idempotency_key uuid,
  p_memo text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_wallet public.wallets%rowtype;
  v_existing public.wallet_transactions%rowtype;
  v_refunded bigint;
  v_balance_after bigint;
  v_transaction_id uuid;
  v_ledger_key text;
begin
  if p_order_id is null or p_amount_minor is null or p_amount_minor <= 0
     or p_idempotency_key is null or p_memo is null or length(btrim(p_memo)) = 0 then
    raise exception 'Invalid refund parameters';
  end if;

  select o.* into v_order from public.orders o where o.id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  v_ledger_key := 'refund:' || v_order.id::text || ':' || p_idempotency_key::text;

  select t.* into v_existing from public.wallet_transactions t
  where t.wallet_id = v_order.wallet_id and t.idempotency_key = v_ledger_key;
  if found then
    if v_existing.amount_minor <> p_amount_minor then
      raise exception 'Idempotency key was already used with a different refund amount';
    end if;
    return v_existing.id;
  end if;

  select w.* into v_wallet from public.wallets w where w.id = v_order.wallet_id for update;
  select coalesce(sum(t.amount_minor), 0)::bigint into v_refunded
  from public.wallet_transactions t
  where t.order_id = v_order.id and t.entry_type = 'order_refund';
  if v_refunded + p_amount_minor > v_order.charged_amount_minor then
    raise exception 'Refund exceeds the remaining refundable order amount';
  end if;

  update public.wallets set balance_minor = balance_minor + p_amount_minor
  where id = v_wallet.id returning balance_minor into v_balance_after;
  insert into public.wallet_transactions (
    wallet_id, entry_type, amount_minor, balance_after_minor,
    order_id, idempotency_key, memo
  ) values (
    v_wallet.id, 'order_refund', p_amount_minor, v_balance_after,
    v_order.id, v_ledger_key, btrim(p_memo)
  ) returning id into v_transaction_id;
  return v_transaction_id;
end;
$$;

create function public.adjust_wallet_balance(
  p_user_id uuid,
  p_currency text,
  p_amount_minor bigint,
  p_idempotency_key uuid,
  p_memo text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_currency text := upper(btrim(p_currency));
  v_wallet public.wallets%rowtype;
  v_existing public.wallet_transactions%rowtype;
  v_balance_after bigint;
  v_transaction_id uuid;
  v_ledger_key text := 'admin:' || p_idempotency_key::text;
  v_entry_type public.wallet_entry_type;
begin
  if p_user_id is null or v_currency is null or v_currency !~ '^[A-Z]{3}$'
     or p_amount_minor is null or p_amount_minor = 0
     or p_idempotency_key is null or p_memo is null or length(btrim(p_memo)) = 0 then
    raise exception 'Invalid wallet adjustment';
  end if;

  select w.* into v_wallet from public.wallets w
  where w.user_id = p_user_id and w.currency = v_currency for update;
  if not found then raise exception 'Wallet not found'; end if;

  select t.* into v_existing from public.wallet_transactions t
  where t.wallet_id = v_wallet.id and t.idempotency_key = v_ledger_key;
  if found then
    if v_existing.amount_minor <> p_amount_minor then
      raise exception 'Idempotency key was already used with a different adjustment';
    end if;
    return v_existing.id;
  end if;

  if v_wallet.balance_minor + p_amount_minor < 0 then
    raise exception 'Wallet adjustment would make the balance negative';
  end if;
  v_entry_type := case when p_amount_minor > 0 then 'manual_credit'::public.wallet_entry_type
                       else 'manual_debit'::public.wallet_entry_type end;

  update public.wallets set balance_minor = balance_minor + p_amount_minor
  where id = v_wallet.id returning balance_minor into v_balance_after;
  insert into public.wallet_transactions (
    wallet_id, entry_type, amount_minor, balance_after_minor, idempotency_key, memo
  ) values (
    v_wallet.id, v_entry_type, p_amount_minor, v_balance_after,
    v_ledger_key, btrim(p_memo)
  ) returning id into v_transaction_id;
  return v_transaction_id;
end;
$$;

revoke all on function public.request_deposit(bigint, text, uuid) from public, anon;
revoke all on function public.place_order(uuid, text, integer, uuid) from public, anon;
revoke all on function public.request_refill(uuid, uuid, text) from public, anon;
revoke all on function public.request_cancellation(uuid, uuid, text) from public, anon;
revoke all on function public.confirm_deposit(uuid, text, text, bigint, text, jsonb) from public, anon, authenticated;
revoke all on function public.apply_order_refund(uuid, bigint, uuid, text) from public, anon, authenticated;
revoke all on function public.adjust_wallet_balance(uuid, text, bigint, uuid, text) from public, anon, authenticated;

grant execute on function public.request_deposit(bigint, text, uuid) to authenticated;
grant execute on function public.place_order(uuid, text, integer, uuid) to authenticated;
grant execute on function public.request_refill(uuid, uuid, text) to authenticated;
grant execute on function public.request_cancellation(uuid, uuid, text) to authenticated;
grant execute on function public.confirm_deposit(uuid, text, text, bigint, text, jsonb) to service_role;
grant execute on function public.apply_order_refund(uuid, bigint, uuid, text) to service_role;
grant execute on function public.adjust_wallet_balance(uuid, text, bigint, uuid, text) to service_role;
