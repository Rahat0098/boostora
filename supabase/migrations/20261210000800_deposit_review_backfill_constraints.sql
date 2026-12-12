-- Phase 4C / Migration 008 (additive): deposit review backfill + integrity constraints.
-- Depends on: 20261210000700_deposit_review_schema.sql
-- Scope: controlled review_status backfill + integrity constraints/indexes.
-- No RPCs. No migration execution in this environment. No financial data mutation.

begin;

-- ---------------------------------------------------------------------------
-- 0) Safety notes (verified from migrations 001-006)
-- ---------------------------------------------------------------------------
-- Verified legacy deposit-credit writer: public.confirm_deposit() in
-- 20261210000300_atomic_wallet_and_requests.sql inserts wallet_transactions with:
--   entry_type = 'deposit_credit'
--   payment_record_id = v_payment_id
--   idempotency_key = 'payment:' || v_payment_id::text
--   amount_minor = p_amount_minor
--   balance_after_minor = v_balance_after
-- and marks deposits.status='paid', payment_records.status='succeeded' atomically.
--
-- No other migration (001-006) inserts deposit_credit rows.
-- Therefore the only migration-proven legacy deterministic key pattern is:
--   'payment:' || <payment_record_id>::text
--
-- Backfill is fail-closed: rows without exact evidence (including proven key pattern)
-- remain/ become legacy_unresolved. No financial rows are fabricated or modified.

-- ---------------------------------------------------------------------------
-- 1) Preflight: active manual payment-record duplicates (READ-ONLY check)
-- ---------------------------------------------------------------------------
-- Manual gateways are Phase 4C scope only. Existing migrations do not create these
-- gateway values; this guard prevents unsafe unique-index creation if data exists.
do $$
declare
  v_dup_count integer;
begin
  select count(*)
    into v_dup_count
  from (
    select pr.deposit_id
    from public.payment_records pr
    where pr.status in ('pending', 'succeeded')
      and pr.gateway in ('manual_bkash', 'manual_nagad', 'manual_rocket', 'manual_usdt')
    group by pr.deposit_id
    having count(*) > 1
  ) duplicates;

  if v_dup_count > 0 then
    raise exception
      'Migration 008 blocked: % deposit(s) have multiple active manual payment records (status pending/succeeded, manual gateway). No data was modified. Run the read-only preflight duplicate query and reconcile manually before retrying.',
      v_dup_count;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 2) Preflight: deposit_credit-per-payment_record duplicates (READ-ONLY check)
-- ---------------------------------------------------------------------------
-- Defensive guard before creating unique partial index. Do not merge/delete rows.
do $$
declare
  v_dup_count integer;
begin
  select count(*)
    into v_dup_count
  from (
    select wt.payment_record_id
    from public.wallet_transactions wt
    where wt.entry_type = 'deposit_credit'
      and wt.payment_record_id is not null
    group by wt.payment_record_id
    having count(*) > 1
  ) duplicates;

  if v_dup_count > 0 then
    raise exception
      'Migration 008 blocked: % payment_record(s) have multiple deposit_credit wallet_transactions rows. No data was modified. Reconcile manually before retrying.',
      v_dup_count;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 3) Backfill review_status ONLY (no financial/status/timestamp/audit fabrication)
-- ---------------------------------------------------------------------------
-- Rules (Phase 4B accepted):
--   pending  -> pending
--   canceled -> canceled
--   failed   -> legacy_unresolved (no review evidence in current schema)
--   paid/refunded -> approved ONLY when all required evidence matches exactly;
--                    otherwise legacy_unresolved.
--
-- Evidence for paid/refunded requires ALL of:
--   - exactly 1 matching wallet (id + customer ownership + currency)
--   - exactly 1 total payment_record for deposit
--   - exactly 1 qualifying payment_record (deposit/amount/currency/status match)
--   - exactly 1 deposit_credit wallet_transaction total for deposit's payment records
--   - exactly 1 matching deposit_credit row (payment_record_id/wallet_id/amount/balance_after_minor/order_id null)
--   - no inconsistent/nonmatching deposit_credit rows for deposit's payment records
--   - deterministic idempotency key matches proven legacy pattern:
--       'payment:' || <payment_record_id>::text
--     (verified from Migration 003 confirm_deposit; fail-closed otherwise)
--
-- Updates ONLY deposits.review_status. Preserves deposits.status and all financial rows.

