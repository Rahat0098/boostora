import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { orderManagementService, type ManagedOrder, type ManagedOrderStatus, type OrderAction } from '../lib/order-management';
import { formatDuration } from '../lib/order-scheduling';

const statuses: (ManagedOrderStatus | 'All')[] = ['All', 'Pending', 'Processing', 'Completed', 'Partial', 'Canceled', 'Failed'];
const statusTone: Record<ManagedOrderStatus, string> = { Pending: 'pending', Processing: 'processing', Completed: 'completed', Partial: 'partial', Canceled: 'canceled', Failed: 'failed' };

function StatusBadge({ status }: { status: ManagedOrderStatus }) { return <span className={`order-status status-${statusTone[status]}`}><i />{status}</span>; }
function OrderProgress({ order }: { order: ManagedOrder }) {
  const remaining = Math.max(0, order.quantity - order.delivered);
  const percentage = Math.min(100, Math.round((order.delivered / order.quantity) * 100));
  return <div className="order-progress"><div className="progress-label"><span>{percentage}% delivered</span><strong>{order.delivered.toLocaleString()} <small>/ {order.quantity.toLocaleString()}</small></strong></div><div className="progress-track"><i style={{ width: `${percentage}%` }} /></div><div className="progress-counts"><span>Start count <b>{order.startCount?.toLocaleString() ?? 'Awaiting start'}</b></span><span>Remaining <b>{remaining.toLocaleString()}</b></span></div></div>;
}
function OrderDetail({ order, onClose, onAction }: { order: ManagedOrder; onClose: () => void; onAction: (action: OrderAction) => void }) {
  const refill = orderManagementService.getActionEligibility(order, 'refill');
  const cancellation = orderManagementService.getActionEligibility(order, 'cancellation');
  return <div className="om-backdrop" onMouseDown={onClose}><section className="om-modal" role="dialog" aria-modal="true" aria-labelledby="order-detail-title" onMouseDown={e => e.stopPropagation()}><button className="om-close" onClick={onClose} aria-label="Close order details">×</button>
    <div className="om-modal-kicker">ORDER DETAILS · DEVELOPMENT SAMPLE</div><div className="om-modal-title"><div><h2 id="order-detail-title">Order {order.id}</h2><span>{order.createdAt}</span></div><StatusBadge status={order.status} /></div>
    <div className="om-detail-grid"><div><span>Service</span><strong>{order.platform} · {order.service}</strong></div><div><span>Quantity</span><strong>{order.quantity.toLocaleString()}</strong></div><div><span>Price</span><strong>${order.price.toFixed(2)}</strong></div><div className="detail-target"><span>Target URL</span><a href={order.targetUrl} target="_blank" rel="noreferrer">{order.targetUrl} ↗</a></div></div>
    <div className="om-modal-section"><div className="om-section-title">Delivery progress</div><OrderProgress order={order} /></div>
    <div className="om-modal-section"><div className="om-section-title">Schedule</div><div className="om-schedule-grid"><span>Speed <b>{order.speed}</b></span><span>Runs <b>{order.runs}</b></span><span>Interval <b>{order.intervalMinutes} min</b></span><span>Est. span <b>{formatDuration(Math.max(0, order.runs - 1) * order.intervalMinutes)}</b></span></div></div>
    <div className="om-modal-section"><div className="om-section-title">Order requests <span className="om-dev-tag">PREVIEW ONLY</span></div><div className="request-actions"><div className="request-action"><div><strong>Request a refill</strong><small>{refill.reason}</small></div><button disabled={!refill.eligible} onClick={() => onAction('refill')}>Refill</button></div><div className="request-action"><div><strong>Request cancellation</strong><small>{cancellation.reason}</small></div><button disabled={!cancellation.eligible} onClick={() => onAction('cancellation')}>Cancel order</button></div></div></div>
    <div className="om-modal-footer">Development data only. Requests do not contact a provider or change your balance.<button className="om-done" onClick={onClose}>Done</button></div>
  </section></div>;
}

function RequestPreview({ order, action, onClose }: { order: ManagedOrder; action: OrderAction; onClose: () => void }) {
  const [previewed, setPreviewed] = useState(false);
  const label = action === 'refill' ? 'refill' : 'cancellation';
  const previewRequest = () => { orderManagementService.previewAction(order, action); setPreviewed(true); };
  return <div className="om-backdrop om-request-backdrop" onMouseDown={onClose}><section className="om-request-modal" role="dialog" aria-modal="true" onMouseDown={e => e.stopPropagation()}><button className="om-close" onClick={onClose} aria-label="Close request preview">×</button><div className="om-request-icon">{previewed ? '✓' : '↗'}</div><div className="om-modal-kicker">DEVELOPMENT PREVIEW</div><h2>{previewed ? 'Preview complete' : `Preview ${label} request`}</h2><p>{previewed ? `The ${label} request was previewed for order ${order.id}. Nothing was sent and no order data changed.` : `This is eligible for a ${label} request in the sample data. Continue to view the preview only.`}</p><div className="request-preview-info"><span>Order <b>{order.id}</b></span><span>Action <b>{label}</b></span><span>Provider action <b>Disabled</b></span></div><button className="om-preview-button" onClick={previewed ? onClose : previewRequest}>{previewed ? 'Close preview' : `Preview ${label} request`}</button><button className="om-cancel-button" onClick={onClose}>{previewed ? 'Done' : 'Go back'}</button></section></div>;
}

