-- Run against a disposable local Supabase database after applying all migrations:
--   psql "$LOCAL_SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase_9b_1_order_security.sql
-- Requires a privileged local test connection to create auth.users fixtures and SET ROLE.
-- The transaction is rolled back; do not point this at production.

begin;

do $url_tests$
begin
  if not public.is_valid_order_target('https://instagram.com/p/demo') then raise exception 'valid Instagram URL rejected'; end if;
  if not public.is_valid_order_target('https://www.instagram.com/p/demo') then raise exception 'valid Instagram subdomain rejected'; end if;
  if not public.is_valid_order_target('https://vm.tiktok.com/demo') then raise exception 'valid TikTok subdomain rejected'; end if;
  if not public.is_valid_order_target('https://youtu.be/demo') then raise exception 'valid YouTube short URL rejected'; end if;
  if not public.is_valid_order_target('https://fb.watch/demo') then raise exception 'valid Facebook short URL rejected'; end if;
  if not public.is_valid_order_target('https://x.com/example/status/1') then raise exception 'valid X URL rejected'; end if;
  if not public.is_valid_order_target('https://instagram.com:443/p/demo') then raise exception 'explicit HTTPS default port rejected'; end if;
  if public.order_target_platform('https://www.instagram.com/p/demo') <> 'instagram' then raise exception 'Instagram platform mapping failed'; end if;
  if public.order_target_platform('https://vm.tiktok.com/demo') <> 'tiktok' then raise exception 'TikTok platform mapping failed'; end if;
  if public.order_target_platform('https://youtu.be/demo') <> 'youtube' then raise exception 'YouTube platform mapping failed'; end if;
  if public.order_target_platform('https://fb.watch/demo') <> 'facebook' then raise exception 'Facebook platform mapping failed'; end if;
  if public.order_target_platform('https://twitter.com/example/status/1') <> 'x' then raise exception 'X/Twitter platform mapping failed'; end if;
  if public.order_target_platform('https://snapchat.com/story/demo') is not null then raise exception 'unsupported platform was mapped'; end if;

  if public.is_valid_order_target('http://instagram.com/p/demo') then raise exception 'HTTP URL accepted'; end if;
  if public.is_valid_order_target('https://instagram.com.evil.test/p/demo') then raise exception 'lookalike hostname accepted'; end if;
  if public.is_valid_order_target('https://instagram.com@evil.test/p/demo') then raise exception 'userinfo hostname confusion accepted'; end if;
  if public.is_valid_order_target('https://instagram.com:8443/p/demo') then raise exception 'non-default port accepted'; end if;
  if public.is_valid_order_target('https://127.0.0.1/demo') then raise exception 'IP target accepted'; end if;
  if public.is_valid_order_target('https://instagram.com bad') then raise exception 'raw whitespace accepted'; end if;
  if public.is_valid_order_target('https://-bad.instagram.com/p/demo') then raise exception 'invalid DNS label accepted'; end if;
end;
$url_tests$;

do $fixtures$
declare
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_provider_definition uuid;
  v_connection uuid;
  v_service uuid;
  v_wallet_a uuid;
  v_wallet_b uuid;
  v_foreign_order uuid;
  v_refill_order uuid;
  v_cancel_order uuid;
  v_deposit_a uuid;
  v_deposit_b uuid;
  v_ticket_a uuid;
  v_ticket_b uuid;
  v_code text := 'sec_test_' || replace(gen_random_uuid()::text, '-', '');
