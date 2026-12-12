-- Boostora access control. Customer-facing reads use narrow, read-only views.

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'::public.account_role
      and p.is_active
  );
$$;

create function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role in ('support'::public.account_role, 'admin'::public.account_role)
      and p.is_active
  );
$$;

create function public.is_active_customer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'customer'::public.account_role
      and p.is_active
  );
$$;

create function public.provider_connection_is_enabled(p_connection_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.provider_connections pc
    where pc.id = p_connection_id and pc.is_enabled
  );
$$;

create function public.service_category_is_visible(p_category_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.service_categories c
    join public.provider_connections pc on pc.id = c.provider_connection_id
    where c.id = p_category_id and c.is_active and pc.is_enabled
  );
$$;

revoke all on function public.is_admin() from public, anon;
revoke all on function public.is_staff() from public, anon;
revoke all on function public.is_active_customer() from public, anon;
revoke all on function public.provider_connection_is_enabled(uuid) from public, anon;
revoke all on function public.service_category_is_visible(uuid) from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.is_staff() to authenticated, service_role;
grant execute on function public.is_active_customer() to authenticated, service_role;
grant execute on function public.provider_connection_is_enabled(uuid) to authenticated, service_role;
grant execute on function public.service_category_is_visible(uuid) to authenticated, service_role;

alter table public.profiles enable row level security;
alter table public.provider_definitions enable row level security;
alter table public.provider_connections enable row level security;
alter table public.service_categories enable row level security;
alter table public.services enable row level security;
alter table public.wallets enable row level security;
alter table public.orders enable row level security;
alter table public.order_runs enable row level security;
alter table public.deposits enable row level security;
alter table public.payment_records enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.refill_requests enable row level security;
alter table public.cancellation_requests enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.admin_settings enable row level security;

create policy profiles_read_self_or_admin on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy provider_definitions_admin_all on public.provider_definitions
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
create policy provider_connections_admin_all on public.provider_connections
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
create policy service_categories_public_read on public.service_categories
  for select to authenticated
  using (
    (select public.is_admin())
    or (is_active and (select public.provider_connection_is_enabled(provider_connection_id)))
  );
create policy service_categories_admin_write on public.service_categories
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
create policy services_public_read on public.services
  for select to authenticated
  using (
    (select public.is_admin())
    or (
      is_active
      and (select public.provider_connection_is_enabled(provider_connection_id))
      and (category_id is null or (select public.service_category_is_visible(category_id)))
    )
  );
create policy services_admin_all on public.services
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy wallets_read_owner_or_admin on public.wallets
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy orders_read_owner_or_admin on public.orders
  for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_admin()));
create policy order_runs_read_staff on public.order_runs
  for select to authenticated
  using ((select public.is_staff()));
create policy deposits_read_owner_or_admin on public.deposits
  for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_admin()));
create policy payment_records_read_admin on public.payment_records
  for select to authenticated
  using ((select public.is_admin()));
create policy wallet_transactions_read_owner_or_admin on public.wallet_transactions
  for select to authenticated
  using (
    exists (
      select 1 from public.wallets w
      where w.id = wallet_id
        and (w.user_id = (select auth.uid()) or (select public.is_admin()))
    )
  );
create policy refill_requests_read_owner_or_admin on public.refill_requests
  for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_admin()));
create policy cancellation_requests_read_owner_or_admin on public.cancellation_requests
  for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_admin()));

create policy support_tickets_read_owner_or_staff on public.support_tickets
  for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_staff()));
create policy support_tickets_insert_owner on public.support_tickets
  for insert to authenticated
  with check (
    customer_id = (select auth.uid())
    and (select public.is_active_customer())
    and assigned_to is null
    and status = 'open'
    and priority = 'normal'
  );
create policy support_tickets_update_staff on public.support_tickets
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));
create policy support_messages_read_ticket_owner_or_staff on public.support_messages
  for select to authenticated
  using (
    (select public.is_staff())
    or exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id and t.customer_id = (select auth.uid())
    )
  );
