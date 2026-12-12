-- Boostora core schema. Apply only to Boostora's dedicated Supabase project.

create type public.account_role as enum ('customer', 'support', 'admin');
create type public.order_status as enum (
  'queued', 'submitted', 'in_progress', 'completed', 'partial', 'canceled', 'failed', 'on_hold'
);
create type public.order_run_kind as enum ('submit', 'status', 'refill', 'cancel');
create type public.order_run_status as enum ('started', 'succeeded', 'failed', 'uncertain');
create type public.deposit_status as enum ('pending', 'paid', 'failed', 'canceled', 'refunded');
create type public.payment_status as enum ('pending', 'succeeded', 'failed', 'refunded');
create type public.wallet_entry_type as enum (
  'deposit_credit', 'order_charge', 'order_refund', 'deposit_reversal', 'manual_credit', 'manual_debit'
);
create type public.request_status as enum ('requested', 'processing', 'succeeded', 'failed', 'rejected');
create type public.ticket_status as enum ('open', 'pending_customer', 'pending_staff', 'resolved', 'closed');
create type public.ticket_priority as enum ('low', 'normal', 'high', 'urgent');
create type public.ticket_sender_type as enum ('customer', 'staff');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text not null default '',
  avatar_url text,
  role public.account_role not null default 'customer',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.profiles.role is
  'Assigned by trusted administration only. Signup always provisions customer; clients cannot self-assign roles.';

create table public.provider_definitions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]{1,47}$'),
  display_name text not null,
  adapter_key text not null check (adapter_key ~ '^[a-z][a-z0-9_]{1,47}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.provider_connections (
  id uuid primary key default gen_random_uuid(),
  provider_definition_id uuid not null references public.provider_definitions(id) on delete restrict,
  connection_name text not null,
  api_base_url text not null check (api_base_url ~ '^https://[^[:space:]]+$'),
  secret_name text check (secret_name is null or secret_name ~ '^[A-Z][A-Z0-9_]{1,127}$'),
  is_enabled boolean not null default false,
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_definition_id, connection_name),
  unique (id, provider_definition_id)
);

comment on column public.provider_connections.secret_name is
  'Name of a server-side Edge Function secret; never store the provider credential itself here.';
comment on column public.provider_connections.settings is
  'Non-secret adapter settings only. Provider credentials belong in Edge Function secrets or Vault.';

create table public.service_categories (
  id uuid primary key default gen_random_uuid(),
  provider_connection_id uuid not null references public.provider_connections(id) on delete restrict,
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, provider_connection_id),
  unique (provider_connection_id, name)
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  provider_connection_id uuid not null references public.provider_connections(id) on delete restrict,
  category_id uuid,
  external_service_id text not null check (length(btrim(external_service_id)) between 1 and 128),
  name text not null,
  description text not null default '',
  service_type text not null default 'default',
  min_quantity integer not null check (min_quantity > 0),
  max_quantity integer not null check (max_quantity >= min_quantity),
  provider_cost_per_1000_minor numeric(20, 6) not null check (provider_cost_per_1000_minor >= 0),
  sell_price_per_1000_minor numeric(20, 6) not null check (sell_price_per_1000_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  supports_refill boolean not null default false,
  supports_cancellation boolean not null default false,
  is_active boolean not null default false,
  provider_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(provider_metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_connection_id, external_service_id),
  foreign key (category_id, provider_connection_id)
    references public.service_categories(id, provider_connection_id) on delete restrict
);

comment on column public.services.provider_cost_per_1000_minor is
  'Provider acquisition rate in the currency minor unit per 1000; never expose through customer catalog reads.';
comment on column public.services.provider_metadata is
  'Sanitized non-secret provider fields only; never store credentials or raw authenticated responses.';

create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  balance_minor bigint not null default 0 check (balance_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, currency),
  unique (id, user_id, currency)
);

