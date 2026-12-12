-- Phase 4C / Migration 009 (additive): authenticated manual deposit request RPC v2.
-- Depends on: 20261210000700_deposit_review_schema.sql
--             20261210000800_deposit_review_backfill_constraints.sql
--             20261210000850_enable_pgcrypto_for_fingerprint.sql
--
-- Design guarantees (Phase 4B accepted):
-- - Manual deposit request only. No wallet credit, no payment confirmation, no approval.
-- - Supports BDT methods (bKash/Nagad/Rocket) and USDT (TRC20 only).
-- - Server-side validation + canonical reference normalization + SHA-256 fingerprint.
-- - Same customer + idempotency key + same fingerprint => idempotent return of existing deposit.
-- - Same customer + idempotency key + different fingerprint => conflict.
-- - Same customer + idempotency key where legacy request_fingerprint IS NULL => conflict.
-- - Global gateway/reference uniqueness enforced by payment_records(gateway, external_payment_id).
-- - One active manual payment record per deposit enforced by partial unique index from Migration 008.
-- - USDT receiving address is never accepted/stored in client-readable data.
--
-- Security:
-- - SECURITY DEFINER, fixed search_path = ''.
-- - Intended owner/executor: same trusted migration role verified by Migration 00850
--   for extensions.digest(bytea,text) EXECUTE.
-- - EXECUTE revoked from PUBLIC/anon; granted to authenticated only.

begin;