with candidate as (
  select
    d.id as deposit_id,
    d.customer_id,
    d.wallet_id,
    d.amount_minor,
    d.currency,
    d.status as deposit_status
  from public.deposits d
  where d.status in ('paid', 'refunded')
),
wallet_eval as (
  select
    c.deposit_id,
    count(w.id)::int as matching_wallet_count
  from candidate c
  left join public.wallets w
    on w.id = c.wallet_id
   and w.user_id = c.customer_id
   and w.currency = c.currency
  group by c.deposit_id
),
payment_eval as (
  select
    c.deposit_id,
    count(pr.id)::int as total_payment_record_count,
    count(pr.id) filter (
      where pr.deposit_id = c.deposit_id
        and pr.amount_minor = c.amount_minor
        and pr.currency = c.currency
        and (
          (c.deposit_status = 'paid' and pr.status = 'succeeded')
          or (c.deposit_status = 'refunded' and pr.status in ('succeeded', 'refunded'))
        )
    )::int as qualifying_payment_record_count,
    (array_agg(pr.id order by pr.created_at, pr.id)
      filter (
        where pr.deposit_id = c.deposit_id
          and pr.amount_minor = c.amount_minor
          and pr.currency = c.currency
          and (
            (c.deposit_status = 'paid' and pr.status = 'succeeded')
            or (c.deposit_status = 'refunded' and pr.status in ('succeeded', 'refunded'))
          )
      )
    )[1] as qualifying_payment_record_id
  from candidate c
  left join public.payment_records pr
    on pr.deposit_id = c.deposit_id
  group by c.deposit_id
),
ledger_eval as (
  select
    c.deposit_id,
    count(wt.id)::int as total_deposit_credit_rows_for_deposit,
    count(wt.id) filter (
      where wt.entry_type = 'deposit_credit'
        and pe.qualifying_payment_record_id is not null
        and wt.payment_record_id = pe.qualifying_payment_record_id
        and wt.wallet_id = c.wallet_id
        and wt.amount_minor = c.amount_minor
        and wt.amount_minor > 0
        and wt.balance_after_minor >= wt.amount_minor
        and wt.order_id is null
    )::int as matching_credit_count,
    count(wt.id) filter (
      where not (
        wt.entry_type = 'deposit_credit'
        and pe.qualifying_payment_record_id is not null
        and wt.payment_record_id = pe.qualifying_payment_record_id
        and wt.wallet_id = c.wallet_id
        and wt.amount_minor = c.amount_minor
        and wt.amount_minor > 0
        and wt.balance_after_minor >= wt.amount_minor
        and wt.order_id is null
      )
    )::int as inconsistent_or_nonmatching_credit_count,
    bool_or(
      wt.idempotency_key = ('payment:' || pe.qualifying_payment_record_id::text)
    ) filter (
      where wt.entry_type = 'deposit_credit'
        and pe.qualifying_payment_record_id is not null
        and wt.payment_record_id = pe.qualifying_payment_record_id
        and wt.wallet_id = c.wallet_id
        and wt.amount_minor = c.amount_minor
    ) as has_expected_legacy_payment_key
  from candidate c
  left join payment_eval pe
    on pe.deposit_id = c.deposit_id
  left join public.payment_records pr
    on pr.deposit_id = c.deposit_id
  left join public.wallet_transactions wt
    on wt.payment_record_id = pr.id
   and wt.entry_type = 'deposit_credit'
  group by c.deposit_id, pe.qualifying_payment_record_id
),
evidence as (
  select
    c.deposit_id,
    (
      we.matching_wallet_count = 1
      and pe.total_payment_record_count = 1
      and pe.qualifying_payment_record_count = 1
      and le.total_deposit_credit_rows_for_deposit = 1
      and le.matching_credit_count = 1
      and le.inconsistent_or_nonmatching_credit_count = 0
      and coalesce(le.has_expected_legacy_payment_key, false)
      and c.amount_minor > 0
      and c.currency is not null
      and btrim(c.currency) <> ''
    ) as evidence_pass
  from candidate c
  join wallet_eval we on we.deposit_id = c.deposit_id
  join payment_eval pe on pe.deposit_id = c.deposit_id
  join ledger_eval le on le.deposit_id = c.deposit_id
)
update public.deposits d
set review_status = case
  when d.status = 'pending' then 'pending'::public.deposit_review_status
  when d.status = 'canceled' then 'canceled'::public.deposit_review_status
  when d.status = 'failed' then 'legacy_unresolved'::public.deposit_review_status
  when d.status in ('paid', 'refunded') and coalesce(e.evidence_pass, false)
    then 'approved'::public.deposit_review_status
  when d.status in ('paid', 'refunded')
    then 'legacy_unresolved'::public.deposit_review_status
  else 'legacy_unresolved'::public.deposit_review_status
