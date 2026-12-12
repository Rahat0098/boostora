-- Disposable-database test for migration 20261210000600.
-- Run only after migrations 001-006 on a disposable Boostora Supabase database:
-- psql "$LOCAL_SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/provider_campaign_security.sql
-- Creates auth fixtures and rolls all records back. Never use production.
begin;

do $fixtures$
declare
  v_customer uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_definition uuid;
  v_definition_alt uuid;
  v_connection uuid;
  v_connection_alt uuid;
  v_service uuid;
  v_service_likes uuid;
  v_mapping uuid;
  v_mapping_backup uuid;
  v_wallet uuid;
  v_code text := 'camp_test_' || replace(gen_random_uuid()::text, '-', '');
begin
  insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_customer, 'authenticated', 'authenticated', v_code || '_a@example.test', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_other, 'authenticated', 'authenticated', v_code || '_b@example.test', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());
  insert into public.provider_definitions(code, display_name, adapter_key) values (v_code, 'Disposable test provider', v_code) returning id into v_definition;
  insert into public.provider_connections(provider_definition_id, connection_name, api_base_url, is_enabled)
  values (v_definition, 'fixture', 'https://provider.example.test/api', true) returning id into v_connection;
  insert into public.services(provider_connection_id, external_service_id, name, description, service_type,
    min_quantity, max_quantity, provider_cost_per_1000_minor, sell_price_per_1000_minor, currency, is_active, platform)
  values (v_connection, 'fixture-views', 'Fixture Instagram views', '', 'standard', 100, 10000, 25, 100, 'USD', true, 'instagram')
  returning id into v_service;
  insert into public.provider_service_mappings(service_id, provider_connection_id, external_service_id,
    provider_service_name, platform, engagement_category, provider_rate_per_1000,
    customer_price_per_1000_minor, minimum_order, maximum_order, minimum_per_run, maximum_per_run,
    is_approved, is_enabled, is_primary)
  values (v_service, v_connection, 'fixture-views', 'Fixture provider views', 'instagram', 'Views', 25, 100,
    100, 10000, 10, 50, true, true, true) returning id into v_mapping;
  insert into public.provider_definitions(code, display_name, adapter_key) values (v_code || '_alt', 'Second disposable provider', v_code || '_alt') returning id into v_definition_alt;
  insert into public.provider_connections(provider_definition_id, connection_name, api_base_url, is_enabled)
  values (v_definition_alt, 'fixture-alt', 'https://provider-alt.example.test/api', true) returning id into v_connection_alt;
  insert into public.provider_service_mappings(service_id, provider_connection_id, external_service_id,
    provider_service_name, platform, engagement_category, provider_rate_per_1000,
    customer_price_per_1000_minor, minimum_order, maximum_order, minimum_per_run, maximum_per_run,
    is_approved, is_enabled, is_primary, priority)
  values (v_service, v_connection_alt, 'fixture-views-alt', 'Fixture alternate views', 'instagram', 'Views', 30, 100,
    100, 10000, 10, 50, true, true, false, 200) returning id into v_mapping_backup;
  insert into public.services(provider_connection_id, external_service_id, name, description, service_type,
    min_quantity, max_quantity, provider_cost_per_1000_minor, sell_price_per_1000_minor, currency, is_active, platform)
  values (v_connection_alt, 'fixture-likes', 'Fixture Instagram likes', '', 'standard', 100, 10000, 30, 100, 'USD', true, 'instagram')
  returning id into v_service_likes;
  insert into public.provider_service_mappings(service_id, provider_connection_id, external_service_id,
    provider_service_name, platform, engagement_category, provider_rate_per_1000,
    customer_price_per_1000_minor, minimum_order, maximum_order, minimum_per_run, maximum_per_run,
    is_approved, is_enabled, is_primary)
  values (v_service_likes, v_connection_alt, 'fixture-likes', 'Fixture provider likes', 'instagram', 'Likes', 30, 100,
    100, 10000, 10, 50, true, true, true);
  insert into public.wallets(user_id, currency, balance_minor) values (v_customer, 'USD', 1000) returning id into v_wallet;
  perform set_config('boostora.test.campaign_customer', v_customer::text, true);
  perform set_config('boostora.test.campaign_other', v_other::text, true);
  perform set_config('boostora.test.campaign_service', v_service::text, true);
  perform set_config('boostora.test.campaign_service_likes', v_service_likes::text, true);
  perform set_config('boostora.test.campaign_mapping', v_mapping::text, true);
  perform set_config('boostora.test.campaign_mapping_backup', v_mapping_backup::text, true);
  perform set_config('boostora.test.campaign_wallet', v_wallet::text, true);
end;
$fixtures$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('boostora.test.campaign_customer'), true);

do $campaign_checks$
declare
  v_key uuid := gen_random_uuid();
  v_service uuid := current_setting('boostora.test.campaign_service')::uuid;
  v_service_likes uuid := current_setting('boostora.test.campaign_service_likes')::uuid;
  v_wallet uuid := current_setting('boostora.test.campaign_wallet')::uuid;
  v_customer uuid := current_setting('boostora.test.campaign_customer')::uuid;
  v_other uuid := current_setting('boostora.test.campaign_other')::uuid;
  v_payload jsonb;
  v_campaign uuid;
  v_replayed uuid;
  v_balance bigint;
  v_rejected boolean;
