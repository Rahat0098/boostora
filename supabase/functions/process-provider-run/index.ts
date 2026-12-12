import { createClient } from 'npm:@supabase/supabase-js@2';
import { SmmsunAdapter } from '../_shared/smmsun.ts';

const corsHeaders = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-boostora-worker-secret', 'access-control-allow-methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'content-type': 'application/json' } });

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const expectedSecret = Deno.env.get('BOOSTORA_PROVIDER_WORKER_SECRET');
  if (!expectedSecret || request.headers.get('x-boostora-worker-secret') !== expectedSecret) return json({ error: 'unauthorized' }, 401);
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRole) return json({ error: 'server_not_configured' }, 503);
  let body: { runId?: unknown };
  try { body = await request.json(); } catch { return json({ error: 'invalid_request' }, 400); }
  if (typeof body.runId !== 'string') return json({ error: 'invalid_request' }, 400);

  const db = createClient(url, serviceRole, { auth: { persistSession: false, autoRefreshToken: false } });
  // Atomic single-winner claim. A processing/uncertain run is never resubmitted.
  const { data: claimed, error: claimError } = await db.from('order_runs')
    .update({ submission_state: 'processing', status: 'started', started_at: new Date().toISOString() })
    .eq('id', body.runId).eq('kind', 'submit').eq('submission_state', 'queued')
    .select('id').maybeSingle();
  if (claimError) return json({ error: 'run_claim_failed' }, 500);
  if (!claimed) return json({ error: 'run_not_queued_or_already_claimed' }, 409);

  const { data: run, error: runError } = await db.from('order_runs')
    .select('id,order_id,requested_quantity,scheduled_after_minutes,created_at,orders!inner(id,target,external_service_id,provider_connection_id,provider_service_mapping_id,status)')
    .eq('id', claimed.id).maybeSingle();
  if (runError || !run) {
    await db.from('order_runs').update({ submission_state: 'reconciliation_required', status: 'uncertain', error_code: 'run_lookup_failed', error_message: 'Run data unavailable after claim.' }).eq('id', claimed.id);
    return json({ error: 'run_lookup_failed', reconciliationRequired: true }, 500);
  }
  const order = Array.isArray(run.orders) ? run.orders[0] : run.orders;
  if (!order || !run.requested_quantity || !run.scheduled_after_minutes && run.scheduled_after_minutes !== 0) {
    await db.from('order_runs').update({ submission_state: 'failed', status: 'failed', error_code: 'invalid_run_record', error_message: 'Required run fields are missing.' }).eq('id', claimed.id);
    return json({ error: 'invalid_run_record' }, 422);
  }
  const { data: mapping, error: mappingError } = await db.from('provider_service_mappings')
    .select('id,provider_connection_id,external_service_id,provider_rate_per_1000,is_approved,is_enabled,native_drip_feed')
    .eq('id', order.provider_service_mapping_id).maybeSingle();
  const { data: connection, error: connectionError } = await db.from('provider_connections')
    .select('id,api_base_url,secret_name,is_enabled,request_format,authentication_method,provider_definition:provider_definitions(adapter_key)')
    .eq('id', order.provider_connection_id).maybeSingle();
  const definition = connection && (Array.isArray(connection.provider_definition) ? connection.provider_definition[0] : connection.provider_definition);
  if (mappingError || connectionError || !mapping || !connection || mapping.provider_connection_id !== connection.id
      || !mapping.is_approved || !mapping.is_enabled || !connection.is_enabled || definition?.adapter_key !== 'smmsun') {
    await db.from('order_runs').update({ submission_state: 'failed', status: 'failed', error_code: 'provider_mapping_unavailable', error_message: 'Approved provider mapping or enabled connection is unavailable.' }).eq('id', claimed.id);
    return json({ error: 'provider_mapping_unavailable' }, 409);
  }
  if (connection.authentication_method !== 'API key parameter' && connection.authentication_method !== 'api_key_parameter') {
    await db.from('order_runs').update({ submission_state: 'failed', status: 'failed', error_code: 'authentication_method_unverified', error_message: 'Authentication method is not supported by the configured adapter.' }).eq('id', claimed.id);
    return json({ error: 'authentication_method_unverified' }, 409);
  }
  const dueAt = Date.parse(run.created_at) + Number(run.scheduled_after_minutes) * 60_000;
  if (Date.now() < dueAt) {
    await db.from('order_runs').update({ submission_state: 'queued', status: 'started', started_at: null }).eq('id', claimed.id).eq('submission_state', 'processing');
    return json({ error: 'run_not_due', dueAt: new Date(dueAt).toISOString() }, 409);
  }
  if (connection.request_format !== 'json' && connection.request_format !== 'form_urlencoded') {
    await db.from('order_runs').update({ submission_state: 'failed', status: 'failed', error_code: 'request_format_unverified', error_message: 'Request format must be explicitly configured after documentation review.' }).eq('id', claimed.id);
    return json({ error: 'request_format_unverified' }, 409);
  }
  const apiKey = connection.secret_name ? Deno.env.get(connection.secret_name) : null;
  if (!apiKey) {
    await db.from('order_runs').update({ submission_state: 'failed', status: 'failed', error_code: 'provider_secret_missing', error_message: 'Server-side provider secret is not configured.' }).eq('id', claimed.id);
    return json({ error: 'provider_secret_missing' }, 503);
  }

  const adapter = new SmmsunAdapter({ apiKey, endpoint: connection.api_base_url, requestFormat: connection.request_format === 'json' ? 'json' : 'form' });
  let result;
  try {
    result = await adapter.addOrder({ service: order.external_service_id, link: order.target, quantity: run.requested_quantity });
  } catch {
    await db.from('order_runs').update({ submission_state: 'failed', status: 'failed', error_code: 'provider_request_rejected', error_message: 'Provider request was rejected before dispatch.' }).eq('id', claimed.id);
    return json({ error: 'provider_request_rejected' }, 422);
  }
  if (!result.ok) {
    await db.from('order_runs').update({ submission_state: 'uncertain', status: 'uncertain', error_code: result.code, error_message: 'Provider response did not confirm whether the order was accepted.', response_summary: result.diagnostic, finished_at: new Date().toISOString() }).eq('id', claimed.id);
    await db.from('provider_activity_logs').insert({ provider_connection_id: connection.id, action: 'add', outcome: 'uncertain', sanitized_diagnostic: result.diagnostic });
    return json({ error: 'provider_result_uncertain', reconciliationRequired: true, diagnostic: result.diagnostic }, 502);
  }
  const externalOrderId = String(result.data.order).trim();
  if (!externalOrderId || externalOrderId.length > 128) {
    await db.from('order_runs').update({ submission_state: 'uncertain', status: 'uncertain', error_code: 'unknown_response', error_message: 'Provider returned an unusable order identifier.', response_summary: result.diagnostic, finished_at: new Date().toISOString() }).eq('id', claimed.id);
    return json({ error: 'provider_result_uncertain', reconciliationRequired: true }, 502);
  }
  const { error: trackingError } = await db.from('provider_order_tracking').insert({
    run_id: claimed.id,
    provider_service_mapping_id: mapping.id,
    provider_connection_id: connection.id,
    external_provider_order_id: externalOrderId,
    submitted_quantity: run.requested_quantity,
    provider_cost_per_1000_snapshot: mapping.provider_rate_per_1000,
    request_status: 'submitted',
  });
  if (trackingError) {
    await db.from('order_runs').update({ submission_state: 'reconciliation_required', status: 'uncertain', error_code: 'tracking_write_failed', error_message: 'Provider accepted the request but identifier persistence failed.', response_summary: result.diagnostic, finished_at: new Date().toISOString() }).eq('id', claimed.id);
    return json({ error: 'tracking_persistence_failed', reconciliationRequired: true }, 500);
  }
  await db.from('order_runs').update({ submission_state: 'submitted', status: 'succeeded', response_summary: { accepted: true, diagnostic: result.diagnostic }, finished_at: new Date().toISOString() }).eq('id', claimed.id);
  await db.from('orders').update({ status: 'submitted' }).eq('id', run.order_id).eq('status', 'queued');
  await db.from('provider_activity_logs').insert({ provider_connection_id: connection.id, action: 'add', outcome: 'accepted', sanitized_diagnostic: result.diagnostic });
  return json({ submitted: true, runId: claimed.id, providerOrderIdStored: true, deliveryStatus: 'pending_provider_status' });
});
