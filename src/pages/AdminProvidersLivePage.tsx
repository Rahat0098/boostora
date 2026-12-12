import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

interface LiveProvider {
  id: string;
  connection_name: string;
  api_base_url: string;
  api_type: string;
  secret_name: string | null;
  is_enabled: boolean;
  request_format: 'unverified' | 'json' | 'form_urlencoded';
  authentication_method: string;
  last_connection_state: string;
  last_balance: number | null;
  last_balance_currency: string | null;
  last_checked_at: string | null;
  last_successful_check_at: string | null;
  provider_definitions: { id: string; code: string; display_name: string; adapter_key: string } | { id: string; code: string; display_name: string; adapter_key: string }[];
}
interface ImportedService {
  external_service_id: string;
  provider_name: string;
  provider_type: string;
  provider_category: string;
  provider_rate: number;
  provider_minimum: number;
  provider_maximum: number;
  refill_support: string;
  cancellation_support: string;
  imported_at: string;
}
interface ProviderDraft {
  id?: string;
  name: string;
  endpoint: string;
  apiType: string;
  secretName: string;
  requestFormat: LiveProvider['request_format'];
  authenticationMethod: string;
}
const emptyDraft: ProviderDraft = { name: '', endpoint: '', apiType: 'smm_standard', secretName: '', requestFormat: 'unverified', authenticationMethod: 'API key parameter' };

function providerDefinition(provider: LiveProvider) { return Array.isArray(provider.provider_definitions) ? provider.provider_definitions[0] : provider.provider_definitions; }
function displayDate(value: string | null) { return value ? new Date(value).toLocaleString() : 'Not checked'; }

