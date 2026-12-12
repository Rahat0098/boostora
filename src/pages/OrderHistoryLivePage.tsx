import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth-context';
import { supabase } from '../lib/supabase';
import {
  buildCustomerCampaignViews,
  filterCustomerCampaignViews,
  filterOwnedRows,
  formatMoneyMinor,
  getCampaignPrimaryTarget,
  isMissingCampaignIdOrderColumnError,
  type CustomerCampaignRow,
  type CustomerCampaignView,
  type CustomerOrderRow,
  type CustomerOrderStatus,
  type CustomerOrderView,
} from '../lib/customer-orders';

const statuses: (CustomerOrderStatus | 'All')[] = ['All', 'Pending', 'Processing', 'Completed', 'Partial', 'Canceled', 'Failed'];
const statusTone: Record<CustomerOrderStatus, string> = { Pending: 'pending', Processing: 'processing', Completed: 'completed', Partial: 'partial', Canceled: 'canceled', Failed: 'failed' };

function StatusBadge({ status }: { status: CustomerOrderStatus }) { return <span className={`order-status status-${statusTone[status]}`}><i />{status}</span>; }
function shortId(id: string) { return id.length > 12 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id; }
function dateLabel(value: string) { const d = new Date(value); return Number.isNaN(d.getTime()) ? value : d.toLocaleString(); }

function OrderProgress({ order }: { order: CustomerOrderView }) {
  const delivered = order.remains === null || order.remains < 0 ? null : Math.max(0, order.quantity - order.remains);
  const pct = delivered === null ? (order.status === 'Completed' ? 100 : order.status === 'Processing' ? 10 : 0) : Math.min(100, Math.round((delivered / Math.max(1, order.quantity)) * 100));
  return <div className="order-progress"><div className="progress-label"><span>{delivered === null ? 'Provider progress unavailable' : `${pct}% delivered`}</span><strong>{(delivered ?? 0).toLocaleString()} <small>/ {order.quantity.toLocaleString()}</small></strong></div><div className="progress-track"><i style={{ width: `${pct}%` }} /></div><div className="progress-counts"><span>Start count <b>{order.startCount?.toLocaleString() ?? 'Awaiting start'}</b></span><span>Remaining <b>{order.remains?.toLocaleString() ?? '—'}</b></span></div></div>;
}

