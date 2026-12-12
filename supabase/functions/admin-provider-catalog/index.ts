import { createClient } from 'npm:@supabase/supabase-js@2';
import { SmmsunAdapter, type SmmsunService } from '../_shared/smmsun.ts';

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'content-type': 'application/json' } });

function mapCapability(value: unknown): 'confirmed' | 'unsupported' | 'unknown' {
  return value === true ? 'confirmed' : value === false ? 'unsupported' : 'unknown';
}
function parsePositiveInt(value: string | number): number | null {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}
function safeCatalogRow(providerId: string, row: SmmsunService) {
  const min = parsePositiveInt(row.min);
  const max = parsePositiveInt(row.max);
  const rate = Number(row.rate);
  if (!min || !max || max < min || !Number.isFinite(rate) || rate < 0) return null;
  return {
    provider_connection_id: providerId,
    external_service_id: String(row.service),
    provider_name: row.name,
    provider_type: row.type,
    provider_category: row.category,
    provider_rate: rate,
    provider_minimum: min,
    provider_maximum: max,
    refill_support: mapCapability(row.refill),
    cancellation_support: mapCapability(row.cancel),
    imported_at: new Date().toISOString(),
  };
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  if (!supabaseUrl || !serviceKey || !publishableKey) return json({ error: 'server_not_configured' }, 503);
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401);

  const authClient = createClient(supabaseUrl, publishableKey, { global: { headers: { authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authError } = await authClient.auth.getUser();
  if (authError || !userData.user) return json({ error: 'unauthorized' }, 401);
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: profile } = await db.from('profiles').select('role,is_active').eq('id', userData.user.id).maybeSingle();
  if (!profile || profile.role !== 'admin' || !profile.is_active) return json({ error: 'forbidden' }, 403);

  let payload: { providerConnectionId?: unknown; action?: unknown };
  try { payload = await request.json(); } catch { return json({ error: 'invalid_request' }, 400); }
  if (typeof payload.providerConnectionId !== 'string' || !['services', 'balance'].includes(String(payload.action))) return json({ error: 'invalid_request' }, 400);
  const { data: connection, error: connectionError } = await db.from('provider_connections')
    .select('id,api_base_url,secret_name,is_enabled,request_format,authentication_method,provider_definition:provider_definitions(code,adapter_key)')
    .eq('id', payload.providerConnectionId).maybeSingle();
  if (connectionError || !connection) return json({ error: 'provider_not_found' }, 404);
  const definition = Array.isArray(connection.provider_definition) ? connection.provider_definition[0] : connection.provider_definition;
  if (definition?.adapter_key !== 'smmsun' || connection.api_base_url !== 'https://my.smmsun.com/api/v2') return json({ error: 'unsupported_provider_configuration' }, 409);
  if (!connection.is_enabled) return json({ error: 'provider_disabled' }, 409);
  if (connection.authentication_method !== 'API key parameter' && connection.authentication_method !== 'api_key_parameter') return json({ error: 'authentication_method_unverified' }, 409);
  if (connection.request_format !== 'json' && connection.request_format !== 'form_urlencoded') return json({ error: 'request_format_requires_confirmation' }, 409);
  if (!connection.secret_name) return json({ error: 'secret_reference_missing' }, 409);
  const apiKey = Deno.env.get(connection.secret_name);
  if (!apiKey) return json({ error: 'provider_secret_not_configured' }, 503);

  const adapter = new SmmsunAdapter({ apiKey, endpoint: connection.api_base_url, requestFormat: connection.request_format === 'json' ? 'json' : 'form' });
  const now = new Date().toISOString();
  if (payload.action === 'services') {
    const result = await adapter.listServices();
    await db.from('provider_activity_logs').insert({ provider_connection_id: connection.id, action: 'services', outcome: result.ok ? 'success' : result.code, sanitized_diagnostic: result.diagnostic });
    if (!result.ok) {
      await db.from('provider_connections').update({ last_connection_state: result.code === 'http_error' ? 'unavailable' : 'unknown_response', last_checked_at: now }).eq('id', connection.id);
      return json({ error: result.code, diagnostic: result.diagnostic }, result.code === 'timeout' ? 504 : 502);
    }
    const rows = result.data.map(row => safeCatalogRow(connection.id, row)).filter(row => row !== null);
    if (rows.length !== result.data.length) return json({ error: 'catalog_contains_invalid_rows', imported: 0 }, 422);
    const { error: upsertError } = await db.from('provider_catalog_entries').upsert(rows, { onConflict: 'provider_connection_id,external_service_id' });
    if (upsertError) return json({ error: 'catalog_persistence_failed' }, 500);
    await db.from('provider_connections').update({ last_connection_state: 'connected', last_checked_at: now, last_successful_check_at: now }).eq('id', connection.id);
    return json({ imported: rows.length, catalog: rows.map(({ provider_connection_id: _providerId, imported_at: _importedAt, ...row }) => row), diagnostic: result.diagnostic });
  }

  const result = await adapter.getBalance();
  await db.from('provider_activity_logs').insert({ provider_connection_id: connection.id, action: 'balance', outcome: result.ok ? 'success' : result.code, sanitized_diagnostic: result.diagnostic });
  if (!result.ok) {
    await db.from('provider_connections').update({ last_connection_state: result.code === 'http_error' ? 'unavailable' : 'unknown_response', last_checked_at: now }).eq('id', connection.id);
    return json({ error: result.code, diagnostic: result.diagnostic }, result.code === 'timeout' ? 504 : 502);
  }
  const amount = Number(result.data.balance);
  if (!Number.isFinite(amount) || amount < 0 || !/^[A-Z]{3}$/.test(result.data.currency)) return json({ error: 'unknown_response', diagnostic: result.diagnostic }, 502);
  await db.from('provider_connections').update({ last_connection_state: 'connected', last_balance: amount, last_balance_currency: result.data.currency, last_checked_at: now, last_successful_check_at: now }).eq('id', connection.id);
  return json({ balance: amount, currency: result.data.currency, checkedAt: now, diagnostic: result.diagnostic });
});
