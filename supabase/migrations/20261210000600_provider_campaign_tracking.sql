-- Additive provider integration and campaign/run tracking for Boostora.
-- Existing single-order and wallet RPC contracts are preserved.

alter table public.provider_connections
  add column api_type text not null default 'smm_standard',
  add column request_format text not null default 'unverified',
  add column authentication_method text not null default 'api_key_parameter',
  add column last_connection_state text not null default 'not_checked',
  add column last_balance numeric(20, 6),
  add column last_balance_currency text,
  add column last_checked_at timestamptz,
  add column last_successful_check_at timestamptz,
  add constraint provider_connections_request_format_check
    check (request_format in ('unverified', 'json', 'form_urlencoded')),
  add constraint provider_connections_connection_state_check
    check (last_connection_state in ('not_checked', 'connected', 'invalid_credentials', 'unavailable', 'unknown_response')),
  add constraint provider_connections_balance_currency_check
    check (last_balance_currency is null or last_balance_currency ~ '^[A-Z]{3}$');

create table public.provider_catalog_entries (
  id uuid primary key default gen_random_uuid(),
  provider_connection_id uuid not null references public.provider_connections(id) on delete cascade,
  external_service_id text not null check (length(btrim(external_service_id)) between 1 and 128),
  provider_name text not null,
  provider_type text not null,
  provider_category text not null,
  provider_rate numeric(20, 6) not null check (provider_rate >= 0),
  provider_minimum integer not null check (provider_minimum > 0),
  provider_maximum integer not null check (provider_maximum >= provider_minimum),
  refill_support text not null default 'unknown' check (refill_support in ('confirmed', 'unsupported', 'unknown')),
  cancellation_support text not null default 'unknown' check (cancellation_support in ('confirmed', 'unsupported', 'unknown')),
  imported_at timestamptz not null default now(),
  unique (provider_connection_id, external_service_id)
);

comment on table public.provider_catalog_entries is
  'Sanitized catalog fields returned by a provider. Never store raw authenticated responses or credentials.';

create table public.provider_service_mappings (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services(id) on delete restrict,
  provider_connection_id uuid not null references public.provider_connections(id) on delete restrict,
  external_service_id text not null check (length(btrim(external_service_id)) between 1 and 128),
  provider_service_name text not null,
  platform text not null check (platform in ('instagram', 'tiktok', 'youtube', 'facebook', 'x')),
  engagement_category text not null check (engagement_category in ('Views', 'Likes', 'Comments', 'Shares', 'Reposts', 'Saves', 'Followers')),
  provider_rate_per_1000 numeric(20, 6) not null check (provider_rate_per_1000 >= 0),
  customer_price_per_1000_minor numeric(20, 6) not null check (customer_price_per_1000_minor > 0),
  minimum_order integer not null check (minimum_order > 0),
  maximum_order integer not null check (maximum_order >= minimum_order),
  minimum_per_run integer not null check (minimum_per_run > 0),
  maximum_per_run integer not null check (maximum_per_run >= minimum_per_run),
  native_drip_feed text not null default 'unknown' check (native_drip_feed in ('confirmed', 'unsupported', 'unknown')),
  supports_refill text not null default 'unknown' check (supports_refill in ('confirmed', 'unsupported', 'unknown')),
  supports_cancellation text not null default 'unknown' check (supports_cancellation in ('confirmed', 'unsupported', 'unknown')),
  is_approved boolean not null default false,
  is_enabled boolean not null default false,
  is_primary boolean not null default false,
  priority integer not null default 100 check (priority >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_connection_id, external_service_id)
);

create index provider_service_mappings_service_active_idx
  on public.provider_service_mappings(service_id, is_primary desc, priority, created_at)
  where is_approved and is_enabled;
create unique index provider_service_mappings_one_primary_per_service_uq
  on public.provider_service_mappings(service_id) where is_primary and is_enabled and is_approved;

comment on table public.provider_service_mappings is
  'Admin-only approved provider routing and commercial terms. Customer catalog exposes only selling price and safe limits.';

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  reel_url text,
  profile_url text,
  status public.order_status not null default 'queued',
  idempotency_key uuid not null,
  request_fingerprint text not null check (request_fingerprint ~ '^[0-9a-f]{32}$'),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  charged_amount_minor bigint not null check (charged_amount_minor > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, idempotency_key),
  check (reel_url is null or length(btrim(reel_url)) between 1 and 2048),
  check (profile_url is null or length(btrim(profile_url)) between 1 and 2048),
  check (reel_url is not null or profile_url is not null)
);