create policy support_messages_insert_customer on public.support_messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and sender_type = 'customer'
    and (select public.is_active_customer())
    and exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id
        and t.customer_id = (select auth.uid())
        and t.status in ('open', 'pending_customer', 'pending_staff')
    )
  );
create policy support_messages_insert_staff on public.support_messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and sender_type = 'staff'
    and (select public.is_staff())
    and exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id and t.status <> 'closed'
    )
  );

create policy admin_settings_admin_all on public.admin_settings
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()) and (updated_by is null or updated_by = (select auth.uid())));

-- Service catalog view intentionally omits provider identifiers, provider costs, and raw metadata.
create view public.customer_services with (security_barrier = true, security_invoker = true) as
select
  s.id,
  s.category_id,
  c.name as category_name,
  s.name,
  s.description,
  s.service_type,
  s.min_quantity,
  s.max_quantity,
  s.sell_price_per_1000_minor,
  s.currency,
  s.supports_refill,
  s.supports_cancellation
from public.services s
left join public.service_categories c on c.id = s.category_id and c.is_active
where s.is_active and (s.category_id is null or c.id is not null);

create view public.customer_orders with (security_barrier = true, security_invoker = true) as
select
  o.id,
  o.service_name_snapshot,
  o.target,
  o.quantity,
  o.charged_amount_minor,
  o.currency,
  o.status,
  o.provider_start_count,
  o.provider_remains,
  o.created_at,
  o.updated_at
from public.orders o
where o.customer_id = (select auth.uid());

create view public.customer_wallets with (security_barrier = true, security_invoker = true) as
select w.id, w.currency, w.balance_minor, w.created_at, w.updated_at
from public.wallets w
where w.user_id = (select auth.uid());

create or replace function public.reject_wallet_transaction_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Wallet ledger entries are immutable; add a compensating transaction.';
end;
$$;

create trigger wallet_transactions_immutable
  before update or delete on public.wallet_transactions
  for each row execute function public.reject_wallet_transaction_mutation();

revoke all on function public.reject_wallet_transaction_mutation() from public, anon, authenticated;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant usage on schema public to authenticated, service_role;

grant select on public.profiles to authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;
grant select, insert, update, delete on public.provider_definitions, public.provider_connections to authenticated;
grant select (id, name, sort_order, is_active, created_at, updated_at)
  on public.service_categories to authenticated;
grant select (id, category_id, name, description, service_type, min_quantity, max_quantity,
  sell_price_per_1000_minor, currency, supports_refill, supports_cancellation, is_active,
  created_at, updated_at) on public.services to authenticated;
grant select (id, user_id, currency, balance_minor, created_at, updated_at) on public.wallets to authenticated;
grant select (id, customer_id, service_name_snapshot, target, quantity, charged_amount_minor, currency,
  status, provider_start_count, provider_remains, created_at, updated_at) on public.orders to authenticated;
grant select on public.order_runs, public.deposits,
  public.payment_records, public.wallet_transactions, public.refill_requests,
  public.cancellation_requests to authenticated;
grant select, insert on public.support_tickets to authenticated;
grant update (status, priority, assigned_to) on public.support_tickets to authenticated;
grant select, insert on public.support_messages to authenticated;
grant select, insert, update, delete on public.admin_settings to authenticated;
grant select on public.customer_services, public.customer_orders, public.customer_wallets to authenticated;

grant all privileges on public.profiles, public.provider_definitions, public.provider_connections,
  public.service_categories, public.services, public.wallets, public.orders, public.order_runs,
  public.deposits, public.payment_records, public.refill_requests, public.cancellation_requests,
  public.support_tickets, public.support_messages, public.admin_settings to service_role;
grant select on public.wallet_transactions to service_role;
revoke insert, update, delete, truncate on public.wallet_transactions from anon, authenticated, service_role;
