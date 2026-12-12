import { createClient } from 'npm:@supabase/supabase-js@2';
import { SmmsunAdapter } from '../_shared/smmsun.ts';

const corsHeaders = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'content-type': 'application/json' } });

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  const authorization = request.headers.get('authorization');
  if (!url || !serviceRole || !publishableKey || !authorization?.startsWith('Bearer ')) return json({ error: 'server_not_configured_or_unauthorized' }, 401);
  const auth = createClient(url, publishableKey, { global: { headers: { authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authError } = await auth.auth.getUser();
  if (authError || !userData.user) return json({ error: 'unauthorized' }, 401);
  const db = createClient(url, serviceRole, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: profile } = await db.from('profiles').select('role,is_active').eq('id', userData.user.id).maybeSingle();
  if (!profile || profile.role !== 'admin' || !profile.is_active) return json({ error: 'forbidden' }, 403);
  let body: { trackingIds?: unknown };
  try { body = await request.json(); } catch { return json({ error: 'invalid_request' }, 400); }
  if (!Array.isArray(body.trackingIds) || body.trackingIds.length < 1 || body.trackingIds.length > 100 || body.trackingIds.some(id => typeof id !== 'string')) return json({ error: 'tracking_ids_must_contain_1_to_100_values' }, 400);
  const ids = [...new Set(body.trackingIds as string[])];
  const { data: rows, error: selectError } = await db.from('provider_order_tracking')
    .select('id,provider_connection_id,external_provider_order_id,request_status')
    .in('id', ids).eq('request_status', 'submitted');
  if (selectError) return json({ error: 'tracking_lookup_failed' }, 500);
  if (!rows || rows.length !== ids.length) return json({ error: 'one_or_more_tracking_records_unavailable' }, 404);
  const now = new Date().toISOString();
  let updated = 0;
  const failures: { trackingId: string; code: string }[] = [];
  for (const row of rows) {
    const { data: connection, error: connectionError } = await db.from('provider_connections')
      .select('id,api_base_url,secret_name,request_format,authentication_method,provider_definition:provider_definitions(adapter_key)')
      .eq('id', row.provider_connection_id).maybeSingle();
    const definition = connection && (Array.isArray(connection.provider_definition) ? connection.provider_definition[0] : connection.provider_definition);
    if (connectionError || !connection || definition?.adapter_key !== 'smmsun' || !connection.secret_name
        || (connection.request_format !== 'json' && connection.request_format !== 'form_urlencoded')
        || (connection.authentication_method !== 'API key parameter' && connection.authentication_method !== 'api_key_parameter')) {
      failures.push({ trackingId: row.id, code: 'provider_configuration_unavailable' });
      continue;
    }
    const key = Deno.env.get(connection.secret_name);
    if (!key) { failures.push({ trackingId: row.id, code: 'provider_secret_missing' }); continue; }
    const adapter = new SmmsunAdapter({ apiKey: key, endpoint: connection.api_base_url, requestFormat: connection.request_format === 'json' ? 'json' : 'form' });
    const result = await adapter.getOrderStatus(row.external_provider_order_id);
    await db.from('provider_activity_logs').insert({ provider_connection_id: connection.id, action: 'status', outcome: result.ok ? 'success' : result.code, sanitized_diagnostic: result.diagnostic });
    if (!result.ok) {
      await db.from('provider_connections').update({ last_connection_state: result.code === 'http_error' ? 'unavailable' : 'unknown_response', last_checked_at: now }).eq('id', connection.id);
      failures.push({ trackingId: row.id, code: result.code }); continue;
    }
    const charge = Number(result.data.charge);
    const startCount = Number(result.data.start_count);
    const remaining = Number(result.data.remains);
    if (![charge, startCount, remaining].every(value => Number.isFinite(value) && value >= 0) || !/^[A-Z]{3}$/.test(result.data.currency)) {
      failures.push({ trackingId: row.id, code: 'unknown_response' });
      continue;
    }
    const { error: updateError } = await db.from('provider_order_tracking').update({
      provider_status: result.data.status,
      provider_charge: charge,
      remaining_quantity: remaining,
      start_count: startCount,
      currency: result.data.currency,
      last_status_synchronized_at: now,
    }).eq('id', row.id).eq('request_status', 'submitted');
    if (updateError) failures.push({ trackingId: row.id, code: 'status_persistence_failed' });
    else {
      updated++;
      await db.from('provider_connections').update({ last_connection_state: 'connected', last_checked_at: now, last_successful_check_at: now }).eq('id', connection.id);
    }
  }
  return json({ requested: ids.length, updated, failures, checkedAt: now });
});
