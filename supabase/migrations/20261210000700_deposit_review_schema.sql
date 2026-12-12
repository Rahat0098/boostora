-- Phase 4C / Migration 007 (additive): deposit review system schema foundation.
-- Scope: schema/RLS/grants only. No RPCs, no backfill, no data mutation, no migration execution.
-- Preserves existing deposit/payment/wallet/ledger data and existing RPC behavior.

begin;

-- 1) Review workflow enum (separate from deposit_status/payment_status semantics).
do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'deposit_review_status'
  ) then
    create type public.deposit_review_status as enum (
      'pending',
      'approved',
      'rejected',
      'canceled',
      'legacy_unresolved'
    );
  end if;
end
$$;

comment on type public.deposit_review_status is
  'Manual/admin deposit review workflow state. Separate from deposit_status (financial outcome) and payment_records.status (payment/reference outcome).';

-- 2) Deposits: additive review/audit-link fields.
alter table public.deposits
  add column if not exists review_status public.deposit_review_status not null default 'pending',
  add column if not exists request_fingerprint text,
  add column if not exists method_code text,
  add column if not exists currency_kind text,
  add column if not exists customer_note text,
  add column if not exists reviewed_by uuid,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_reason text,
  add column if not exists approved_at timestamptz,
  add column if not exists rejected_at timestamptz,
  add column if not exists wallet_credit_transaction_id uuid,
  add column if not exists review_idempotency_key text;

comment on column public.deposits.review_status is
  'Manual review workflow state. Existing rows default to pending at schema-add time and must be classified by Migration 008 backfill before state-consistency validation.';
comment on column public.deposits.request_fingerprint is
  'SHA-256 hex fingerprint of canonical request_deposit_v2 payload (v1). NULL for legacy rows; never backfilled/fabricated.';
comment on column public.deposits.method_code is
  'Manual deposit method code for new review flow: bkash, nagad, rocket, usdt. NULL for legacy rows.';
comment on column public.deposits.currency_kind is
  'Currency kind for new review flow: fiat_bdt or crypto_usdt. NULL for legacy rows.';
comment on column public.deposits.customer_note is
  'Optional customer note for manual review. Non-financial, length-limited.';
comment on column public.deposits.reviewed_by is
  'Admin profile id that reviewed the deposit. NULL when unreviewed/legacy-unclassified.';
comment on column public.deposits.reviewed_at is
  'Timestamp of admin review action. NULL when unreviewed/legacy-unclassified.';
comment on column public.deposits.review_reason is
  'Admin review/rejection reason. NULL when not provided/legacy-unclassified.';
comment on column public.deposits.approved_at is
  'Timestamp when deposit was approved and credited atomically. NULL unless approved.';
comment on column public.deposits.rejected_at is
  'Timestamp when deposit was rejected/canceled by review workflow. NULL unless rejected/canceled by review.';
comment on column public.deposits.wallet_credit_transaction_id is
  'Wallet ledger transaction id for the approved deposit credit. NULL unless a verified credit linkage exists.';
comment on column public.deposits.review_idempotency_key is
  'Optional admin review action idempotency key for RPC replay safety (audit/request dedupe only; never a credit key).';

-- Foreign keys (additive). reviewer is an admin profile; credit tx is immutable ledger row.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'deposits_reviewed_by_fkey'
      and conrelid = 'public.deposits'::regclass
  ) then
    alter table public.deposits
      add constraint deposits_reviewed_by_fkey
      foreign key (reviewed_by) references public.profiles(id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'deposits_wallet_credit_transaction_id_fkey'
      and conrelid = 'public.deposits'::regclass
  ) then
    alter table public.deposits
      add constraint deposits_wallet_credit_transaction_id_fkey
      foreign key (wallet_credit_transaction_id) references public.wallet_transactions(id) on delete restrict;
  end if;
end
$$;