function CampaignDetail({ view, onClose, linkageUnavailable }: { view: CustomerCampaignView; onClose: () => void; linkageUnavailable: boolean }) {
  return <div className="om-backdrop" onMouseDown={onClose}><section className="om-modal" role="dialog" aria-modal="true" aria-labelledby="campaign-detail-title" onMouseDown={e => e.stopPropagation()}><button className="om-close" onClick={onClose} aria-label="Close details">×</button>
    <div className="om-modal-kicker">CAMPAIGN DETAILS · YOUR ACCOUNT</div><div className="om-modal-title"><div><h2 id="campaign-detail-title">{view.id.startsWith('order-') ? `Order ${shortId(view.orders[0]?.id ?? view.id)}` : `Campaign ${shortId(view.id)}`}</h2><span>{dateLabel(view.createdAt)}</span></div><StatusBadge status={view.orders.some(o => o.status === 'Failed') ? 'Failed' : view.orders.some(o => o.status === 'Processing') ? 'Processing' : view.orders.some(o => o.status === 'Partial') ? 'Partial' : view.orders.length > 0 && view.orders.every(o => o.status === 'Completed') ? 'Completed' : view.orders.length > 0 && view.orders.every(o => o.status === 'Canceled') ? 'Canceled' : 'Pending'} /></div>
    <div className="om-detail-grid"><div><span>Total charged</span><strong>{formatMoneyMinor(view.chargedAmountMinor, view.currency)}</strong></div><div><span>Services</span><strong>{view.orders.length}</strong></div><div><span>Currency</span><strong>{view.currency}</strong></div><div className="detail-target"><span>Primary target</span><a href={getCampaignPrimaryTarget(view)} target="_blank" rel="noreferrer">{getCampaignPrimaryTarget(view)} ↗</a></div></div>
    {linkageUnavailable && <div className="om-modal-section"><div className="om-section-title">Campaign/order association unavailable</div><small style={{ opacity: .8 }}>This environment does not expose the campaign link field for orders. Campaigns and orders are shown separately; no automatic linking is attempted.</small></div>}
    {view.reelUrl && <div className="om-modal-section"><div className="om-section-title">Reel URL</div><a href={view.reelUrl} target="_blank" rel="noreferrer">{view.reelUrl}</a></div>}
    {view.profileUrl && <div className="om-modal-section"><div className="om-section-title">Profile URL</div><a href={view.profileUrl} target="_blank" rel="noreferrer">{view.profileUrl}</a></div>}
    <div className="om-modal-section"><div className="om-section-title">Services / run progress</div>
      {view.orders.length ? <div style={{ display: 'grid', gap: 12 }}>{view.orders.map(order => <article key={order.id} style={{ border: '1px solid rgba(255,255,255,.08)', borderRadius: 12, padding: 12 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'start', marginBottom: 8 }}><div><strong>{order.service}</strong><div style={{ fontSize: 12, opacity: .75 }}>{order.quantity.toLocaleString()} units · {formatMoneyMinor(order.chargedAmountMinor, order.currency)}</div><div style={{ fontSize: 12, opacity: .75, wordBreak: 'break-word' }}>{order.targetUrl}</div></div><StatusBadge status={order.status} /></div><OrderProgress order={order} /><div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8, fontSize: 12, opacity: .8 }}><span>Order {shortId(order.id)}</span><span>Updated {dateLabel(order.updatedAt)}</span><span>Status source: order record</span></div></article>)}</div> : <small style={{ opacity: .8 }}>No service orders are linked to this campaign record in this view.</small>}
      <small style={{ display: 'block', marginTop: 10, opacity: .75 }}>Per-run scheduling details are managed server-side and are not exposed in the customer API.</small>
    </div>
    <div className="om-modal-footer">Only your own order records are shown. Provider IDs, provider costs, and internal tracking data are not exposed here.<button className="om-done" onClick={onClose}>Done</button></div>
  </section></div>;
}