alter table public.orders
  add column campaign_id uuid references public.campaigns(id) on delete restrict,
  add column provider_service_mapping_id uuid references public.provider_service_mappings(id) on delete restrict;
alter table public.order_runs
  add column requested_quantity integer check (requested_quantity is null or requested_quantity > 0),
  add column scheduled_after_minutes integer check (scheduled_after_minutes is null or scheduled_after_minutes >= 0),
  add column submission_state text not null default 'not_applicable'
    check (submission_state in ('not_applicable', 'queued', 'processing', 'submitted', 'uncertain', 'failed', 'reconciliation_required'));

create table public.provider_order_tracking (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null unique references public.order_runs(id) on delete restrict,
  provider_service_mapping_id uuid not null references public.provider_service_mappings(id) on delete restrict,
  provider_connection_id uuid not null references public.provider_connections(id) on delete restrict,
  external_provider_order_id text not null check (length(btrim(external_provider_order_id)) between 1 and 128),
  submitted_quantity integer not null check (submitted_quantity > 0),
  provider_cost_per_1000_snapshot numeric(20, 6) check (provider_cost_per_1000_snapshot is null or provider_cost_per_1000_snapshot >= 0),
  request_status text not null check (request_status in ('submitted', 'uncertain', 'reconciliation_required')),
  provider_status text,
  provider_charge numeric(20, 6) check (provider_charge is null or provider_charge >= 0),
  remaining_quantity bigint check (remaining_quantity is null or remaining_quantity >= 0),
  start_count bigint check (start_count is null or start_count >= 0),
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  sanitized_error_code text,
  sanitized_error_message text,
  created_at timestamptz not null default now(),
  last_status_synchronized_at timestamptz,
  unique (provider_connection_id, external_provider_order_id)
);

create index provider_order_tracking_sync_idx
  on public.provider_order_tracking(last_status_synchronized_at nulls first, created_at);

create table public.provider_activity_logs (
  id uuid primary key default gen_random_uuid(),
  provider_connection_id uuid not null references public.provider_connections(id) on delete cascade,
  action text not null,
  outcome text not null,
  sanitized_diagnostic jsonb not null default '{}'::jsonb check (jsonb_typeof(sanitized_diagnostic) = 'object'),
  created_at timestamptz not null default now()
);

-- Only staff/admin may inspect tracking identifiers, provider costs, and logs.
alter table public.provider_catalog_entries enable row level security;
alter table public.provider_service_mappings enable row level security;
alter table public.campaigns enable row level security;
alter table public.provider_order_tracking enable row level security;
alter table public.provider_activity_logs enable row level security;

create policy provider_catalog_admin_all on public.provider_catalog_entries
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy provider_mappings_admin_all on public.provider_service_mappings
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy campaigns_read_owner_or_admin on public.campaigns
  for select to authenticated using (customer_id = (select auth.uid()) or (select public.is_admin()));
create policy provider_tracking_admin_read on public.provider_order_tracking
  for select to authenticated using ((select public.is_admin()));
create policy provider_activity_admin_read on public.provider_activity_logs
  for select to authenticated using ((select public.is_admin()));

grant select, insert, update, delete on public.provider_catalog_entries, public.provider_service_mappings to authenticated;
grant select on public.campaigns, public.provider_order_tracking, public.provider_activity_logs to authenticated;
grant select (platform) on public.services to authenticated;
grant all privileges on public.provider_catalog_entries, public.provider_service_mappings,
  public.campaigns, public.provider_order_tracking, public.provider_activity_logs to service_role;
grant all privileges on public.provider_connections, public.orders, public.order_runs to service_role;

-- A view-owner projection can read private mapping rows but returns no provider
-- identifiers, provider names, costs, mapping IDs, or secret references.
drop view public.customer_services;
create view public.customer_services with (security_barrier = true) as
select
  s.id,
  s.category_id,
  c.name as category_name,
  s.name,
  s.description,
  s.service_type,
  m.minimum_order as min_quantity,
  m.maximum_order as max_quantity,
  m.customer_price_per_1000_minor as sell_price_per_1000_minor,
  s.currency,
  (m.supports_refill = 'confirmed') as supports_refill,
  (m.supports_cancellation = 'confirmed') as supports_cancellation,
  m.minimum_per_run,
  m.maximum_per_run,
  m.engagement_category,
  m.platform