-- Deposit field constraints (safe/additive; no state backfill dependency).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'deposits_request_fingerprint_format_check' and conrelid = 'public.deposits'::regclass) then
    alter table public.deposits
      add constraint deposits_request_fingerprint_format_check
      check (request_fingerprint is null or request_fingerprint ~ '^[a-f0-9]{64}$');
  end if;

  if not exists (select 1 from pg_constraint where conname = 'deposits_method_code_check' and conrelid = 'public.deposits'::regclass) then
    alter table public.deposits
      add constraint deposits_method_code_check
      check (method_code is null or method_code in ('bkash', 'nagad', 'rocket', 'usdt'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'deposits_currency_kind_check' and conrelid = 'public.deposits'::regclass) then
    alter table public.deposits
      add constraint deposits_currency_kind_check
      check (currency_kind is null or currency_kind in ('fiat_bdt', 'crypto_usdt'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'deposits_method_currency_kind_check' and conrelid = 'public.deposits'::regclass) then
    alter table public.deposits
      add constraint deposits_method_currency_kind_check
      check (
        (method_code is null and currency_kind is null)
        or (method_code in ('bkash', 'nagad', 'rocket') and currency_kind = 'fiat_bdt')
        or (method_code = 'usdt' and currency_kind = 'crypto_usdt')
      );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'deposits_method_currency_check' and conrelid = 'public.deposits'::regclass) then
    alter table public.deposits
      add constraint deposits_method_currency_check
      check (
        method_code is null
        or (method_code in ('bkash', 'nagad', 'rocket') and currency = 'BDT')
        or (method_code = 'usdt' and currency = 'USDT')
      );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'deposits_customer_note_length_check' and conrelid = 'public.deposits'::regclass) then
    alter table public.deposits
      add constraint deposits_customer_note_length_check
      check (customer_note is null or char_length(customer_note) <= 500);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'deposits_review_reason_length_check' and conrelid = 'public.deposits'::regclass) then
    alter table public.deposits
      add constraint deposits_review_reason_length_check
      check (review_reason is null or char_length(review_reason) <= 500);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'deposits_review_idempotency_key_length_check' and conrelid = 'public.deposits'::regclass) then
    alter table public.deposits
      add constraint deposits_review_idempotency_key_length_check
      check (review_idempotency_key is null or char_length(review_idempotency_key) between 1 and 200);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'deposits_reviewer_not_customer_check' and conrelid = 'public.deposits'::regclass) then
    alter table public.deposits
      add constraint deposits_reviewer_not_customer_check
      check (reviewed_by is null or reviewed_by <> customer_id);
  end if;

  if exists (select 1 from pg_constraint where conname = 'deposits_reviewed_fields_check' and conrelid = 'public.deposits'::regclass) then
    alter table public.deposits drop constraint deposits_reviewed_fields_check;
  end if;

  alter table public.deposits
    add constraint deposits_reviewed_fields_check
    check (
      (review_status = 'pending'
        and reviewed_by is null
        and reviewed_at is null
        and approved_at is null
        and rejected_at is null)

      -- New admin approval path (RPC-enforced atomic credit): full reviewer/timestamp evidence required.
      or (review_status = 'approved'
        and reviewed_by is not null
        and reviewed_at is not null
        and approved_at is not null
        and rejected_at is null)

      -- Verified legacy backfill classification only (Migration 008): approved+paid/refunded may keep
      -- NULL reviewer/timestamps to avoid fabricating review history. No audit/ledger rows are fabricated.
      or (review_status = 'approved'
        and status in ('paid', 'refunded')
        and reviewed_by is null
        and reviewed_at is null
        and approved_at is null
        and rejected_at is null
        and review_reason is null)

      -- Manual admin rejection path (no payment failure invented).
      or (review_status = 'rejected'
        and reviewed_by is not null
        and reviewed_at is not null
        and rejected_at is not null
        and approved_at is null)

      -- Cancellation path (future RPC/admin action): timestamp required; reviewer optional by actor model.
      or (review_status = 'canceled'
        and reviewed_at is not null
        and approved_at is null
        and rejected_at is null)

      -- Verified legacy backfill classification only: legacy canceled deposits may be classified as
      -- canceled without fabricated reviewer/timestamps/reason.
      or (review_status = 'canceled'
        and status = 'canceled'
        and reviewed_by is null
        and reviewed_at is null
        and approved_at is null
        and rejected_at is null
        and review_reason is null)

      -- Legacy unresolved rows: no fabricated review evidence.
      or (review_status = 'legacy_unresolved'
        and reviewed_by is null
        and reviewed_at is null
        and approved_at is null
        and rejected_at is null
        and review_reason is null)
    ) not valid;
end
$$;

comment on constraint deposits_reviewed_fields_check on public.deposits is
  'Review field shape by review_status. NOT VALID until Migration 008 backfill classifies legacy rows. Allows verified legacy approved+paid/refunded with NULL reviewer/timestamps/reason (no fabricated history) while requiring full reviewer/timestamps for new admin approvals and rejections.';

