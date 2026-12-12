import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  ADMIN_ORDER_TRACKING_PAGE_SIZE,
  ADMIN_ORDER_TRACKING_SYNC_LIMIT,
  filterProviderOrderRows,
  getSyncTrackingIds,
  paginateProviderOrderRows,
  type ProviderOrderRow,
} from '../lib/admin-order-tracking';

function date(value: string | null) { return value ? new Date(value).toLocaleString() : '—'; }

export default function AdminOrdersLivePage() {
  const [rows, setRows] = useState<ProviderOrderRow[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ProviderOrderRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const client = supabase;
  const load = useCallback(async () => {
    if (!client) { setError('Supabase is not configured.'); setLoading(false); return; }
    setLoading(true); setError('');
    const { data, error: queryError } = await client.from('admin_provider_order_tracking').select('*').order('submission_attempted_at', { ascending: false, nullsFirst: false });
    if (queryError) setError(queryError.message); else setRows((data ?? []) as ProviderOrderRow[]);
    setLoading(false);
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  const matches = useMemo(() => filterProviderOrderRows(rows, query, filter), [rows, filter, query]);
  const { items: visible, page: currentPage, pageCount } = useMemo(() => paginateProviderOrderRows(matches, page, ADMIN_ORDER_TRACKING_PAGE_SIZE), [matches, page]);
  useEffect(() => { if (page !== currentPage) setPage(currentPage); }, [page, currentPage]);
  const syncStatus = async (trackingIds: string[]) => {
    if (!client || !trackingIds.length) return;
    if (trackingIds.length > ADMIN_ORDER_TRACKING_SYNC_LIMIT) {
      setError(`Select no more than ${ADMIN_ORDER_TRACKING_SYNC_LIMIT} provider orders per status request.`);
      return;
    }
    setBusy(true); setError(''); setNotice('');
    const { data, error: invokeError } = await client.functions.invoke('sync-provider-status', { body: { trackingIds } });
    if (invokeError) setError(invokeError.message);
    else if (data?.error) setError(String(data.error));
    else setNotice(`Status refresh finished: ${data.updated ?? 0} updated, ${data.failures?.length ?? 0} failed. Provider delivery completion remains provider-reported.`);
    await load(); setBusy(false);
  };
  const refreshVisible = () => { void syncStatus(getSyncTrackingIds(visible)); };

  return <div className="admin-orders-page"><div className="page-heading admin-orders-heading"><div><div className="eyebrow">PROVIDER OPERATIONS</div><h1>Provider order tracking</h1><p>Trace every campaign, service order, scheduled run, and provider order ID.</p></div><button className="button button-primary" disabled={busy} onClick={refreshVisible}>Refresh visible provider statuses</button></div>
    <div className="provider-demo-banner"><span>🔒</span><div><strong>Admin-only provider tracking</strong><small>External order IDs and provider charges come from server-side tracking records. Submission is not delivery completion.</small></div><b>LIVE DATA</b></div>
    {error && <div className="provider-page-error" role="alert">{error}</div>}{notice && <div className="provider-result-note" role="status">{notice}</div>}
    <section className="admin-order-directory"><div className="admin-order-filters"><label>Search<input value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} placeholder="Campaign, order, run, provider, URL, customer…" /></label><label>Submission state<select value={filter} onChange={event => { setFilter(event.target.value); setPage(1); }}><option value="all">All</option><option value="queued">Queued</option><option value="processing">Processing</option><option value="submitted">Submitted</option><option value="uncertain">Uncertain</option><option value="reconciliation_required">Reconciliation required</option><option value="failed">Failed</option></select></label><button disabled={busy} onClick={() => void load()}>Refresh table</button></div>
      {loading ? <div className="admin-order-empty">Loading provider runs…</div> : visible.length ? <div className="admin-orders-table-scroll"><table className="admin-orders-table"><thead><tr><th>CAMPAIGN / CUSTOMER</th><th>SERVICE ORDER / RUN</th><th>PROVIDER</th><th>EXTERNAL ORDER ID</th><th>QUANTITY</th><th>PROVIDER STATUS</th><th>CHARGE / REMAINS</th><th>LAST SYNC</th><th></th></tr></thead><tbody>{visible.map(row => <tr key={row.run_id ?? row.service_order_id} onClick={() => setSelected(row)}><td><strong>{row.campaign_id ?? 'Legacy order'}</strong><small>{row.customer_name} · {row.customer_email}</small></td><td><strong>{row.service_order_id}</strong><small>{row.service_name_snapshot} · {row.run_id ? `Run ${row.run_number}` : 'No run record'}</small></td><td>{row.provider_name}<small>Service ID {row.provider_service_id}</small></td><td>{row.external_provider_order_id ?? 'Not submitted'}</td><td>{row.submitted_quantity ?? row.requested_quantity.toLocaleString()}</td><td>{row.provider_status ?? row.submission_state}</td><td>{row.provider_charge === null ? '—' : `${row.provider_charge} ${row.provider_currency ?? ''}`} / {row.remaining_quantity ?? '—'}</td><td>{date(row.last_status_synchronized_at)}</td><td>{row.provider_tracking_id && <button className="admin-service-view" disabled={busy} onClick={event => { event.stopPropagation(); void syncStatus([row.provider_tracking_id!]); }}>Sync</button>}</td></tr>)}</tbody></table></div> : <div className="admin-order-empty"><strong>No provider runs match these filters</strong><small>Campaign run rows appear after the additive migration is applied and campaigns are created.</small></div>}
      <div className="admin-service-pagination"><span>{matches.length} provider run records</span><div><button disabled={currentPage <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}>← Previous</button><span>{currentPage} / {pageCount}</span><button disabled={currentPage >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))}>Next →</button></div></div>
    </section>
    {selected && <div className="provider-overlay" onMouseDown={() => setSelected(null)}><section className="provider-detail-dialog" role="dialog" aria-modal="true" onMouseDown={event => event.stopPropagation()}><button className="provider-close" onClick={() => setSelected(null)} aria-label="Close">×</button><div className="eyebrow">RUN TRACE · LIVE DATABASE</div><h2>{selected.service_name_snapshot}</h2><div className="provider-config-grid"><div><span>Campaign ID</span><strong>{selected.campaign_id ?? 'Legacy order'}</strong></div><div><span>Internal service order</span><strong>{selected.service_order_id}</strong></div><div><span>Internal run ID / number</span><strong>{selected.run_id ?? '—'} · {selected.run_number ?? '—'}</strong></div><div><span>Customer</span><strong>{selected.customer_name} · {selected.customer_email}</strong></div><div><span>Provider / mapping ID</span><strong>{selected.provider_name} · {selected.provider_service_mapping_id ?? '—'}</strong></div><div><span>External provider service ID</span><strong>{selected.provider_service_id}</strong></div><div><span>External provider order ID</span><strong>{selected.external_provider_order_id ?? 'Not submitted'}</strong></div><div><span>Target URL</span><strong>{selected.target_url}</strong></div><div><span>Requested / submitted</span><strong>{selected.requested_quantity} / {selected.submitted_quantity ?? '—'}</strong></div><div><span>Provider status</span><strong>{selected.provider_status ?? selected.submission_state}</strong></div><div><span>Provider charge</span><strong>{selected.provider_charge === null ? '—' : `${selected.provider_charge} ${selected.provider_currency ?? ''}`}</strong></div><div><span>Remaining / start count</span><strong>{selected.remaining_quantity ?? '—'} / {selected.start_count ?? '—'}</strong></div><div><span>Submitted / accepted</span><strong>{date(selected.submission_attempted_at)} / {date(selected.provider_accepted_at)}</strong></div><div><span>Last status sync</span><strong>{date(selected.last_status_synchronized_at)}</strong></div><div><span>Error code / details</span><strong>{selected.sanitized_error_code ?? '—'} · {selected.sanitized_error_message ?? '—'}</strong></div></div>{selected.provider_tracking_id && <button className="provider-primary" disabled={busy} onClick={() => void syncStatus([selected.provider_tracking_id!])}>Refresh provider status</button>}</section></div>}
  </div>;
}