begin
  v_payload := jsonb_build_array(jsonb_build_object('service_id', v_service, 'quantity', 100,
    'runs', jsonb_build_array(jsonb_build_object('quantity', 30, 'after_minutes', 0),
      jsonb_build_object('quantity', 30, 'after_minutes', 60), jsonb_build_object('quantity', 40, 'after_minutes', 120))),
    jsonb_build_object('service_id', v_service_likes, 'quantity', 100,
      'runs', jsonb_build_array(jsonb_build_object('quantity', 40, 'after_minutes', 0), jsonb_build_object('quantity', 60, 'after_minutes', 30))));
  v_campaign := public.create_instagram_campaign(v_key, 'https://www.instagram.com/reel/ABC123/', null, v_payload);
  perform set_config('boostora.test.campaign_id', v_campaign::text, true);
  v_replayed := public.create_instagram_campaign(v_key, 'https://www.instagram.com/reel/ABC123/', null, v_payload);
  if v_campaign <> v_replayed then raise exception 'campaign idempotent replay did not return original campaign'; end if;
  if (select count(*) from public.orders where campaign_id = v_campaign) <> 2 then raise exception 'multi-service campaign should create two internal service orders'; end if;
  if (select count(*) from public.order_runs r join public.orders o on o.id = r.order_id where o.campaign_id = v_campaign and r.submission_state = 'queued') <> 5 then raise exception 'campaign run queue did not retain each service schedule'; end if;
  select balance_minor into v_balance from public.wallets where id = v_wallet;
  if v_balance <> 980 then raise exception 'multi-service campaign should charge one atomic total'; end if;
  if (select count(*) from public.wallet_transactions t join public.orders o on o.id = t.order_id where o.campaign_id = v_campaign and t.entry_type = 'order_charge') <> 2 then raise exception 'campaign ledger entries missing or duplicated'; end if;
  if exists (select 1 from public.provider_service_mappings where id = current_setting('boostora.test.campaign_mapping')::uuid) then raise exception 'customer can read admin provider mapping'; end if;
  if exists (select 1 from public.campaigns where customer_id = v_other) then raise exception 'customer can read another customer campaign'; end if;

  v_rejected := false;
  begin
    perform public.create_instagram_campaign(v_key, 'https://www.instagram.com/reel/ABC123/', null,
      jsonb_build_array(jsonb_build_object('service_id', v_service, 'quantity', 100,
        'runs', jsonb_build_array(jsonb_build_object('quantity', 50, 'after_minutes', 0), jsonb_build_object('quantity', 50, 'after_minutes', 10)) )));
  exception when others then v_rejected := true;
  end;
  if not v_rejected then raise exception 'same idempotency key with changed details was accepted'; end if;

  v_rejected := false;
  begin
    perform public.create_instagram_campaign(gen_random_uuid(), 'https://www.instagram.com/reel/ABC123/', null,
      jsonb_build_array(jsonb_build_object('service_id', v_service, 'quantity', 100,
        'runs', jsonb_build_array(jsonb_build_object('quantity', 5, 'after_minutes', 0), jsonb_build_object('quantity', 95, 'after_minutes', 10)) )));
  exception when others then v_rejected := true;
  end;
  if not v_rejected then raise exception 'run below provider minimum was accepted'; end if;
  if (select balance_minor from public.wallets where id = v_wallet) <> 980 then raise exception 'rejected run changed wallet'; end if;
end;
$campaign_checks$;

reset role;
do $tracking_checks$
declare
  v_campaign uuid := current_setting('boostora.test.campaign_id')::uuid;
  v_expected_mapping uuid := current_setting('boostora.test.campaign_mapping')::uuid;
  v_run uuid;
  v_order uuid;
begin
  select o.id, r.id into v_order, v_run from public.orders o
  join public.order_runs r on r.order_id = o.id
  where o.campaign_id = v_campaign and o.service_id = current_setting('boostora.test.campaign_service')::uuid
  order by r.run_number limit 1;
  if (select provider_service_mapping_id from public.orders where id = v_order) <> v_expected_mapping then
    raise exception 'campaign did not choose the configured primary provider mapping';
  end if;
  insert into public.provider_order_tracking(run_id, provider_service_mapping_id, provider_connection_id,
    external_provider_order_id, submitted_quantity, request_status)
  values (v_run, v_expected_mapping, (select provider_connection_id from public.provider_service_mappings where id = v_expected_mapping),
    'fixture-external-order-77', 30, 'submitted');
  if not exists (select 1 from public.provider_order_tracking t join public.order_runs r on r.id = t.run_id
    join public.orders o on o.id = r.order_id where t.external_provider_order_id = 'fixture-external-order-77' and o.id = v_order) then
    raise exception 'external provider order ID is not linked to its exact internal run';
  end if;
end;
$tracking_checks$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('boostora.test.campaign_customer'), true);
do $tracking_rls$
begin
  if exists (select 1 from public.provider_order_tracking where external_provider_order_id = 'fixture-external-order-77') then
    raise exception 'customer can read protected provider order tracking';
  end if;
end;
$tracking_rls$;

rollback;