export default function OrderHistoryPage() {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<ManagedOrderStatus | 'All'>('All');
  const [page, setPage] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState<ManagedOrder | null>(null);
  const [request, setRequest] = useState<OrderAction | null>(null);
  const perPage = 5;
  const filtered = useMemo(() => orderManagementService.listOrders({ query, status }), [query, status]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / perPage));
  const visible = filtered.slice((page - 1) * perPage, page * perPage);
  const chooseStatus = (value: ManagedOrderStatus | 'All') => { setStatus(value); setPage(1); };
  const chooseQuery = (value: string) => { setQuery(value); setPage(1); };

  return <div className="order-management-page"><div className="page-heading om-page-heading"><div><div className="eyebrow">YOUR CAMPAIGNS</div><h1>My orders</h1><p>Track delivery progress and manage your order requests.</p></div><Link className="button button-primary" to="/new-order">Create order <span>＋</span></Link></div>
    <div className="om-summary-row"><div className="om-overview-card"><span>Showing orders</span><strong>{filtered.length}</strong><small>Development sample</small></div><div className="om-overview-card"><span>In progress</span><strong>{orderManagementService.listOrders({ status: 'Processing' }).length}</strong><small>Live status examples</small></div><div className="om-overview-card"><span>Completed</span><strong>{orderManagementService.listOrders({ status: 'Completed' }).length}</strong><small>Sample history</small></div><div className="om-sample-banner"><span>◇</span><div><strong>Development order data</strong><small>These orders are illustrative and are not connected to a provider.</small></div></div></div>
    <section className="om-table-card"><div className="om-toolbar"><div><h2>Order history</h2><p>Search by order ID, service, platform, or target URL.</p></div><div className="om-controls"><label className="om-search"><span>⌕</span><input value={query} onChange={e => chooseQuery(e.target.value)} placeholder="Search orders..." /></label><select aria-label="Filter orders by status" value={status} onChange={e => chooseStatus(e.target.value as ManagedOrderStatus | 'All')}>{statuses.map(item => <option key={item}>{item}</option>)}</select></div></div>
      {visible.length ? <><div className="om-table-scroll"><table className="om-table"><thead><tr><th>ORDER</th><th>SERVICE</th><th>PROGRESS</th><th>STATUS</th><th>PRICE</th><th>CREATED</th><th></th></tr></thead><tbody>{visible.map(order => <tr key={order.id}><td><strong className="om-order-id">{order.id}</strong><small>{order.platform}</small></td><td><strong>{order.service}</strong><small>{order.quantity.toLocaleString()} units</small></td><td><OrderProgress order={order} /></td><td><StatusBadge status={order.status} /></td><td className="om-price">${order.price.toFixed(2)}</td><td>{order.createdAt}</td><td><button className="om-view-button" onClick={() => setSelectedOrder(order)}>View details <span>→</span></button></td></tr>)}</tbody></table></div>
      <div className="om-mobile-cards">{visible.map(order => <article className="om-mobile-order" key={order.id}><div className="om-mobile-order-head"><div><strong>{order.id}</strong><small>{order.platform} · {order.service}</small></div><StatusBadge status={order.status} /></div><OrderProgress order={order} /><div className="om-mobile-order-foot"><span>${order.price.toFixed(2)} <small>· {order.createdAt}</small></span><button onClick={() => setSelectedOrder(order)}>View details →</button></div></article>)}</div>
      <div className="om-pagination"><span>Showing <b>{(page - 1) * perPage + 1}–{Math.min(page * perPage, filtered.length)}</b> of <b>{filtered.length}</b> orders <em>· Sample data</em></span><div><button disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button><span className="page-count">{page} / {pageCount}</span><button disabled={page >= pageCount} onClick={() => setPage(page + 1)}>Next →</button></div></div></> : <div className="om-empty"><span>⌕</span><strong>No matching orders</strong><p>Try a different search or status filter.</p><button onClick={() => { chooseQuery(''); chooseStatus('All'); }}>Clear filters</button></div>}
    </section>
    <div className="om-bottom-note"><span>ⓘ</span>Sample order progress and eligibility are for interface development only.</div>
    {selectedOrder && <OrderDetail order={selectedOrder} onClose={() => setSelectedOrder(null)} onAction={action => setRequest(action)} />}
    {request && selectedOrder && <RequestPreview order={selectedOrder} action={request} onClose={() => setRequest(null)} />}
  </div>;
}