-- Indexes for review queue / admin lookup / traceability (additive).
create index if not exists deposits_review_status_created_at_idx
  on public.deposits (review_status, created_at desc);
create index if not exists deposits_reviewed_by_reviewed_at_idx
  on public.deposits (reviewed_by, reviewed_at desc)
  where reviewed_by is not null;
create index if not exists deposits_wallet_credit_transaction_id_idx
  on public.deposits (wallet_credit_transaction_id)
  where wallet_credit_transaction_id is not null;
create index if not exists deposits_method_code_created_at_idx
  on public.deposits (method_code, created_at desc)
  where method_code is not null;

-- 3) Append-only deposit review audit table.
create table if not exists public.deposit_review_audit (
  id uuid primary key default gen_random_uuid(),
  deposit_id uuid not null references public.deposits(id) on delete restrict,
  payment_record_id uuid references public.payment_records(id) on delete restrict,
  actor_user_id uuid not null references public.profiles(id) on delete restrict,
  action text not null check (action in ('approve', 'reject', 'cancel', 'note', 'legacy_classification')),
  from_review_status public.deposit_review_status,
  to_review_status public.deposit_review_status not null,
  from_deposit_status public.deposit_status,
  to_deposit_status public.deposit_status not null,
  reason text check (reason is null or char_length(reason) <= 500),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

comment on table public.deposit_review_audit is
  'Append-only admin/system audit trail for deposit review actions. No direct client writes; inserts only by trusted SECURITY DEFINER RPCs in later migrations.';
comment on column public.deposit_review_audit.metadata is
  'Sanitized non-secret metadata only. Never store payment credentials, raw gateway payloads, or secrets.';

create index if not exists deposit_review_audit_deposit_id_created_at_idx
  on public.deposit_review_audit (deposit_id, created_at desc);
create index if not exists deposit_review_audit_actor_user_id_created_at_idx
  on public.deposit_review_audit (actor_user_id, created_at desc);
create index if not exists deposit_review_audit_action_created_at_idx
  on public.deposit_review_audit (action, created_at desc);

-- 4) Currency CHECK expansion (ONLY wallets, deposits, payment_records).
-- Existing values remain valid: existing regex allows any 3-letter uppercase code (includes BDT, USD).
-- USDT is added as the only 4-letter exception. No other tables/RPCs changed.
alter table public.wallets drop constraint if exists wallets_currency_check;
alter table public.wallets
  add constraint wallets_currency_check
  check (currency ~ '^[A-Z]{3}$' or currency = 'USDT');

alter table public.deposits drop constraint if exists deposits_currency_check;
alter table public.deposits
  add constraint deposits_currency_check
  check (currency ~ '^[A-Z]{3}$' or currency = 'USDT');

alter table public.payment_records drop constraint if exists payment_records_currency_check;
alter table public.payment_records
  add constraint payment_records_currency_check
  check (currency ~ '^[A-Z]{3}$' or currency = 'USDT');

-- 5) Append-only protection for deposit review audit.
create or replace function public.reject_deposit_review_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Deposit review audit rows are immutable; append a new audit row.';
end;
$$;

drop trigger if exists deposit_review_audit_immutable on public.deposit_review_audit;
create trigger deposit_review_audit_immutable
  before update or delete on public.deposit_review_audit
  for each row execute function public.reject_deposit_review_audit_mutation();

revoke all on function public.reject_deposit_review_audit_mutation() from public, anon, authenticated;

-- 6) RLS + grants (strict). No direct client writes to financial/audit records.
alter table public.deposit_review_audit enable row level security;

drop policy if exists deposit_review_audit_read_admin on public.deposit_review_audit;
create policy deposit_review_audit_read_admin on public.deposit_review_audit
  for select to authenticated
  using ((select public.is_admin()));

-- No INSERT/UPDATE/DELETE policies for authenticated/anon.
-- Deposits/payment_records/wallets/wallet_transactions keep existing RLS from Migration 002.

revoke all on table public.deposit_review_audit from anon, authenticated;
grant select on table public.deposit_review_audit to authenticated;
-- INSERT/UPDATE/DELETE/TRUNCATE intentionally not granted to anon/authenticated/service_role.
revoke insert, update, delete, truncate on table public.deposit_review_audit from anon, authenticated, service_role;

commit;