from public.services s
join lateral (
  select mapping.*
  from public.provider_service_mappings mapping
  join public.provider_connections pc on pc.id = mapping.provider_connection_id
  where mapping.service_id = s.id
    and mapping.platform = s.platform
    and mapping.is_approved and mapping.is_enabled
    and pc.is_enabled
  order by mapping.is_primary desc, mapping.priority, mapping.created_at
  limit 1
) m on true
left join public.service_categories c on c.id = s.category_id and c.is_active
where s.is_active and (s.category_id is null or c.id is not null);

grant select on public.customer_services to authenticated;

create view public.admin_provider_order_tracking with (security_barrier = true) as
select
  c.id as campaign_id,
  o.customer_id,
  p.display_name as customer_name,
  p.email as customer_email,
  o.id as service_order_id,
  o.service_id,
  o.service_name_snapshot,
  r.id as run_id,
  r.run_number,
  t.id as provider_tracking_id,
  o.provider_service_mapping_id,
  m.provider_connection_id,
  pc.connection_name as provider_name,
  o.external_service_id as provider_service_id,
  t.external_provider_order_id,
  coalesce(r.requested_quantity, o.quantity) as requested_quantity,
  t.submitted_quantity,
  o.target as target_url,
  r.submission_state,
  t.provider_status,
  t.provider_charge,
  t.remaining_quantity,
  t.start_count,
  t.currency as provider_currency,
  r.started_at as submission_attempted_at,
  t.created_at as provider_accepted_at,
  t.last_status_synchronized_at,
  coalesce(r.error_code, t.sanitized_error_code) as sanitized_error_code,
  coalesce(r.error_message, t.sanitized_error_message) as sanitized_error_message
from public.orders o
left join public.campaigns c on c.id = o.campaign_id
left join public.provider_service_mappings m on m.id = o.provider_service_mapping_id
join public.provider_connections pc on pc.id = o.provider_connection_id
join public.profiles p on p.id = o.customer_id
left join public.order_runs r on r.order_id = o.id and r.kind = 'submit'
left join public.provider_order_tracking t on t.run_id = r.id
where public.is_admin();
grant select on public.admin_provider_order_tracking to authenticated;