create or replace function public.request_deposit_v2(
  p_method_code text,
  p_amount_minor bigint,
  p_currency text,
  p_payment_reference text,
  p_idempotency_key uuid,
  p_customer_note text default null,
  p_usdt_chain text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_method_code text := lower(btrim(coalesce(p_method_code, '')));
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_payment_reference_raw text := btrim(coalesce(p_payment_reference, ''));
  v_customer_note text := nullif(btrim(coalesce(p_customer_note, '')), '');
  v_usdt_chain_input text := upper(btrim(coalesce(p_usdt_chain, '')));
  v_usdt_chain text := '';
  v_gateway text;
  v_currency_kind text;
  v_external_payment_id text;
  v_fingerprint_source text;
  v_request_fingerprint text;
  v_existing public.deposits%rowtype;
  v_existing_payment public.payment_records%rowtype;
  v_wallet public.wallets%rowtype;
  v_deposit_id uuid;
  v_payment_record_id uuid;
  v_payment_metadata jsonb;
begin
  -- -------------------------------------------------------------------------
  -- Auth / role
  -- -------------------------------------------------------------------------
  if v_user_id is null or not public.is_active_customer() then
    raise exception using
      errcode = '42501',
      message = 'Active customer account required';
  end if;

  -- -------------------------------------------------------------------------
  -- Basic input validation
  -- -------------------------------------------------------------------------
  if p_idempotency_key is null then
    raise exception using errcode = '22023', message = 'Idempotency key is required';
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception using errcode = '22023', message = 'Deposit amount must be a positive integer minor amount';
  end if;

  if v_method_code not in ('bkash', 'nagad', 'rocket', 'usdt') then
    raise exception using errcode = '22023', message = 'Unsupported deposit method';
  end if;

  if v_customer_note is not null and char_length(v_customer_note) > 500 then
    raise exception using errcode = '22023', message = 'Customer note is too long (max 500 characters)';
  end if;

  if v_payment_reference_raw = '' then
    raise exception using errcode = '22023', message = 'Payment reference is required';
  end if;

  -- -------------------------------------------------------------------------
  -- Method/currency pairing + canonical reference normalization
  -- -------------------------------------------------------------------------
  if v_method_code in ('bkash', 'nagad', 'rocket') then
    if v_currency <> 'BDT' then
      raise exception using errcode = '22023', message = 'BDT currency is required for bKash/Nagad/Rocket deposits';
    end if;

    if v_usdt_chain_input <> '' then
      raise exception using errcode = '22023', message = 'USDT chain is only allowed for USDT deposits';
    end if;

    v_gateway := case v_method_code
      when 'bkash' then 'manual_bkash'
      when 'nagad' then 'manual_nagad'
      when 'rocket' then 'manual_rocket'
    end;
    v_currency_kind := 'fiat_bdt';
    v_usdt_chain := '';

    -- Canonical fiat reference: trim, uppercase, remove internal whitespace.
    v_external_payment_id := upper(regexp_replace(v_payment_reference_raw, '\s+', '', 'g'));

    if v_external_payment_id = '' then
      raise exception using errcode = '22023', message = 'Payment reference is required';
    end if;

    if char_length(v_external_payment_id) < 4 or char_length(v_external_payment_id) > 128 then
      raise exception using errcode = '22023', message = 'Payment reference length is invalid';
    end if;

    if v_external_payment_id !~ '^[A-Z0-9][A-Z0-9._:/-]{2,127}$' then
      raise exception using errcode = '22023', message = 'Payment reference contains unsupported characters';
    end if;

  elsif v_method_code = 'usdt' then
    if v_currency <> 'USDT' then
      raise exception using errcode = '22023', message = 'USDT currency is required for USDT deposits';
    end if;

    if v_usdt_chain_input = '' then
      raise exception using errcode = '22023', message = 'USDT chain is required';
    end if;

    if v_usdt_chain_input <> 'TRC20' then
      raise exception using errcode = '22023', message = 'Unsupported USDT chain (TRC20 only in this phase)';
    end if;

    v_gateway := 'manual_usdt';
    v_currency_kind := 'crypto_usdt';
    v_usdt_chain := 'TRC20';

    -- Canonical USDT tx hash: trim, remove optional 0x prefix, uppercase, 64 hex chars.
    v_external_payment_id := upper(regexp_replace(v_payment_reference_raw, '^\s*0x', '', 'i'));
    v_external_payment_id := regexp_replace(v_external_payment_id, '\s+', '', 'g');

    if v_external_payment_id !~ '^[A-F0-9]{64}$' then
      raise exception using errcode = '22023', message = 'USDT TRC20 transaction hash format is invalid';
    end if;

    v_external_payment_id := v_usdt_chain || ':' || v_external_payment_id;
  else
    raise exception using errcode = '22023', message = 'Unsupported deposit method';
  end if;

  -- -------------------------------------------------------------------------
  -- Canonical fingerprint (SHA-256 hex, v1) - customer_note intentionally excluded
  -- -------------------------------------------------------------------------
  v_fingerprint_source :=
    'deposit_request_v2:v1' || chr(10) ||
    'method=' || v_method_code || chr(10) ||
    'amount_minor=' || p_amount_minor::text || chr(10) ||
    'currency=' || v_currency || chr(10) ||
    'gateway=' || v_gateway || chr(10) ||
    'external_payment_id=' || v_external_payment_id || chr(10) ||
    'usdt_chain=' || v_usdt_chain;

  v_request_fingerprint := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(v_fingerprint_source, 'UTF8'), 'sha256'),
    'hex'
  );

  if v_request_fingerprint is null or v_request_fingerprint !~ '^[a-f0-9]{64}$' then
    raise exception using errcode = '22000', message = 'Failed to compute deposit request fingerprint';
  end if;

  -- -------------------------------------------------------------------------
  -- Idempotency (same customer + idempotency key)
  -- Serialize retries/conflicts for this customer+key.
  -- -------------------------------------------------------------------------
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text || ':' || p_idempotency_key::text, 0)
  );

  select d.*
    into v_existing
  from public.deposits d
  where d.customer_id = v_user_id
    and d.idempotency_key = p_idempotency_key
  for update;

  if found then
    if v_existing.request_fingerprint is null then
      raise exception using
        errcode = '23505',
        message = 'Idempotency key was already used by a legacy deposit request; use a new idempotency key';
    end if;

    if v_existing.request_fingerprint <> v_request_fingerprint then
      raise exception using
        errcode = '23505',
        message = 'Idempotency key was already used with different deposit details';
    end if;

    select pr.*
      into v_existing_payment
    from public.payment_records pr
    where pr.deposit_id = v_existing.id
    order by pr.created_at asc, pr.id asc
    limit 1;

    return jsonb_build_object(
      'deposit_id', v_existing.id,
      'status', v_existing.status,
      'review_status', v_existing.review_status,
      'payment_record_id', v_existing_payment.id,
      'currency', v_existing.currency,
      'amount_minor', v_existing.amount_minor,
      'method_code', v_existing.method_code,
      'gateway', v_existing_payment.gateway,
      'payment_reference', v_existing_payment.external_payment_id,
      'idempotent', true
    );
  end if;

  -- -------------------------------------------------------------------------
  -- Wallet create/reuse (no credit mutation)
  -- -------------------------------------------------------------------------
  select w.*
    into v_wallet
  from public.wallets w
  where w.user_id = v_user_id
    and w.currency = v_currency
  for update;

  if not found then
    insert into public.wallets (user_id, currency, balance_minor)
    values (v_user_id, v_currency, 0)
    on conflict (user_id, currency) do nothing;

    select w.*
      into v_wallet
    from public.wallets w
    where w.user_id = v_user_id
      and w.currency = v_currency
    for update;

    if not found then
      raise exception using errcode = 'P0001', message = 'Wallet could not be provisioned';
    end if;
  end if;

  -- Recheck idempotency after wallet lock/provisioning.
  select d.*
    into v_existing
  from public.deposits d
  where d.customer_id = v_user_id
    and d.idempotency_key = p_idempotency_key
  for update;

  if found then
    if v_existing.request_fingerprint is null then
      raise exception using
        errcode = '23505',
        message = 'Idempotency key was already used by a legacy deposit request; use a new idempotency key';
    end if;

    if v_existing.request_fingerprint <> v_request_fingerprint then
      raise exception using
        errcode = '23505',
        message = 'Idempotency key was already used with different deposit details';
    end if;

    select pr.*
      into v_existing_payment
    from public.payment_records pr
    where pr.deposit_id = v_existing.id
    order by pr.created_at asc, pr.id asc
    limit 1;

    return jsonb_build_object(
      'deposit_id', v_existing.id,
      'status', v_existing.status,
      'review_status', v_existing.review_status,
      'payment_record_id', v_existing_payment.id,
      'currency', v_existing.currency,
      'amount_minor', v_existing.amount_minor,
      'method_code', v_existing.method_code,
      'gateway', v_existing_payment.gateway,
      'payment_reference', v_existing_payment.external_payment_id,
      'idempotent', true
    );
  end if;

  -- -------------------------------------------------------------------------
  -- Create pending deposit + pending manual payment record (atomic)
  -- No wallet credit / no approval / no provider calls.
  -- -------------------------------------------------------------------------
  v_payment_metadata := jsonb_build_object(
    'method_code', v_method_code,
    'currency_kind', v_currency_kind,
    'reference_format', case when v_method_code = 'usdt' then 'usdt_chain_txhash_v1' else 'manual_reference_v1' end,
    'chain', case when v_method_code = 'usdt' then v_usdt_chain else null end,
    'submitted_via', 'request_deposit_v2'
  );

  insert into public.deposits (
    customer_id,
    wallet_id,
    amount_minor,
    currency,
    status,
    review_status,
    idempotency_key,
    request_fingerprint,
    method_code,
    currency_kind,
    customer_note
  ) values (
    v_user_id,
    v_wallet.id,
    p_amount_minor,
    v_currency,
    'pending',
    'pending',
    p_idempotency_key,
    v_request_fingerprint,
    v_method_code,
    v_currency_kind,
    v_customer_note
  )
  returning id into v_deposit_id;

  insert into public.payment_records (
    deposit_id,
    gateway,
    external_payment_id,
    status,
    amount_minor,
    currency,
    sanitized_metadata
  ) values (
    v_deposit_id,
    v_gateway,
    v_external_payment_id,
    'pending',
    p_amount_minor,
    v_currency,
    v_payment_metadata
  )
  returning id into v_payment_record_id;

  return jsonb_build_object(
    'deposit_id', v_deposit_id,
    'status', 'pending',
    'review_status', 'pending',
    'payment_record_id', v_payment_record_id,
    'currency', v_currency,
    'amount_minor', p_amount_minor,
    'method_code', v_method_code,
    'gateway', v_gateway,
    'payment_reference', v_external_payment_id,
    'idempotent', false
  );

