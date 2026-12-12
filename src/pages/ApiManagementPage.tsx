import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiManagementService, type ApiKeyMetadata, type ApiUsageSummary, type CreatedApiKey } from '../lib/api-management';

const endpointDocs = [
  { method: 'GET', path: '/api/v1/services', title: 'List services', description: 'Returns the customer-visible service catalog.', request: `curl -X GET "https://api.example.test/api/v1/services" \\\n  -H "Authorization: Bearer <YOUR_DEMO_API_KEY>"`, response: `{
  "data": [
    { "id": "svc_ig_views", "platform": "Instagram",
      "name": "Video views", "rate_per_1000": 0.24,
      "min": 100, "max": 50000 }
  ],
  "development_example": true
}` },
  { method: 'POST', path: '/api/v1/orders', title: 'Create order', description: 'Validates and previews an order request.', request: `curl -X POST "https://api.example.test/api/v1/orders" \\\n  -H "Authorization: Bearer <YOUR_DEMO_API_KEY>" \\\n  -H "Content-Type: application/json" \\\n  -d '{"service":"svc_ig_views","link":"https://instagram.com/example","quantity":1000}'`, response: `{
  "data": { "id": "ord_demo_01", "status": "pending",
    "charge": 0.24, "quantity": 1000 },
  "development_example": true
}` },
  { method: 'GET', path: '/api/v1/orders/{order_id}', title: 'Get order status', description: 'Returns status and delivery counts for an order you own.', request: `curl -X GET "https://api.example.test/api/v1/orders/ord_demo_01" \\\n  -H "Authorization: Bearer <YOUR_DEMO_API_KEY>"`, response: `{
  "data": { "id": "ord_demo_01", "status": "processing",
    "start_count": 2400, "remains": 410 },
  "development_example": true
}` },
  { method: 'GET', path: '/api/v1/balance', title: 'Get balance', description: 'Returns a wallet balance example for the authenticated customer.', request: `curl -X GET "https://api.example.test/api/v1/balance" \\\n  -H "Authorization: Bearer <YOUR_DEMO_API_KEY>"`, response: `{
  "data": { "currency": "USD", "balance": 248.60 },
  "development_example": true
}` },
];

function ApiStatus({ status }: { status: ApiKeyMetadata['status'] }) { return <span className={`api-key-status api-status-${status.toLowerCase()}`}><i />{status}</span>; }
function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    catch { setCopied(false); }
  };
  return <button className="api-copy" onClick={copy} title={`Copy ${label}`}>{copied ? 'Copied' : 'Copy'}</button>;
}

function ApiDialog({ children, onClose }: { children: React.ReactNode; onClose: () => void }) { return <div className="api-overlay" onMouseDown={onClose}><section className="api-dialog" onMouseDown={event => event.stopPropagation()}>{children}</section></div>; }