begin
  insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', v_code || '_a@example.test', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Security Test A"}'::jsonb, now(), now()),
    (v_b, 'authenticated', 'authenticated', v_code || '_b@example.test', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Security Test B"}'::jsonb, now(), now());

  if (select count(*) from public.profiles where id in (v_a, v_b) and role = 'customer' and is_active) <> 2 then
    raise exception 'auth signup profile trigger did not create active customer profiles';
  end if;

  insert into public.provider_definitions (code, display_name, adapter_key)
  values (v_code, 'Security test provider', v_code)
  returning id into v_provider_definition;
  insert into public.provider_connections (provider_definition_id, connection_name, api_base_url, is_enabled)
  values (v_provider_definition, 'security-test', 'https://provider.example.test/api', true)
  returning id into v_connection;
  insert into public.services (
    provider_connection_id, external_service_id, name, description, service_type,
    min_quantity, max_quantity, provider_cost_per_1000_minor, sell_price_per_1000_minor,
    currency, supports_refill, supports_cancellation, is_active, platform
  ) values (
    v_connection, v_code, 'Security test service', '', 'standard',
    1, 10000, 100, 1000, 'USD', true, true, true, 'instagram'
  ) returning id into v_service;

  begin
    insert into public.services (
      provider_connection_id, external_service_id, name, service_type,
      min_quantity, max_quantity, provider_cost_per_1000_minor,
      sell_price_per_1000_minor, currency, is_active, platform
    ) values (
      v_connection, v_code || '_unsupported', 'Unsupported platform test', 'standard',
      1, 10000, 100, 1000, 'USD', true, 'snapchat'
    );
    raise exception 'unsupported service platform was accepted';
  exception when check_violation then null;
  end;

  insert into public.wallets (user_id, currency, balance_minor) values (v_a, 'USD', 10000) returning id into v_wallet_a;
  insert into public.wallets (user_id, currency, balance_minor) values (v_b, 'USD', 20000) returning id into v_wallet_b;

  insert into public.orders (
    customer_id, wallet_id, service_id, provider_connection_id, external_service_id,
    service_name_snapshot, target, quantity, sell_price_per_1000_minor, charged_amount_minor,
    currency, supports_refill, supports_cancellation, status, idempotency_key
  ) values
    (v_a, v_wallet_a, v_service, v_connection, v_code, 'Security test service', 'https://instagram.com/refill', 100, 1000, 100, 'USD', true, true, 'completed', gen_random_uuid())
    returning id into v_refill_order;

  insert into public.orders (
    customer_id, wallet_id, service_id, provider_connection_id, external_service_id,
    service_name_snapshot, target, quantity, sell_price_per_1000_minor, charged_amount_minor,
    currency, supports_refill, supports_cancellation, status, idempotency_key
  ) values
    (v_a, v_wallet_a, v_service, v_connection, v_code, 'Security test service', 'https://instagram.com/cancel', 100, 1000, 100, 'USD', true, true, 'in_progress', gen_random_uuid())
    returning id into v_cancel_order;

  insert into public.orders (
    customer_id, wallet_id, service_id, provider_connection_id, external_service_id,
    service_name_snapshot, target, quantity, sell_price_per_1000_minor, charged_amount_minor,
    currency, supports_refill, supports_cancellation, status, idempotency_key
  ) values
    (v_b, v_wallet_b, v_service, v_connection, v_code, 'Security test service', 'https://instagram.com/foreign', 100, 1000, 100, 'USD', true, true, 'in_progress', gen_random_uuid())
    returning id into v_foreign_order;

  insert into public.deposits (customer_id, wallet_id, amount_minor, currency, idempotency_key)
  values (v_a, v_wallet_a, 1000, 'USD', gen_random_uuid()) returning id into v_deposit_a;
  insert into public.deposits (customer_id, wallet_id, amount_minor, currency, idempotency_key)
  values (v_b, v_wallet_b, 1000, 'USD', gen_random_uuid()) returning id into v_deposit_b;
  insert into public.support_tickets (customer_id, subject, category) values (v_a, 'Test A ticket', 'other') returning id into v_ticket_a;
  insert into public.support_tickets (customer_id, subject, category) values (v_b, 'Test B ticket', 'other') returning id into v_ticket_b;

  perform set_config('boostora.test.customer_a', v_a::text, true);
  perform set_config('boostora.test.customer_b', v_b::text, true);
  perform set_config('boostora.test.service', v_service::text, true);
  perform set_config('boostora.test.wallet_a', v_wallet_a::text, true);
  perform set_config('boostora.test.refill_order', v_refill_order::text, true);
  perform set_config('boostora.test.cancel_order', v_cancel_order::text, true);
  perform set_config('boostora.test.foreign_order', v_foreign_order::text, true);
  perform set_config('boostora.test.deposit_b', v_deposit_b::text, true);
  perform set_config('boostora.test.ticket_b', v_ticket_b::text, true);
  if v_deposit_a is null or v_ticket_a is null then raise exception 'fixture creation failed'; end if;
end;
$fixtures$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('boostora.test.customer_a'), true);