export default function OrderHistoryLivePage() {
  const { session } = useAuth();
  const [campaigns, setCampaigns] = useState<CustomerCampaignRow[]>([]);
  const [orders, setOrders] = useState<CustomerOrderRow[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<CustomerOrderStatus | 'All'>('All');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<CustomerCampaignView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [linkageUnavailable, setLinkageUnavailable] = useState(false);
  const perPage = 5;

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const client = supabase;
      const userId = session?.user.id;
      if (!client || !userId) { setError('Sign in to view your orders.'); setLoading(false); return; }
      setLoading(true); setError(''); setLinkageUnavailable(false);
      // Defense-in-depth: RLS already scopes these tables to the authenticated owner/admin.
      const [campaignRes, orderResWithCampaign] = await Promise.all([
        client.from('campaigns').select('id,customer_id,reel_url,profile_url,currency,charged_amount_minor,created_at').eq('customer_id', userId).order('created_at', { ascending: false }),
        // campaign_id exists in schema (006) but base column grants (002) did not include it; try it first, then fall back safely.
        client.from('orders').select('id,customer_id,campaign_id,service_name_snapshot,target,quantity,charged_amount_minor,currency,status,provider_start_count,provider_remains,created_at,updated_at').eq('customer_id', userId).order('created_at', { ascending: false }),
      ]);
      let orderRows: CustomerOrderRow[] | null = null;
      let orderError = orderResWithCampaign.error?.message ?? '';
      let nextLinkageUnavailable = false;
      if (!orderResWithCampaign.error) {
        orderRows = (orderResWithCampaign.data ?? []) as CustomerOrderRow[];
      } else if (isMissingCampaignIdOrderColumnError(orderError)) {
        const fallback = await client.from('orders').select('id,customer_id,service_name_snapshot,target,quantity,charged_amount_minor,currency,status,provider_start_count,provider_remains,created_at,updated_at').eq('customer_id', userId).order('created_at', { ascending: false });
        orderError = fallback.error?.message ?? '';
        if (!fallback.error) {
          // Fallback only removes the unavailable campaign_id column; do not infer links.
          orderRows = ((fallback.data ?? []) as Omit<CustomerOrderRow, 'campaign_id'>[]).map(row => ({ ...row, campaign_id: null }));
          nextLinkageUnavailable = true;
        }
      }
      if (cancelled) return;
      if (campaignRes.error) setError(campaignRes.error.message);
      else if (!orderRows) setError(orderError || 'Unable to load orders.');
      else {
        const ownedCampaigns = filterOwnedRows((campaignRes.data ?? []) as CustomerCampaignRow[], userId);
        const ownedOrders = filterOwnedRows(orderRows, userId).map(o => ({ ...o, campaign_id: o.campaign_id ?? null }));
        setCampaigns(ownedCampaigns);
        setOrders(ownedOrders);
        setLinkageUnavailable(nextLinkageUnavailable);
      }
      setLoading(false);
    };
    void load();
    return () => { cancelled = true; };
  }, [session?.user.id]);

  const views = useMemo(() => buildCustomerCampaignViews(campaigns, orders, { linkageUnavailable }), [campaigns, orders, linkageUnavailable]);
  const filtered = useMemo(() => filterCustomerCampaignViews(views, query, status), [views, query, status]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * perPage, safePage * perPage);
  useEffect(() => { if (page !== safePage) setPage(safePage); }, [page, safePage]);
  const chooseStatus = (value: CustomerOrderStatus | 'All') => { setStatus(value); setPage(1); };
  const chooseQuery = (value: string) => { setQuery(value); setPage(1); };

  return <div className="order-management-page"><div className="page-heading om-page-heading"><div><div className="eyebrow">YOUR CAMPAIGNS</div><h1>My orders</h1><p>Track your own campaigns, service orders, and delivery progress.</p></div><Link className="button button-primary" to="/new-order">Create campaign <span>＋</span></Link></div>
    <div className="om-summary-row"><div className="om-overview-card"><span>{linkageUnavailable ? 'Campaigns / orders (unlinked)' : 'Campaigns / orders'}</span><strong>{views.length}</strong><small>Your account</small></div><div className="om-overview-card"><span>Processing</span><strong>{views.filter(v => v.orders.some(o => o.status === 'Processing')).length}</strong><small>Currently active</small></div><div className="om-overview-card"><span>Completed</span><strong>{views.filter(v => v.orders.length > 0 && v.orders.every(o => o.status === 'Completed')).length}</strong><small>Fully completed</small></div><div className="om-sample-banner"><span>◇</span><div><strong>Live account data</strong><small>Shows your own campaign and order records. Provider/internal tracking details are not shown.</small></div></div></div>
    {error && <div className="provider-page-error" role="alert">{error}</div>}
    {linkageUnavailable && !error && <div className="provider-page-error" role="status">Campaign/order association is unavailable in this environment (missing campaign link field access). Campaigns and orders are shown separately and are not auto-linked.</div>}
    <section className="om-table-card"><div className="om-toolbar"><div><h2>{linkageUnavailable ? 'Campaign & order history' : 'Campaign history'}</h2><p>Search by campaign/order ID, service, or target URL.</p></div><div className="om-controls"><label className="om-search"><span>⌕</span><input value={query} onChange={e => chooseQuery(e.target.value)} placeholder="Search campaigns..." /></label><select aria-label="Filter by status" value={status} onChange={e => chooseStatus(e.target.value as CustomerOrderStatus | 'All')}>{statuses.map(item => <option key={item}>{item}</option>)}</select></div></div>
      {loading ? <div className="om-empty"><strong>Loading your orders…</strong></div> : visible.length ? <><div className="om-table-scroll"><table className="om-table"><thead><tr><th>{linkageUnavailable ? 'RECORD' : 'CAMPAIGN'}</th><th>SERVICES / TARGET</th><th>PROGRESS</th><th>STATUS</th><th>CHARGED</th><th>CREATED</th><th></th></tr></thead><tbody>{visible.map(view => { const lead = view.orders[0]; const aggregateStatus = view.orders.some(o => o.status === 'Failed') ? 'Failed' : view.orders.some(o => o.status === 'Processing') ? 'Processing' : view.orders.some(o => o.status === 'Partial') ? 'Partial' : view.orders.length > 0 && view.orders.every(o => o.status === 'Completed') ? 'Completed' : view.orders.length > 0 && view.orders.every(o => o.status === 'Canceled') ? 'Canceled' : 'Pending'; return <tr key={view.id}><td><strong className="om-order-id">{shortId(view.id.startsWith('order-') ? (view.orders[0]?.id ?? view.id) : view.id)}</strong><small>{linkageUnavailable ? (view.id.startsWith('order-') ? 'Order (link unavailable)' : 'Campaign (link unavailable)') : `${view.orders.length} service order${view.orders.length === 1 ? '' : 's'}`}</small></td><td><strong>{lead?.service ?? 'Campaign record'}</strong><small title={getCampaignPrimaryTarget(view)}>{getCampaignPrimaryTarget(view)}</small></td><td>{lead ? <OrderProgress order={lead} /> : <small>{linkageUnavailable ? 'Association unavailable' : 'No service orders'}</small>}</td><td><StatusBadge status={aggregateStatus as CustomerOrderStatus} /></td><td className="om-price">{formatMoneyMinor(view.chargedAmountMinor, view.currency)}</td><td>{dateLabel(view.createdAt)}</td><td><button className="om-view-button" onClick={() => setSelected(view)}>View details <span>→</span></button></td></tr>; })}</tbody></table></div>
      <div className="om-mobile-cards">{visible.map(view => { const lead = view.orders[0]; const aggregateStatus = view.orders.some(o => o.status === 'Failed') ? 'Failed' : view.orders.some(o => o.status === 'Processing') ? 'Processing' : view.orders.some(o => o.status === 'Partial') ? 'Partial' : view.orders.length > 0 && view.orders.every(o => o.status === 'Completed') ? 'Completed' : view.orders.length > 0 && view.orders.every(o => o.status === 'Canceled') ? 'Canceled' : 'Pending'; return <article className="om-mobile-order" key={view.id}><div className="om-mobile-order-head"><div><strong>{shortId(view.id.startsWith('order-') ? (view.orders[0]?.id ?? view.id) : view.id)}</strong><small>{lead?.service ?? 'Campaign record'} · {linkageUnavailable ? (view.id.startsWith('order-') ? 'order link unavailable' : 'campaign link unavailable') : `${view.orders.length} service(s)`}</small></div><StatusBadge status={aggregateStatus as CustomerOrderStatus} /></div>{lead && <OrderProgress order={lead} />}<div className="om-mobile-order-foot"><span>{formatMoneyMinor(view.chargedAmountMinor, view.currency)} <small>· {dateLabel(view.createdAt)}</small></span><button onClick={() => setSelected(view)}>View details →</button></div></article>; })}</div>
      <div className="om-pagination"><span>Showing <b>{filtered.length === 0 ? 0 : (safePage - 1) * perPage + 1}–{Math.min(safePage * perPage, filtered.length)}</b> of <b>{filtered.length}</b> {linkageUnavailable ? 'records' : 'campaigns'}</span><div><button disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>← Previous</button><span className="page-count">{safePage} / {pageCount}</span><button disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}>Next →</button></div></div></> : <div className="om-empty"><span>⌕</span><strong>No matching orders</strong><p>{views.length === 0 ? 'You have not created any campaigns yet.' : 'Try a different search or status filter.'}</p>{views.length === 0 ? <Link className="button button-primary" to="/new-order">Create campaign</Link> : <button onClick={() => { chooseQuery(''); chooseStatus('All'); }}>Clear filters</button>}</div>}
    </section>
    <div className="om-bottom-note"><span>ⓘ</span>Progress reflects your stored order records. Provider delivery/acceptance details may update later.</div>
    {selected && <CampaignDetail view={selected} linkageUnavailable={linkageUnavailable} onClose={() => setSelected(null)} />}
  </div>;
}