end
from (select id, status from public.deposits) as ds
left join evidence e on e.deposit_id = ds.id
where d.id = ds.id
  and (
    (ds.status = 'pending' and d.review_status is distinct from 'pending'::public.deposit_review_status)
    or (ds.status = 'canceled' and d.review_status is distinct from 'canceled'::public.deposit_review_status)
    or (ds.status = 'failed' and d.review_status is distinct from 'legacy_unresolved'::public.deposit_review_status)
    or (ds.status in ('paid', 'refunded') and coalesce(e.evidence_pass, false) and d.review_status is distinct from 'approved'::public.deposit_review_status)
    or (ds.status in ('paid', 'refunded') and not coalesce(e.evidence_pass, false) and d.review_status is distinct from 'legacy_unresolved'::public.deposit_review_status)
  );

-- ---------------------------------------------------------------------------
-- 4) State consistency constraint (Phase 4B final)
-- ---------------------------------------------------------------------------
-- No cross-table CHECK. Enforces review_status <-> deposits.status combinations only.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'deposits_review_state_consistency_check'
      and conrelid = 'public.deposits'::regclass
  ) then
    alter table public.deposits
      add constraint deposits_review_state_consistency_check
      check (
        case review_status
          when 'pending' then
            status = 'pending'
          when 'approved' then
            status in ('paid', 'refunded')
          when 'rejected' then
            status = 'canceled'
          when 'canceled' then
            status = 'canceled'
          when 'legacy_unresolved' then
            status in ('failed', 'paid', 'refunded')
          else false
        end
      ) not valid;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 5) Validate constraints after backfill
-- ---------------------------------------------------------------------------
alter table public.deposits
  validate constraint deposits_review_state_consistency_check;

alter table public.deposits
  validate constraint deposits_reviewed_fields_check;

-- ---------------------------------------------------------------------------
-- 6) Guarded unique indexes (created only after preflight passed)
-- ---------------------------------------------------------------------------
-- One active manual payment record per deposit (manual gateways only).
-- Existing global unique (gateway, external_payment_id) remains in force.
create unique index if not exists payment_records_one_active_manual_per_deposit_uq
  on public.payment_records (deposit_id)
  where status in ('pending', 'succeeded')
    and gateway in ('manual_bkash', 'manual_nagad', 'manual_rocket', 'manual_usdt');

-- Defense-in-depth: at most one deposit_credit ledger row per payment_record.
create unique index if not exists wallet_transactions_one_deposit_credit_per_payment_uq
  on public.wallet_transactions (payment_record_id)
  where entry_type = 'deposit_credit'
    and payment_record_id is not null;

commit;