exception
  when unique_violation then
    -- Global reference uniqueness (gateway, external_payment_id) or active-manual-per-deposit index.
    if exists (
      select 1
      from public.payment_records pr
      where pr.gateway = v_gateway
        and pr.external_payment_id = v_external_payment_id
    ) then
      raise exception using
        errcode = '23505',
        message = 'Payment reference has already been used';
    end if;

    if exists (
      select 1
      from public.payment_records pr
      where pr.deposit_id = v_deposit_id
        and pr.status in ('pending', 'succeeded')
        and pr.gateway in ('manual_bkash', 'manual_nagad', 'manual_rocket', 'manual_usdt')
    ) then
      raise exception using
        errcode = '23505',
        message = 'An active manual payment record already exists for this deposit';
    end if;

    -- Deposit idempotency unique (customer_id,idempotency_key) race fallback.
    select d.*
      into v_existing
    from public.deposits d
    where d.customer_id = v_user_id
      and d.idempotency_key = p_idempotency_key;

    if found then
      if v_existing.request_fingerprint is null then
        raise exception using
          errcode = '23505',
          message = 'Idempotency key was already used by a legacy deposit request; use a new idempotency key';
      end if;
      if v_existing.request_fingerprint <> v_request_fingerprint then
        raise exception using
          errcode = '23505',
          message = 'Idempotency key was already used with different deposit details';
      end if;

      select pr.*
        into v_existing_payment
      from public.payment_records pr
      where pr.deposit_id = v_existing.id
      order by pr.created_at asc, pr.id asc
      limit 1;

      return jsonb_build_object(
        'deposit_id', v_existing.id,
        'status', v_existing.status,
        'review_status', v_existing.review_status,
        'payment_record_id', v_existing_payment.id,
        'currency', v_existing.currency,
        'amount_minor', v_existing.amount_minor,
        'method_code', v_existing.method_code,
        'gateway', v_existing_payment.gateway,
        'payment_reference', v_existing_payment.external_payment_id,
        'idempotent', true
      );
    end if;

    raise;
end;
$$;

comment on function public.request_deposit_v2(text, bigint, text, text, uuid, text, text) is
  'Authenticated customer manual deposit request (v2). Validates method/currency/reference, computes SHA-256 request fingerprint, enforces idempotency, provisions wallet if needed, and creates pending deposit + pending payment record atomically. No wallet credit/approval.';

revoke all on function public.request_deposit_v2(text, bigint, text, text, uuid, text, text) from public, anon;
grant execute on function public.request_deposit_v2(text, bigint, text, text, uuid, text, text) to authenticated;

commit;