comment on column public.wallets.balance_minor is
  'Cached balance in currency minor units. Change only inside trusted atomic wallet RPCs.';

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  wallet_id uuid not null,
  service_id uuid not null references public.services(id) on delete restrict,
  provider_connection_id uuid not null references public.provider_connections(id) on delete restrict,
  external_service_id text not null,
  external_order_id text check (external_order_id is null or length(btrim(external_order_id)) > 0),
  service_name_snapshot text not null,
  target text not null check (length(btrim(target)) between 1 and 2048),
  quantity integer not null check (quantity > 0),
  sell_price_per_1000_minor numeric(20, 6) not null check (sell_price_per_1000_minor > 0),
  charged_amount_minor bigint not null check (charged_amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  supports_refill boolean not null,
  supports_cancellation boolean not null,
  status public.order_status not null default 'queued',
  provider_start_count bigint check (provider_start_count is null or provider_start_count >= 0),
  provider_remains bigint check (provider_remains is null or provider_remains >= 0),
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, idempotency_key),
  unique (provider_connection_id, external_order_id),
  foreign key (wallet_id, customer_id, currency)
    references public.wallets(id, user_id, currency) on delete restrict
);

create table public.order_runs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  run_number integer not null check (run_number > 0),
  kind public.order_run_kind not null,
  status public.order_run_status not null default 'started',
  request_summary jsonb not null default '{}'::jsonb check (jsonb_typeof(request_summary) = 'object'),
  response_summary jsonb not null default '{}'::jsonb check (jsonb_typeof(response_summary) = 'object'),
  error_code text,
  error_message text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  unique (order_id, run_number)
);

comment on table public.order_runs is
  'Server-side dispatch and reconciliation history. Store sanitized summaries only, never provider credentials.';

create table public.deposits (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  wallet_id uuid not null references public.wallets(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status public.deposit_status not null default 'pending',
  idempotency_key uuid not null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, idempotency_key),
  foreign key (wallet_id, customer_id, currency)
    references public.wallets(id, user_id, currency) on delete restrict
);

create table public.payment_records (
  id uuid primary key default gen_random_uuid(),
  deposit_id uuid not null references public.deposits(id) on delete restrict,
  gateway text not null check (gateway ~ '^[a-z][a-z0-9_]{1,47}$'),
  external_payment_id text not null,
  status public.payment_status not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  sanitized_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(sanitized_metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (gateway, external_payment_id)
);

create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.wallets(id) on delete restrict,
  entry_type public.wallet_entry_type not null,
  amount_minor bigint not null check (amount_minor <> 0),
  balance_after_minor bigint not null check (balance_after_minor >= 0),
  order_id uuid references public.orders(id) on delete restrict,
  payment_record_id uuid references public.payment_records(id) on delete restrict,
  idempotency_key text not null check (length(idempotency_key) between 1 and 200),
  memo text,
  created_at timestamptz not null default now(),
  check (order_id is null or payment_record_id is null),
  unique (wallet_id, idempotency_key)
);

comment on table public.wallet_transactions is
  'Append-only financial ledger. Every correction must be a compensating entry; direct writes are restricted.';

create unique index wallet_transactions_order_charge_uq
  on public.wallet_transactions(order_id) where entry_type = 'order_charge';

create table public.refill_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  status public.request_status not null default 'requested',
  external_refill_id text,
  idempotency_key uuid not null,
  message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, idempotency_key)
);

create unique index refill_requests_one_active_per_order_uq
  on public.refill_requests(order_id) where status in ('requested', 'processing');

create table public.cancellation_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  status public.request_status not null default 'requested',
  idempotency_key uuid not null,
  message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, idempotency_key)
);

create unique index cancellation_requests_one_active_per_order_uq
  on public.cancellation_requests(order_id) where status in ('requested', 'processing');

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  subject text not null check (length(btrim(subject)) between 1 and 200),
  category text not null default 'general',
  priority public.ticket_priority not null default 'normal',
  status public.ticket_status not null default 'open',
  assigned_to uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete restrict,
  sender_id uuid not null references public.profiles(id) on delete restrict,
  sender_type public.ticket_sender_type not null,
  body text not null check (length(btrim(body)) between 1 and 10000),
  created_at timestamptz not null default now()
);