export default function AdminProvidersLivePage() {
  const [providers, setProviders] = useState<LiveProvider[]>([]);
  const [draft, setDraft] = useState<ProviderDraft | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<ImportedService[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const client = supabase;
  const load = useCallback(async () => {
    if (!client) { setError('Supabase is not configured.'); setLoading(false); return; }
    setLoading(true); setError('');
    const { data, error: queryError } = await client.from('provider_connections')
      .select('id,connection_name,api_base_url,api_type,secret_name,is_enabled,request_format,authentication_method,last_connection_state,last_balance,last_balance_currency,last_checked_at,last_successful_check_at,provider_definitions!inner(id,code,display_name,adapter_key)')
      .order('created_at', { ascending: false });
    if (queryError) setError(queryError.message);
    else setProviders((data ?? []) as unknown as LiveProvider[]);
    setLoading(false);
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  const selected = providers.find(provider => provider.id === selectedId) ?? null;

  const save = async () => {
    if (!client || !draft) return;
    setBusy(true); setError(''); setMessage('');
    try {
      if (!draft.name.trim() || !draft.secretName.trim()) throw new Error('Provider name and server-side secret reference are required.');
      const endpoint = new URL(draft.endpoint.trim());
      if (endpoint.protocol !== 'https:') throw new Error('Provider endpoint must use HTTPS.');
      if (!/^[A-Z][A-Z0-9_]{2,63}$/.test(draft.secretName.trim())) throw new Error('Use an uppercase environment-style secret reference, not a credential value.');
      const adapterKey = draft.name.trim().toLowerCase() === 'smmsun' ? 'smmsun' : 'custom_rest';
      const code = draft.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 48);
      let definitionId: string | undefined;
      const { data: found, error: lookupError } = await client.from('provider_definitions').select('id').eq('code', code).maybeSingle();
      if (lookupError) throw lookupError;
      definitionId = found?.id;
      if (!definitionId) {
        const { data: created, error: insertDefinitionError } = await client.from('provider_definitions')
          .insert({ code, display_name: draft.name.trim(), adapter_key: adapterKey }).select('id').single();
        if (insertDefinitionError) throw insertDefinitionError;
        definitionId = created.id;
      }
      const values = {
        provider_definition_id: definitionId,
        connection_name: draft.name.trim(),
        api_base_url: endpoint.toString().replace(/\/$/, ''),
        api_type: draft.apiType,
        secret_name: draft.secretName.trim(),
        request_format: draft.requestFormat,
        authentication_method: draft.authenticationMethod,
      };
      const result = draft.id
        ? await client.from('provider_connections').update(values).eq('id', draft.id)
        : await client.from('provider_connections').insert(values);
      if (result.error) throw result.error;
      setDraft(null); setMessage('Provider configuration saved to the Boostora database. Credentials remain in server-side secrets.');
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Provider configuration could not be saved.'); }
    finally { setBusy(false); }
  };

  const setEnabled = async (provider: LiveProvider, enabled: boolean) => {
    if (!client || !window.confirm(`${enabled ? 'Enable' : 'Disable'} ${provider.connection_name}?`)) return;
    setBusy(true); setError('');
    const { error: updateError } = await client.from('provider_connections').update({ is_enabled: enabled }).eq('id', provider.id);
    if (updateError) setError(updateError.message); else await load();
    setBusy(false);
  };

  const providerAction = async (action: 'services' | 'balance') => {
    if (!client || !selected) return;
    setBusy(true); setError(''); setMessage(''); setCatalog([]);
    const { data, error: invokeError } = await client.functions.invoke('admin-provider-catalog', { body: { providerConnectionId: selected.id, action } });
    if (invokeError) setError(invokeError.message);
    else if (data?.error) setError(String(data.error));
    else if (action === 'balance') setMessage(`Provider balance: ${data.balance} ${data.currency} · checked ${displayDate(data.checkedAt)}. This is a live server response.`);
    else { setCatalog((data.catalog ?? []) as ImportedService[]); setMessage(`${Number(data.imported ?? 0)} provider catalog rows imported into the admin-only catalog. Customer visibility is unchanged until each service is mapped and approved.`); }
    await load();
    setBusy(false);
  };

  return <div className="admin-providers-page">
    <div className="page-heading admin-providers-heading"><div><div className="eyebrow">INTEGRATION OPERATIONS</div><h1>Provider management</h1><p>Database-backed provider configuration and authenticated server-side checks.</p></div><button className="button button-primary" onClick={() => setDraft({ ...emptyDraft })}>＋ Add provider</button></div>
    <div className="provider-demo-banner"><span>🔒</span><div><strong>Live admin provider configuration</strong><small>Provider secrets are read only by server functions; this page stores reference names only.</small></div><b>SERVER SIDE</b></div>
    {error && <div className="provider-page-error" role="alert">{error}<button onClick={() => setError('')}>Dismiss</button></div>}
    {message && <div className="provider-result-note" role="status">{message}<button onClick={() => setMessage('')}>Dismiss</button></div>}
    <section className="provider-directory"><div className="provider-directory-heading"><div><h2>Provider directory</h2><p>Connection data is read from the Boostora Supabase project.</p></div><button className="provider-secondary" onClick={() => void load()}>Refresh</button></div>
      {loading ? <div className="provider-empty">Loading configured providers…</div> : providers.length ? <div className="provider-table-scroll"><table className="provider-table"><thead><tr><th>PROVIDER</th><th>API ENDPOINT</th><th>API TYPE / REQUEST</th><th>CONNECTION</th><th>LAST ATTEMPT</th><th>LAST SUCCESS</th><th>BALANCE</th><th>STATUS</th><th></th></tr></thead><tbody>{providers.map(provider => { const def = providerDefinition(provider); return <tr key={provider.id} onClick={() => { setSelectedId(provider.id); setCatalog([]); }}><td><strong>{provider.connection_name}</strong><small>{def?.code}</small></td><td>{provider.api_base_url}</td><td>{provider.api_type} · {provider.request_format}</td><td>{provider.last_connection_state}</td><td>{displayDate(provider.last_checked_at)}</td><td>{displayDate(provider.last_successful_check_at)}</td><td>{provider.last_balance === null ? 'Not checked' : `${provider.last_balance} ${provider.last_balance_currency ?? ''}`}</td><td>{provider.is_enabled ? 'Enabled' : 'Disabled'}</td><td><button className="provider-view" onClick={event => { event.stopPropagation(); setSelectedId(provider.id); }}>Manage →</button></td></tr>; })}</tbody></table></div> : <div className="provider-empty"><strong>No provider configurations</strong><small>Add a provider reference to begin. This does not connect it until server secrets and settings are configured.</small></div>}
    </section>
    {selected && <section className="provider-directory"><div className="provider-directory-heading"><div><h2>{selected.connection_name}</h2><p>{selected.api_base_url}</p></div><button className="provider-secondary" onClick={() => setSelectedId(null)}>Close</button></div>
      <div className="provider-detail-section"><h3>Configuration and status</h3><div className="provider-config-grid"><div><span>API type</span><strong>{selected.api_type}</strong></div><div><span>Request format</span><strong>{selected.request_format}</strong></div><div><span>Authentication method</span><strong>{selected.authentication_method}</strong></div><div><span>Secret reference</span><strong>{selected.secret_name ?? 'Not set'}</strong></div><div><span>Last attempt</span><strong>{displayDate(selected.last_checked_at)}</strong></div><div><span>Last successful check</span><strong>{displayDate(selected.last_successful_check_at)}</strong></div><div><span>Balance</span><strong>{selected.last_balance === null ? 'Not checked' : `${selected.last_balance} ${selected.last_balance_currency ?? ''}`}</strong></div></div></div>
      <div className="provider-sim-actions"><button disabled={busy || !selected.is_enabled} onClick={() => void providerAction('services')}>Refresh provider service catalog</button><button disabled={busy || !selected.is_enabled} onClick={() => void providerAction('balance')}>Check live balance</button><button onClick={() => setDraft({ id: selected.id, name: selected.connection_name, endpoint: selected.api_base_url, apiType: selected.api_type, secretName: selected.secret_name ?? '', requestFormat: selected.request_format, authenticationMethod: selected.authentication_method })}>Edit configuration</button><button disabled={busy} onClick={() => void setEnabled(selected, !selected.is_enabled)}>{selected.is_enabled ? 'Disable provider' : 'Enable provider'}</button></div>
      {!!catalog.length && <div className="provider-table-scroll"><h3>Imported provider catalog · not published</h3><table className="provider-table"><thead><tr><th>EXTERNAL SERVICE ID</th><th>PROVIDER SERVICE</th><th>TYPE / CATEGORY</th><th>RATE</th><th>MIN / MAX</th><th>REFILL / CANCEL</th><th>IMPORTED</th></tr></thead><tbody>{catalog.map(row => <tr key={row.external_service_id}><td>{row.external_service_id}</td><td>{row.provider_name}</td><td>{row.provider_type} · {row.provider_category}</td><td>{row.provider_rate}</td><td>{row.provider_minimum} / {row.provider_maximum}</td><td>{row.refill_support} / {row.cancellation_support}</td><td>{displayDate(row.imported_at)}</td></tr>)}</tbody></table><p>Catalog entries remain in the admin-only import table. Create a separate approved service mapping before customer visibility.</p></div>}
    </section>}
    {draft && <div className="provider-overlay" onMouseDown={() => setDraft(null)}><section className="provider-form-dialog" role="dialog" aria-modal="true" onMouseDown={event => event.stopPropagation()}><button className="provider-close" onClick={() => setDraft(null)} aria-label="Close form">×</button><div className="eyebrow">DATABASE CONFIGURATION</div><h2>{draft.id ? 'Edit provider' : 'Add provider'}</h2><p>Do not enter a provider key here. Configure the secret value in Supabase Edge Function secrets.</p><form className="provider-form" onSubmit={event => { event.preventDefault(); void save(); }}>
      <label>Provider name<input required value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
      <label>API endpoint<input required type="url" value={draft.endpoint} onChange={event => setDraft({ ...draft, endpoint: event.target.value })} placeholder="https://my.smmsun.com/api/v2" /></label>
      <label>API type<select value={draft.apiType} onChange={event => setDraft({ ...draft, apiType: event.target.value })}><option value="smm_standard">SMM reseller API</option><option value="custom_rest">Custom REST API</option><option value="demo">Development adapter</option></select></label>
      <label>Request format<select value={draft.requestFormat} onChange={event => setDraft({ ...draft, requestFormat: event.target.value as ProviderDraft['requestFormat'] })}><option value="unverified">Unverified</option><option value="json">JSON</option><option value="form_urlencoded">Form URL Encoded</option></select></label>
      <label>Authentication method<select value={draft.authenticationMethod} onChange={event => setDraft({ ...draft, authenticationMethod: event.target.value })}><option>API key parameter</option><option>Bearer token</option><option>Basic authentication</option><option>None</option></select></label>
      <label>Server-side secret reference<input required value={draft.secretName} onChange={event => setDraft({ ...draft, secretName: event.target.value.toUpperCase() })} placeholder="PROVIDER_SECRET_REFERENCE" /><small>Reference name only, never the secret value.</small></label>
      {error && <div className="provider-form-error" role="alert">{error}</div>}<div className="provider-form-actions"><button type="button" className="provider-secondary" onClick={() => setDraft(null)}>Cancel</button><button type="submit" className="provider-primary" disabled={busy}>{busy ? 'Saving…' : 'Save configuration'}</button></div>
    </form></section></div>}
  </div>;
}
