import { useState } from 'react';
import { adminAnalyticsService, type AdminActivity, type AnalyticsPoint, type AnalyticsRange, type RecentAdminOrder, type RecentCustomer } from '../lib/admin-analytics';

const ranges: AnalyticsRange[] = ['Today', '7 Days', '30 Days', 'All Time'];
const metricIcons = ['♙', '▤', '◷', '✓', '$', '◇'];

function DemoStatus({ value }: { value: string }) {
  const style = value.toLowerCase().replace(' ', '-');
  return <span className={`admin-demo-status demo-status-${style}`}><i />{value}</span>;
}

function ActivityIcon({ kind }: { kind: AdminActivity['kind'] }) {
  const icons: Record<AdminActivity['kind'], string> = { order: '↗', customer: '♙', deposit: '$', support: '?' };
  return <span className={`activity-icon activity-${kind}`}>{icons[kind]}</span>;
}

function AnalyticsChart({ title, description, points, color, chartId, money = false }: { title: string; description: string; points: AnalyticsPoint[]; color: 'green' | 'blue'; chartId: string; money?: boolean }) {
  const width = 620; const height = 230; const left = 32; const right = 600; const top = 14; const bottom = 178;
  const coords = points.map((point, index) => ({ x: left + (points.length === 1 ? 0 : index * ((right - left) / (points.length - 1))), y: bottom - (Math.max(0, Math.min(100, point.value)) / 100) * (bottom - top), point }));
  const line = coords.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const area = `${line} L ${right} ${bottom} L ${left} ${bottom} Z`;
  const grid = [0, 1, 2, 3];
  return <section className="admin-chart-card"><div className="admin-chart-heading"><div><h2>{title}</h2><p>{description}</p></div><span className="chart-demo-badge">DEMO SERIES</span></div><div className="chart-legend"><i className={`legend-${color}`} />{money ? 'Revenue · sample USD' : 'Orders · sample count'}</div><div className="admin-chart-scroll"><svg className={`analytics-svg chart-${color}`} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title}, development sample chart`}>
    <defs><linearGradient id={`${chartId}-gradient`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color === 'green' ? '#a3e635' : '#81aaff'} stopOpacity=".22"/><stop offset="1" stopColor={color === 'green' ? '#a3e635' : '#81aaff'} stopOpacity="0"/></linearGradient></defs>
    {grid.map(index => { const y = top + index * ((bottom - top) / 3); return <g key={index}><line x1={left} x2={right} y1={y} y2={y} className="chart-grid-line"/><text x="3" y={y + 3} className="chart-axis-label">{money ? `$${(3 - index) * 25}` : (3 - index) * 25}</text></g>; })}
    <path d={area} fill={`url(#${chartId}-gradient)`} /><path d={line} className="chart-line" />
    {coords.map(({ x, y, point }) => <g key={point.label}><circle cx={x} cy={y} r="3.5" className="chart-dot"><title>{point.label}: {money ? `$${point.value}` : point.value}</title></circle><text x={x} y="207" textAnchor="middle" className="chart-axis-label">{point.label}</text></g>)}
  </svg></div></section>;
}

function RecentOrders({ orders }: { orders: RecentAdminOrder[] }) {
  return <section className="admin-data-card"><div className="admin-card-heading"><div><h2>Recent orders</h2><p>Latest order activity · demo records</p></div><span className="admin-card-tag">SAMPLE DATA</span></div><div className="admin-table-scroll"><table className="admin-overview-table"><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>SERVICE</th><th>STATUS</th><th>AMOUNT</th></tr></thead><tbody>{orders.map(order => <tr key={order.id}><td><strong>{order.id}</strong><small>{order.date}</small></td><td>{order.customer}</td><td>{order.service}</td><td><DemoStatus value={order.status} /></td><td className="admin-amount">${order.amount.toFixed(2)}</td></tr>)}</tbody></table></div><div className="admin-mobile-rows">{orders.map(order => <article key={order.id}><div><strong>{order.id}</strong><DemoStatus value={order.status} /></div><p>{order.service} · {order.customer}</p><small>{order.date} <b>${order.amount.toFixed(2)}</b></small></article>)}</div></section>;
}

function RecentCustomers({ customers }: { customers: RecentCustomer[] }) {
  return <section className="admin-data-card"><div className="admin-card-heading"><div><h2>Recent registrations</h2><p>Latest customer signups · demo records</p></div><span className="admin-card-tag">SAMPLE DATA</span></div><div className="admin-customer-list">{customers.map(customer => <div className="admin-customer-row" key={customer.email}><span className="admin-customer-avatar">{customer.initials}</span><div className="admin-customer-copy"><strong>{customer.name}</strong><small>{customer.email}</small></div><div className="admin-customer-date"><DemoStatus value={customer.status} /><small>{customer.joined}</small></div></div>)}</div></section>;
}

function ActivityFeed({ items }: { items: AdminActivity[] }) {
  return <section className="admin-data-card admin-activity-card"><div className="admin-card-heading"><div><h2>Recent activity</h2><p>Illustrative event stream</p></div><span className="admin-card-tag">DEMO FEED</span></div><div className="admin-activity-list">{items.map(item => <article className="admin-activity-item" key={item.id}><ActivityIcon kind={item.kind} /><div><strong>{item.title}</strong><small>{item.detail}</small></div><time>{item.time}</time></article>)}</div></section>;
}

export default function AdminOverviewPage() {
  const [range, setRange] = useState<AnalyticsRange>('7 Days');
  const data = adminAnalyticsService.getOverview(range);
  return <div className="admin-overview"><div className="page-heading admin-overview-heading"><div><div className="eyebrow">ADMINISTRATION</div><h1>Dashboard overview</h1><p>Monitor Boostora operations at a glance.</p></div><div className="range-filter" aria-label="Analytics date range">{ranges.map(item => <button key={item} className={range === item ? 'selected' : ''} onClick={() => setRange(item)}>{item}</button>)}</div></div>
    <div className="analytics-demo-banner"><span>◇</span><div><strong>Development analytics · demo data only</strong><small>{data.disclaimer}</small></div><span className="analytics-demo-tag">NOT LIVE</span></div>
    <div className="admin-kpi-grid">{data.metrics.map((metric, index) => <article className="admin-kpi-card" key={metric.label}><div><span>{metric.label}</span><i className={`kpi-symbol kpi-symbol-${index}`}>{metricIcons[index]}</i></div><strong>{metric.value}</strong><small className="kpi-change">{metric.change}</small><small className="kpi-detail">{metric.detail} · {range}</small></article>)}</div>
    <div className="admin-chart-grid"><AnalyticsChart title="Revenue trend" description={`Revenue activity · ${range} · demo series`} points={data.revenueSeries} color="green" chartId="revenue" money /><AnalyticsChart title="Order activity" description={`Order volume · ${range} · demo series`} points={data.orderSeries} color="blue" chartId="orders" /></div>
    <div className="admin-overview-lower"><div className="admin-main-column"><RecentOrders orders={data.recentOrders} /><RecentCustomers customers={data.recentCustomers} /></div><ActivityFeed items={data.activity} /></div>
    <div className="admin-overview-footnote">All dashboard values, charts, registrations, orders, deposits, and activity events are development-only examples. No customer or wallet records are read or modified.</div>
  </div>;
}