export default function ApiManagementPage() {
  const [keys, setKeys] = useState<ApiKeyMetadata[]>([]); const [usage, setUsage] = useState<ApiUsageSummary | null>(null);
  const [loading, setLoading] = useState(true); const [loadError, setLoadError] = useState('');
  const [createOpen, setCreateOpen] = useState(false); const [keyName, setKeyName] = useState(''); const [expiry, setExpiry] = useState('');
  const [createdKey, setCreatedKey] = useState<CreatedApiKey | null>(null); const [revokeTarget, setRevokeTarget] = useState<ApiKeyMetadata | null>(null);
  const [error, setError] = useState('');
  const refresh = async () => { try { setLoadError(''); setKeys(await apiManagementService.listKeys()); setUsage(apiManagementService.getUsage()); } catch { setLoadError('Unable to load development API management data.'); } finally { setLoading(false); } };
  useEffect(() => { void refresh(); }, []);
  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError('');
    try { const result = await apiManagementService.createKey({ name: keyName, expiresAt: expiry || undefined }); setCreatedKey(result); setCreateOpen(false); setKeyName(''); setExpiry(''); await refresh(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to create a development preview token.'); }
  };
  const revoke = async () => { if (!revokeTarget) return; try { await apiManagementService.revokeKey(revokeTarget.id); setRevokeTarget(null); await refresh(); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to revoke this demo key.'); setRevokeTarget(null); } };

  return <div className="api-page"><div className="page-heading api-page-heading"><div><div className="eyebrow">DEVELOPER TOOLS</div><h1>API management</h1><p>Manage customer API key previews and explore the example API.</p></div><button className="button button-primary" onClick={() => { setError(''); setCreateOpen(true); }}>＋ Create API key</button></div>
    <div className="api-dev-notice"><span>◇</span><div><strong>Development mode · API access is not enabled</strong><small>All keys, request metrics, endpoint examples, and responses on this page are demo data. No API authentication or real requests are active.</small></div></div>
    {error && <div className="api-page-error" role="alert">{error}<button onClick={() => setError('')}>Dismiss</button></div>}
    <div className="api-usage-grid">{[
      { label: 'Total requests', value: usage ? usage.totalRequests.toLocaleString() : '—', note: 'Development sample usage', icon: '↗' },
      { label: 'Requests · last 24 hours', value: usage ? usage.last24Hours.toLocaleString() : '—', note: 'Illustrative activity', icon: '◷' },
      { label: 'Demo success rate', value: usage ? `${usage.successRate.toFixed(1)}%` : '—', note: 'Not a live service metric', icon: '✓' },
      { label: 'Last demo request', value: usage?.lastUsedAt ?? '—', note: 'Across sample keys', icon: '⌁' },
    ].map(card => <article className="api-usage-card" key={card.label}><div><span>{card.label}</span><i>{card.icon}</i></div><strong>{card.value}</strong><small>{card.note}</small></article>)}</div>

    <section className="api-section api-key-section"><div className="api-section-heading"><div><h2>API keys</h2><p>Demo keys are shown masked. New preview tokens are displayed once and cannot authenticate.</p></div><span className="api-sample-badge">DEMO KEY DATA</span></div>
      {loading ? <div className="api-state">Loading development keys…</div> : loadError ? <div className="api-state api-state-error">{loadError}<button onClick={() => { setLoading(true); void refresh(); }}>Retry</button></div> : keys.length ? <><div className="api-key-table-wrap"><table className="api-table"><thead><tr><th>NAME</th><th>KEY</th><th>CREATED</th><th>LAST USED</th><th>REQUESTS</th><th>STATUS</th><th></th></tr></thead><tbody>{keys.map(key => <tr key={key.id}><td><strong>{key.name}</strong>{key.expiresAt && <small>Expires {key.expiresAt}</small>}</td><td><code>{key.maskedKey}</code></td><td>{key.createdAt}</td><td>{key.lastUsedAt ?? 'Never'}</td><td>{key.requestCount.toLocaleString()}</td><td><ApiStatus status={key.status} /></td><td><button className="api-revoke" disabled={key.status !== 'Active'} onClick={() => setRevokeTarget(key)}>Revoke</button></td></tr>)}</tbody></table></div><div className="api-key-cards">{keys.map(key => <article className="api-key-card" key={key.id}><div><strong>{key.name}</strong><ApiStatus status={key.status} /></div><code>{key.maskedKey}</code><span>Created {key.createdAt} · Last used {key.lastUsedAt ?? 'Never'}</span><div><small>{key.requestCount.toLocaleString()} demo requests</small><button className="api-revoke" disabled={key.status !== 'Active'} onClick={() => setRevokeTarget(key)}>Revoke</button></div></article>)}</div></> : <div className="api-state">No demo keys created yet.</div>}
    </section>

    <section className="api-section api-docs-section"><div className="api-section-heading"><div><h2>API documentation</h2><p>Customer endpoints shown for documentation preview only. These routes are not active.</p></div><span className="api-sample-badge">EXAMPLES ONLY</span></div><div className="api-docs-notice">Never include provider credentials or sensitive customer data in API requests. Admin endpoints are not available here.</div>
      <div className="api-endpoints">{endpointDocs.map(endpoint => <details className="api-endpoint" key={endpoint.path}><summary><span className={`api-method method-${endpoint.method.toLowerCase()}`}>{endpoint.method}</span><code>{endpoint.path}</code><span className="api-endpoint-title">{endpoint.title}</span><span className="api-expand">⌄</span></summary><div className="api-endpoint-body"><p>{endpoint.description}</p><div className="api-code-heading"><strong>Request example</strong><CopyButton value={endpoint.request} label="request example" /></div><pre><code>{endpoint.request}</code></pre><div className="api-code-heading"><strong>Response example</strong><CopyButton value={endpoint.response} label="response example" /></div><pre><code>{endpoint.response}</code></pre></div></details>)}</div>
    </section>
    <div className="api-bottom-note">Development demo only · No API authentication, provider access, admin endpoints, or live usage tracking is enabled.</div>

    {createOpen && <ApiDialog onClose={() => setCreateOpen(false)}><button className="api-dialog-close" onClick={() => setCreateOpen(false)}>×</button><div className="eyebrow">DEMO KEY PREVIEW</div><h2>Create API key</h2><p>This creates a local demo token that cannot authenticate or access customer data.</p><form onSubmit={create} className="api-create-form"><label>Key name<input value={keyName} onChange={event => setKeyName(event.target.value)} placeholder="e.g. Analytics dashboard" required /></label><label>Optional expiry<input type="date" value={expiry} min={new Date().toISOString().slice(0, 10)} onChange={event => setExpiry(event.target.value)} /></label>{error && <span className="api-form-error">{error}</span>}<button className="button button-primary" type="submit">Generate demo token</button></form></ApiDialog>}
    {createdKey && <ApiDialog onClose={() => setCreatedKey(null)}><button className="api-dialog-close" onClick={() => setCreatedKey(null)}>×</button><div className="eyebrow">DISPLAYED ONCE</div><h2>Demo token created</h2><p>{createdKey.warning}</p><div className="api-token-box"><code>{createdKey.tokenOnce}</code><CopyButton value={createdKey.tokenOnce} label="demo token" /></div><div className="api-token-warning">Copy this now if you need it for interface testing. The adapter stores only its SHA-256 hash; closing this dialog discards the plaintext token.</div><button className="button button-primary api-dialog-done" onClick={() => setCreatedKey(null)}>I’ve copied it · Close</button></ApiDialog>}
    {revokeTarget && <ApiDialog onClose={() => setRevokeTarget(null)}><button className="api-dialog-close" onClick={() => setRevokeTarget(null)}>×</button><div className="eyebrow">CONFIRM REVOCATION</div><h2>Revoke “{revokeTarget.name}”?</h2><p>This will mark this demo key as revoked in the current development session. It does not affect any real API access.</p><div className="api-dialog-actions"><button className="button button-secondary" onClick={() => setRevokeTarget(null)}>Keep key</button><button className="api-danger-button" onClick={() => void revoke()}>Revoke demo key</button></div></ApiDialog>}
  </div>;
}