-- One atomic campaign charge. Provider submission is performed later by a
-- server-side dispatcher; this RPC only writes validated queued run records.
create or replace function public.create_instagram_campaign(
  p_idempotency_key uuid,
  p_reel_url text,
  p_profile_url text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_reel text := nullif(btrim(p_reel_url), '');
  v_profile text := nullif(btrim(p_profile_url), '');
  v_fingerprint text;
  v_existing public.campaigns%rowtype;
  v_campaign_id uuid;
  v_wallet public.wallets%rowtype;
  v_currency text;
  v_total bigint := 0;
  v_charge bigint;
  v_balance_after bigint;
  v_item jsonb;
  v_service public.services%rowtype;
  v_mapping public.provider_service_mappings%rowtype;
  v_category text;
  v_target text;
  v_quantity integer;
  v_runs jsonb;
  v_run jsonb;
  v_run_count integer;
  v_min_runs integer;
  v_max_runs integer;
  v_run_sum bigint;
  v_run_quantity integer;
  v_run_after integer;
  v_previous_after integer;
  v_run_number integer;
  v_service_charge bigint;
  v_order_id uuid;
  v_service_id uuid;
  v_duplicate_count integer;
begin
  if v_user_id is null or not public.is_active_customer() then
    raise exception 'Active customer account required';
  end if;
  if p_idempotency_key is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 7 then
    raise exception 'Invalid campaign parameters';
  end if;
  v_fingerprint := md5(coalesce(v_reel, '') || '|' || coalesce(v_profile, '') || '|' || p_items::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text || ':' || p_idempotency_key::text, 0));
  select c.* into v_existing from public.campaigns c
  where c.customer_id = v_user_id and c.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.request_fingerprint <> v_fingerprint then
      raise exception 'Idempotency key was already used with different campaign details';
    end if;
    return v_existing.id;
  end if;
  if v_reel is not null and (not public.is_valid_order_target(v_reel)
      or public.order_target_platform(v_reel) <> 'instagram'
      or v_reel !~* '^https://(www\.)?instagram\.com/reels?/[A-Za-z0-9_-]+/?([?#].*)?$') then
    raise exception 'Campaign Reel URL is invalid';
  end if;
  if v_profile is not null and (not public.is_valid_order_target(v_profile)
      or public.order_target_platform(v_profile) <> 'instagram'
      or v_profile !~* '^https://(www\.)?instagram\.com/[A-Za-z0-9._]{1,30}/?([?#].*)?$'
      or lower(regexp_replace(v_profile, '^https://(www\.)?instagram\.com/', '', 'i')) ~ '^(accounts|explore|p|reel|reels|stories|direct|about)(/|[?#]|$)') then
    raise exception 'Campaign Instagram profile URL is invalid';
  end if;

  select count(distinct value->>'service_id') into v_duplicate_count
  from jsonb_array_elements(p_items) as input_item(value);
  if v_duplicate_count <> jsonb_array_length(p_items) then
    raise exception 'A campaign cannot include the same service more than once';
  end if;

  -- Validate every catalog item and each run before any wallet mutation.
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if coalesce(v_item->>'service_id', '') !~* '^[0-9a-f-]{36}$'
       or coalesce(v_item->>'quantity', '') !~ '^[0-9]+$'
       or jsonb_typeof(v_item->'runs') <> 'array' then
      raise exception 'Campaign service input is malformed';
    end if;
    v_service_id := (v_item->>'service_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    v_runs := v_item->'runs';
    select s.* into v_service from public.services s
    where s.id = v_service_id and s.is_active and s.platform = 'instagram'
    for share;
    if not found then raise exception 'Selected service is unavailable'; end if;
    select m.* into v_mapping from public.provider_service_mappings m
    join public.provider_connections pc on pc.id = m.provider_connection_id
    where m.service_id = v_service.id and m.platform = 'instagram'
      and m.is_approved and m.is_enabled and pc.is_enabled
    order by m.is_primary desc, m.priority, m.created_at
    limit 1 for share of m, pc;
    if not found then raise exception 'Selected service has no approved active provider mapping'; end if;
    v_category := v_mapping.engagement_category;
    if v_category = 'Followers' then
      v_target := v_profile;
      if v_target is null then raise exception 'Followers require an Instagram profile URL'; end if;
    else
      v_target := v_reel;
      if v_target is null then raise exception 'Reel engagement services require an Instagram Reel URL'; end if;
    end if;
    if v_quantity < v_mapping.minimum_order or v_quantity > v_mapping.maximum_order then
      raise exception 'Quantity for % must be between % and %', v_category, v_mapping.minimum_order, v_mapping.maximum_order;
    end if;
    v_run_count := jsonb_array_length(v_runs);
    v_min_runs := ceil(v_quantity::numeric / v_mapping.maximum_per_run)::integer;
    v_max_runs := floor(v_quantity::numeric / v_mapping.minimum_per_run)::integer;
    if v_run_count < v_min_runs or v_run_count > v_max_runs then
      raise exception 'Run count for % must be between % and % under provider limits', v_category, v_min_runs, v_max_runs;
    end if;
    v_run_sum := 0;
    v_previous_after := -1;
    for v_run in select value from jsonb_array_elements(v_runs)
    loop
      if coalesce(v_run->>'quantity', '') !~ '^[0-9]+$'
         or coalesce(v_run->>'after_minutes', '') !~ '^[0-9]+$' then
        raise exception 'Run quantities and times must be non-negative integers';
      end if;
      v_run_quantity := (v_run->>'quantity')::integer;
      v_run_after := (v_run->>'after_minutes')::integer;
      if v_run_after > 10080 or v_run_after <= v_previous_after then
        raise exception 'Run start times must increase in order and finish within 168 hours';
      end if;
      v_previous_after := v_run_after;
      if v_run_quantity < v_mapping.minimum_per_run or v_run_quantity > v_mapping.maximum_per_run then
        raise exception 'A % run must be between % and % units', v_category, v_mapping.minimum_per_run, v_mapping.maximum_per_run;
      end if;
      v_run_sum := v_run_sum + v_run_quantity;
    end loop;
    if v_run_sum <> v_quantity then raise exception 'Scheduled runs must equal the requested service quantity'; end if;
    if v_currency is null then v_currency := v_service.currency;
    elsif v_currency <> v_service.currency then raise exception 'Campaign services must use the same wallet currency'; end if;
    v_service_charge := ceil(v_mapping.customer_price_per_1000_minor * v_quantity::numeric / 1000)::bigint;
    if v_service_charge <= 0 then raise exception 'Calculated service price is invalid'; end if;
    v_total := v_total + v_service_charge;
  end loop;

  select w.* into v_wallet from public.wallets w
  where w.user_id = v_user_id and w.currency = v_currency for update;
  if not found then raise exception 'Wallet for campaign currency does not exist'; end if;
  if v_wallet.balance_minor < v_total then raise exception 'Insufficient wallet balance'; end if;

  insert into public.campaigns(customer_id, reel_url, profile_url, idempotency_key, request_fingerprint, currency, charged_amount_minor)
  values (v_user_id, v_reel, v_profile, p_idempotency_key, v_fingerprint, v_currency, v_total)
  returning id into v_campaign_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_service_id := (v_item->>'service_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    v_runs := v_item->'runs';
    select s.* into v_service from public.services s where s.id = v_service_id for share;
    select m.* into v_mapping from public.provider_service_mappings m
    join public.provider_connections pc on pc.id = m.provider_connection_id
    where m.service_id = v_service.id and m.platform = 'instagram'
      and m.is_approved and m.is_enabled and pc.is_enabled
    order by m.is_primary desc, m.priority, m.created_at
    limit 1 for share of m, pc;
    v_target := case when v_mapping.engagement_category = 'Followers' then v_profile else v_reel end;
    v_service_charge := ceil(v_mapping.customer_price_per_1000_minor * v_quantity::numeric / 1000)::bigint;
    v_order_id := (substr(md5(v_campaign_id::text || ':' || v_service_id::text), 1, 8) || '-' || substr(md5(v_campaign_id::text || ':' || v_service_id::text), 9, 4) || '-4' || substr(md5(v_campaign_id::text || ':' || v_service_id::text), 14, 3) || '-a' || substr(md5(v_campaign_id::text || ':' || v_service_id::text), 18, 3) || '-' || substr(md5(v_campaign_id::text || ':' || v_service_id::text), 21, 12))::uuid;
    insert into public.orders (
      id, customer_id, wallet_id, service_id, provider_connection_id, external_service_id,
      provider_service_mapping_id, service_name_snapshot, target, quantity, sell_price_per_1000_minor, charged_amount_minor,
      currency, supports_refill, supports_cancellation, idempotency_key, campaign_id
    ) values (
      v_order_id, v_user_id, v_wallet.id, v_service.id, v_mapping.provider_connection_id,
      v_mapping.external_service_id, v_mapping.id, v_service.name, v_target, v_quantity,
      v_mapping.customer_price_per_1000_minor, v_service_charge, v_currency,
      v_mapping.supports_refill = 'confirmed', v_mapping.supports_cancellation = 'confirmed',
      (substr(md5(v_campaign_id::text || ':' || v_service_id::text), 1, 8) || '-' || substr(md5(v_campaign_id::text || ':' || v_service_id::text), 9, 4) || '-4' || substr(md5(v_campaign_id::text || ':' || v_service_id::text), 14, 3) || '-a' || substr(md5(v_campaign_id::text || ':' || v_service_id::text), 18, 3) || '-' || substr(md5(v_campaign_id::text || ':' || v_service_id::text), 21, 12))::uuid,
      v_campaign_id
    );
    v_balance_after := v_wallet.balance_minor - v_service_charge;
    update public.wallets set balance_minor = v_balance_after where id = v_wallet.id;
    insert into public.wallet_transactions(wallet_id, entry_type, amount_minor, balance_after_minor, order_id, idempotency_key, memo)
    values (v_wallet.id, 'order_charge', -v_service_charge, v_balance_after, v_order_id, 'order:' || v_order_id::text, 'Campaign service order charge');
    v_wallet.balance_minor := v_balance_after;

    v_run_number := 0;
    for v_run in select value from jsonb_array_elements(v_runs)
    loop
      v_run_number := v_run_number + 1;
      insert into public.order_runs(order_id, run_number, kind, status, request_summary, requested_quantity, scheduled_after_minutes, submission_state)
      values (v_order_id, v_run_number, 'submit', 'started', '{}'::jsonb,
        (v_run->>'quantity')::integer, (v_run->>'after_minutes')::integer, 'queued');
    end loop;
  end loop;

  return v_campaign_id;
end;
$$;

revoke all on function public.create_instagram_campaign(uuid, text, text, jsonb) from public, anon;
grant execute on function public.create_instagram_campaign(uuid, text, text, jsonb) to authenticated;

comment on column public.provider_connections.secret_name is
  'Secret reference only. Resolve using server-side Edge Function secrets; never store the credential value here.';
comment on column public.provider_order_tracking.provider_cost_per_1000_snapshot is
  'Admin-only acquisition cost snapshot. Do not include this column in customer projections.';