do $customer_tests$
declare
  v_customer uuid := current_setting('boostora.test.customer_a')::uuid;
  v_service uuid := current_setting('boostora.test.service')::uuid;
  v_wallet uuid := current_setting('boostora.test.wallet_a')::uuid;
  v_refill_order uuid := current_setting('boostora.test.refill_order')::uuid;
  v_cancel_order uuid := current_setting('boostora.test.cancel_order')::uuid;
  v_foreign_order uuid := current_setting('boostora.test.foreign_order')::uuid;
  v_foreign_deposit uuid := current_setting('boostora.test.deposit_b')::uuid;
  v_foreign_ticket uuid := current_setting('boostora.test.ticket_b')::uuid;
  v_order_id uuid;
  v_repeat_id uuid;
  v_refill_id uuid;
  v_cancel_id uuid;
  v_key uuid := gen_random_uuid();
  v_before bigint;
  v_after bigint;
  v_balance bigint;
  v_amount numeric;
  v_url text;
  v_urls text[] := array[
    'http://instagram.com/p/demo',
    'https://instagram.com.evil.test/p/demo',
    'https://instagram.com@evil.test/p/demo',
    'https://instagram.com:8443/p/demo',
    'https://127.0.0.1/demo',
    'https://instagram.com raw-space'
  ];
  v_rejected boolean;
  v_order_count bigint;