create table public.admin_settings (
  key text primary key check (key ~ '^[a-z][a-z0-9_.-]{1,99}$'),
  value jsonb not null default '{}'::jsonb,
  description text,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.admin_settings is
  'Boostora operational settings only. Never store provider, payment, or Supabase credentials in this table.';

create index provider_connections_definition_idx on public.provider_connections(provider_definition_id);
create index service_categories_connection_sort_idx on public.service_categories(provider_connection_id, sort_order);
create index services_connection_active_idx on public.services(provider_connection_id, is_active);
create index services_category_idx on public.services(category_id);
create index profiles_email_idx on public.profiles(lower(email)) where email is not null;
create index wallets_user_idx on public.wallets(user_id);
create index orders_customer_created_idx on public.orders(customer_id, created_at desc);
create index orders_status_created_idx on public.orders(status, created_at);
create index orders_provider_status_idx on public.orders(provider_connection_id, status);
create index orders_wallet_idx on public.orders(wallet_id);
create index orders_service_idx on public.orders(service_id);
create index order_runs_order_created_idx on public.order_runs(order_id, created_at desc);
create index deposits_customer_created_idx on public.deposits(customer_id, created_at desc);
create index deposits_status_created_idx on public.deposits(status, created_at);
create index deposits_wallet_idx on public.deposits(wallet_id);
create index payment_records_deposit_idx on public.payment_records(deposit_id);
create index wallet_transactions_wallet_created_idx on public.wallet_transactions(wallet_id, created_at desc);
create index wallet_transactions_order_idx on public.wallet_transactions(order_id) where order_id is not null;
create index wallet_transactions_payment_idx on public.wallet_transactions(payment_record_id) where payment_record_id is not null;
create index refill_requests_order_idx on public.refill_requests(order_id);
create index refill_requests_customer_created_idx on public.refill_requests(customer_id, created_at desc);
create index cancellation_requests_order_idx on public.cancellation_requests(order_id);
create index cancellation_requests_customer_created_idx on public.cancellation_requests(customer_id, created_at desc);
create index support_tickets_customer_updated_idx on public.support_tickets(customer_id, updated_at desc);
create index support_tickets_assigned_to_idx on public.support_tickets(assigned_to) where assigned_to is not null;
create index support_tickets_staff_queue_idx on public.support_tickets(status, priority, updated_at desc);
create index support_messages_ticket_created_idx on public.support_messages(ticket_id, created_at);
create index support_messages_sender_idx on public.support_messages(sender_id);
create index admin_settings_updated_by_idx on public.admin_settings(updated_by) where updated_by is not null;

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger provider_definitions_set_updated_at before update on public.provider_definitions
  for each row execute function public.set_updated_at();
create trigger provider_connections_set_updated_at before update on public.provider_connections
  for each row execute function public.set_updated_at();
create trigger service_categories_set_updated_at before update on public.service_categories
  for each row execute function public.set_updated_at();
create trigger services_set_updated_at before update on public.services
  for each row execute function public.set_updated_at();
create trigger wallets_set_updated_at before update on public.wallets
  for each row execute function public.set_updated_at();
create trigger orders_set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();
create trigger deposits_set_updated_at before update on public.deposits
  for each row execute function public.set_updated_at();
create trigger payment_records_set_updated_at before update on public.payment_records
  for each row execute function public.set_updated_at();
create trigger refill_requests_set_updated_at before update on public.refill_requests
  for each row execute function public.set_updated_at();
create trigger cancellation_requests_set_updated_at before update on public.cancellation_requests
  for each row execute function public.set_updated_at();
create trigger support_tickets_set_updated_at before update on public.support_tickets
  for each row execute function public.set_updated_at();
create trigger admin_settings_set_updated_at before update on public.admin_settings
  for each row execute function public.set_updated_at();

create function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, 'user'), '@', 1)),
    'customer'::public.account_role
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created_boostora
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