begin
  if (select count(*) from public.profiles where id in (v_customer, current_setting('boostora.test.customer_b')::uuid)) <> 1 then raise exception 'profile RLS ownership failed'; end if;
  if (select count(*) from public.wallets where user_id in (v_customer, current_setting('boostora.test.customer_b')::uuid)) <> 1 then raise exception 'wallet RLS ownership failed'; end if;
  if exists (select 1 from public.orders where id = v_foreign_order) then raise exception 'foreign order visible'; end if;
  if exists (select 1 from public.deposits where id = v_foreign_deposit) then raise exception 'foreign deposit visible'; end if;
  if exists (select 1 from public.support_tickets where id = v_foreign_ticket) then raise exception 'foreign support ticket visible'; end if;

  v_rejected := false;
  begin
    execute 'select provider_cost_per_1000_minor from public.services where id = $1' into v_amount using v_service;
  exception when insufficient_privilege then v_rejected := true;
  end;
  if not v_rejected then raise exception 'customer could select provider cost'; end if;
  v_rejected := false;
  begin
    execute 'select external_service_id from public.services where id = $1' into v_url using v_service;
  exception when insufficient_privilege then v_rejected := true;
  end;
  if not v_rejected then raise exception 'customer could select provider service ID'; end if;

  select balance_minor into v_before from public.wallets where id = v_wallet;
  v_order_id := public.place_order(v_service, 'https://www.instagram.com/p/valid', 100, v_key);
  select balance_minor into v_after from public.wallets where id = v_wallet;
  if v_before - v_after <> 100 then raise exception 'order charge amount incorrect'; end if;
  if (select count(*) from public.wallet_transactions where order_id = v_order_id and amount_minor = -100 and balance_after_minor = v_after) <> 1 then
    raise exception 'order ledger entry missing or inconsistent';
  end if;

  v_repeat_id := public.place_order(v_service, 'https://www.instagram.com/p/valid', 100, v_key);
  if v_repeat_id <> v_order_id then raise exception 'idempotent order retry returned a different ID'; end if;
  if (select balance_minor from public.wallets where id = v_wallet) <> v_after then raise exception 'idempotent order retry charged twice'; end if;

  select count(*) into v_order_count from public.orders where customer_id = v_customer;
  v_rejected := false;
  begin
    perform public.place_order(v_service, 'https://www.tiktok.com/@demo/video/1', 100, gen_random_uuid());
  exception when others then
    if sqlerrm not like '%does not match the selected service%' then raise; end if;
    v_rejected := true;
  end;
  if not v_rejected then raise exception 'service/target platform mismatch was accepted'; end if;
  if (select count(*) from public.orders where customer_id = v_customer) <> v_order_count then raise exception 'platform mismatch created an order'; end if;
  if (select balance_minor from public.wallets where id = v_wallet) <> v_after then raise exception 'platform mismatch changed wallet balance'; end if;

  v_rejected := false;
  begin
    perform public.place_order(v_service, 'https://youtube.com/watch?v=changed', 100, v_key);
  exception when raise_exception then v_rejected := true;
  end;
  if not v_rejected then raise exception 'order idempotency conflict was accepted'; end if;
  if (select balance_minor from public.wallets where id = v_wallet) <> v_after then raise exception 'idempotency conflict changed wallet'; end if;

  foreach v_url in array v_urls loop
    v_rejected := false;
    begin
      perform public.place_order(v_service, v_url, 100, gen_random_uuid());
    exception when raise_exception then v_rejected := true;
    end;
    if not v_rejected then raise exception 'invalid order URL accepted: %', v_url; end if;
  end loop;
  if (select balance_minor from public.wallets where id = v_wallet) <> v_after then raise exception 'invalid URL changed wallet'; end if;

  v_rejected := false;
  begin
    perform public.request_refill(null, gen_random_uuid(), null);
  exception when raise_exception then v_rejected := true;
  end;
  if not v_rejected then raise exception 'null refill order ID accepted'; end if;
  v_rejected := false;
  begin
    perform public.request_refill(v_foreign_order, gen_random_uuid(), null);
  exception when raise_exception then v_rejected := true;
  end;
  if not v_rejected then raise exception 'foreign refill order accepted'; end if;
  v_key := gen_random_uuid();
  v_refill_id := public.request_refill(v_refill_order, v_key, 'first request');
  if public.request_refill(v_refill_order, v_key, 'first request') <> v_refill_id then raise exception 'refill retry ID mismatch'; end if;
  v_rejected := false;
  begin
    perform public.request_refill(v_refill_order, v_key, 'changed request');
  exception when raise_exception then v_rejected := true;
  end;
  if not v_rejected then raise exception 'refill idempotency conflict was accepted'; end if;

  v_rejected := false;
  begin
    perform public.request_cancellation(null, gen_random_uuid(), null);
  exception when raise_exception then v_rejected := true;
  end;
  if not v_rejected then raise exception 'null cancellation order ID accepted'; end if;
  v_rejected := false;
  begin
    perform public.request_cancellation(v_foreign_order, gen_random_uuid(), null);
  exception when raise_exception then v_rejected := true;
  end;
  if not v_rejected then raise exception 'foreign cancellation order accepted'; end if;
  v_key := gen_random_uuid();
  v_cancel_id := public.request_cancellation(v_cancel_order, v_key, 'first request');
  if public.request_cancellation(v_cancel_order, v_key, 'first request') <> v_cancel_id then raise exception 'cancellation retry ID mismatch'; end if;
  v_rejected := false;
  begin
    perform public.request_cancellation(v_cancel_order, v_key, 'changed request');
  exception when raise_exception then v_rejected := true;
  end;
  if not v_rejected then raise exception 'cancellation idempotency conflict was accepted'; end if;

  v_rejected := false;
  begin
    update public.wallets set balance_minor = balance_minor + 1 where id = v_wallet;
  exception when insufficient_privilege then v_rejected := true;
  end;
  if not v_rejected then raise exception 'customer directly updated wallet balance'; end if;
  v_rejected := false;
  begin
    insert into public.wallet_transactions (wallet_id, entry_type, amount_minor, balance_after_minor, idempotency_key)
    values (v_wallet, 'manual_credit', 1, v_after + 1, 'security-test-direct-write');
  exception when insufficient_privilege then v_rejected := true;
  end;
  if not v_rejected then raise exception 'customer directly inserted wallet ledger row'; end if;
  select balance_minor into v_balance from public.wallets where id = v_wallet;
  if v_balance <> v_after then raise exception 'wallet changed after rejected direct writes'; end if;
  if (select count(*) from public.wallet_transactions where order_id = v_order_id) <> 1 then raise exception 'ledger changed after rejected direct write'; end if;
end;
$customer_tests$;

reset role;
rollback;
