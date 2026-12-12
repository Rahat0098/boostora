import { useState } from 'react';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import NewOrderPage from './pages/NewOrderPage';
import OrderHistoryPage from './pages/OrderHistoryPage';
import { AddFundsPage, WalletPage } from './pages/WalletPages';
import { AutoBoostPage, MassOrderPage } from './pages/AdvancedOrderPages';
import ApiManagementPage from './pages/ApiManagementPage';
import SupportPages from './pages/SupportPages';
import AdminOverviewPage from './pages/AdminOverviewPage';
import AdminCustomersPage from './pages/AdminCustomersPage';
import AdminOrdersPage from './pages/AdminOrdersPage';
import AdminDepositsPage from './pages/AdminDepositsPage';
import AdminSupportPage from './pages/AdminSupportPage';
import AdminProvidersPage from './pages/AdminProvidersPage';
import AdminServicesPage from './pages/AdminServicesPage';
import AdminSettingsPage from './pages/AdminSettingsPage';
import { useAuth } from './lib/auth-context';
import { ForgotPasswordPage, LoginPage, RequireRole, ResetPasswordPage, SignupPage } from './pages/AuthPages';

type IconName = 'grid' | 'layers' | 'box' | 'wallet' | 'plus' | 'life' | 'users' | 'link' | 'settings' | 'chart' | 'menu' | 'chevron' | 'search' | 'bell' | 'arrow' | 'more' | 'trend' | 'clock' | 'check' | 'close';
function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, React.ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></>,
    box: <><path d="m12 3 9 5v8l-9 5-9-5V8l9-5Z"/><path d="m3.5 8.5 8.5 5 8.5-5M12 13.5V21"/></>,
    wallet: <><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M16 15h.01M6 5V4a2 2 0 0 1 2-2h10"/></>,
    plus: <path d="M12 5v14m-7-7h14"/>, life: <><circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3m.1 3h.01"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    link: <><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.6.9L16 20.5h-3l-.3-1.8a8 8 0 0 1-1.7-.9l-1.6.7L8 16.1l1.4-1.1a7 7 0 0 1 0-1.9L8 12l1.4-2.4 1.6.7a8 8 0 0 1 1.7-.9L13 7.5h3l.3 1.9a8 8 0 0 1 1.6.9l1.7-.7L21 12l-1.5 1.1a7 7 0 0 1-.1 1.9Z" transform="translate(-1 -2)"/></>,
    chart: <><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-5 5"/></>, menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>, chevron: <path d="m9 18 6-6-6-6"/>, search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>, bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>, arrow: <><path d="M7 17 17 7M7 7h10v10"/></>, more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>, trend: <><path d="m3 17 6-6 4 4 8-9"/><path d="M15 6h6v6"/></>, clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>, check: <path d="m5 12 4 4L19 6"/>, close: <path d="m18 6-12 12M6 6l12 12"/>
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

type NavItem = { label: string; path: string; icon: IconName; group?: string };
const customerNav: NavItem[] = [
  { label: 'Overview', path: '/dashboard', icon: 'grid', group: 'WORKSPACE' },
  { label: 'Services', path: '/services', icon: 'layers' }, { label: 'New order', path: '/new-order', icon: 'plus' }, { label: 'Mass order', path: '/mass-order', icon: 'box' }, { label: 'Auto Boost', path: '/auto-boost', icon: 'trend' }, { label: 'My orders', path: '/orders', icon: 'box' },
  { label: 'Wallet', path: '/wallet', icon: 'wallet', group: 'BILLING' }, { label: 'Add funds', path: '/deposits', icon: 'plus' }, { label: 'Support', path: '/support', icon: 'life' },
  { label: 'API management', path: '/api', icon: 'link', group: 'DEVELOPER' }
];
const adminNav: NavItem[] = [
  { label: 'Overview', path: '/admin', icon: 'grid', group: 'MANAGEMENT' }, { label: 'Customers', path: '/admin/customers', icon: 'users' },
  { label: 'Orders', path: '/admin/orders', icon: 'box' }, { label: 'Deposits', path: '/admin/deposits', icon: 'wallet' },
  { label: 'Support inbox', path: '/admin/support', icon: 'life' }, { label: 'Providers', path: '/admin/providers', icon: 'link', group: 'CONFIGURATION' },
  { label: 'Services', path: '/admin/services', icon: 'layers' }, { label: 'Settings', path: '/admin/settings', icon: 'settings' }
];

const customerData = {
  '/dashboard': { title: 'Overview', eyebrow: 'MONDAY, DECEMBER 10', description: 'Here’s what’s happening with your campaigns today.', cards: [['Available balance', '$248.60', '+ $50.00 this month', 'wallet'], ['Active orders', '12', '3 in progress', 'layers'], ['Total orders', '184', '+ 18 this month', 'chart'], ['Account health', 'Excellent', 'Everything is running smoothly', 'check']] },
  '/services': { title: 'Service catalog', eyebrow: 'GROW YOUR REACH', description: 'Explore trusted services for every platform.', cards: [['Available services', '1,248', 'Across 8 categories', 'layers'], ['Platforms', '8', 'Instagram, TikTok and more', 'grid']] },
  '/orders': { title: 'My orders', eyebrow: 'ORDER HISTORY', description: 'Track your campaigns from start to finish.', cards: [['Total orders', '184', 'Since joining', 'box'], ['In progress', '12', 'Usually completes in 2–6 hours', 'clock'], ['Completed', '165', 'Great work, keep it going', 'check']] },
  '/wallet': { title: 'Wallet', eyebrow: 'YOUR BALANCE', description: 'Manage your balance and review account activity.', cards: [['Available balance', '$248.60', 'USD account', 'wallet'], ['Total spent', '$1,842.20', 'Across 184 orders', 'chart']] },
  '/deposits': { title: 'Add funds', eyebrow: 'WALLET FUNDING', description: 'Choose an amount to add to your Boostora balance.', cards: [['Current balance', '$248.60', 'Ready to use', 'wallet'], ['Minimum deposit', '$5.00', 'No maximum limit', 'plus']] },
  '/support': { title: 'Support center', eyebrow: 'WE’RE HERE TO HELP', description: 'Get help with orders, payments, or your account.', cards: [['Open tickets', '1', 'Last reply 2 hours ago', 'life'], ['Average response', '~ 2 hours', 'Our team is online', 'clock']] }
} as const;

const adminData: Record<string, { title: string; eyebrow: string; description: string; cards: string[][] }> = {
  '/admin': { title: 'Admin overview', eyebrow: 'BUSINESS AT A GLANCE', description: 'Monitor activity across your Boostora workspace.', cards: [['Gross revenue', '$12,840', '+ 12.8% this month', 'chart'], ['Active customers', '2,418', '+ 8.2% this month', 'users'], ['Open orders', '346', '28 need attention', 'box'], ['Pending deposits', '14', '$1,240 awaiting review', 'wallet']] },
  '/admin/customers': { title: 'Customers', eyebrow: 'CUSTOMER MANAGEMENT', description: 'Review accounts, balances, and customer activity.', cards: [['Total customers', '2,418', '+ 8.2% this month', 'users'], ['Active today', '186', 'Across all accounts', 'trend']] },
  '/admin/orders': { title: 'Order management', eyebrow: 'FULFILLMENT', description: 'Review and manage customer orders.', cards: [['All orders', '8,492', 'Since launch', 'box'], ['Processing', '346', '28 need attention', 'clock'], ['Failed today', '3', 'Review provider status', 'close']] },
  '/admin/deposits': { title: 'Deposit review', eyebrow: 'PAYMENT OPERATIONS', description: 'Review incoming funding requests and payment records.', cards: [['Pending review', '14', '$1,240 total', 'clock'], ['Approved today', '38', '$3,820 total', 'check']] },
  '/admin/support': { title: 'Support inbox', eyebrow: 'CUSTOMER CARE', description: 'Keep customer conversations moving.', cards: [['Open tickets', '26', '8 high priority', 'life'], ['Unassigned', '5', 'Needs a team member', 'users']] },
  '/admin/providers': { title: 'Provider connections', eyebrow: 'INTEGRATIONS', description: 'Manage provider connections and health.', cards: [['Configured providers', '0', 'Connect a provider when ready', 'link'], ['Provider status', 'Not connected', 'Integrations are currently disabled', 'clock']] },
  '/admin/services': { title: 'Service catalog', eyebrow: 'CATALOG MANAGEMENT', description: 'Organize and publish services for customers.', cards: [['Published services', '1,248', 'Across 8 categories', 'layers'], ['Draft services', '12', 'Ready for review', 'box']] },
  '/admin/settings': { title: 'Workspace settings', eyebrow: 'CONFIGURATION', description: 'Review workspace preferences and operational settings.', cards: [['Workspace', 'Boostora', 'Development preview', 'settings'], ['Integrations', 'Unconfigured', 'Production credentials are not connected', 'link']] }
};

function Badge({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'green' | 'amber' | 'blue' | 'red' }) { return <span className={`badge badge-${tone}`}><i />{children}</span>; }
function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) { return <section className={`card ${className}`}>{children}</section>; }
function PageHeader({ title, eyebrow, description, action }: { title: string; eyebrow: string; description: string; action?: React.ReactNode }) { return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action && <div className="heading-action">{action}</div>}</div>; }
function Button({ children, variant = 'primary', onClick }: { children: React.ReactNode; variant?: 'primary' | 'secondary' | 'quiet'; onClick?: () => void }) { return <button className={`button button-${variant}`} onClick={onClick}>{children}</button>; }
function Modal({ title, onClose }: { title: string; onClose: () => void }) { return <div className="modal-backdrop" onMouseDown={onClose}><div className="modal" onMouseDown={e => e.stopPropagation()}><button className="icon-button modal-close" onClick={onClose}><Icon name="close" /></button><div className="eyebrow">DEVELOPMENT PREVIEW</div><h2>{title}</h2><p>This workflow is part of the interface preview. External actions are not connected.</p><Button onClick={onClose}>Got it</Button></div></div>; }
function Dropdown({ label }: { label: string }) { return <select className="select" aria-label={label}><option>All statuses</option><option>In progress</option><option>Completed</option><option>Pending</option></select>; }
function DataTable({ headers, rows }: { headers: string[]; rows: (string | React.ReactNode)[][] }) { return <div className="table-wrap"><table><thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>; }
function FormField({ label, placeholder, type = 'text' }: { label: string; placeholder?: string; type?: string }) { return <label className="field-label">{label}<input className="text-input" type={type} placeholder={placeholder} /></label>; }
function StatePanel({ mode, title, text }: { mode: 'empty' | 'loading' | 'error'; title: string; text: string }) { return <div className={`state-panel state-${mode}`}><div className="state-mark">{mode === 'loading' ? <span className="spinner" /> : mode === 'error' ? '!' : '✦'}</div><strong>{title}</strong><span>{text}</span>{mode === 'error' && <Button variant="secondary">Try again</Button>}</div>; }

function AppShell({ admin = false, children }: { admin?: boolean; children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false); const [mobileOpen, setMobileOpen] = useState(false); const [search, setSearch] = useState(''); const [notice, setNotice] = useState(false);
  const [logoutError, setLogoutError] = useState(''); const { profile, session, signOut, previewMode, startPreview, exitPreview } = useAuth();
  const location = useLocation(); const navigate = useNavigate(); const nav = admin ? adminNav : customerNav;
  const displayName = profile?.display_name || session?.user.email || (admin ? 'Administrator' : 'Customer');
  const initials = displayName.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('') || 'BU';
  return <div className={`app-shell ${collapsed ? 'is-collapsed' : ''}`}>
    <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
      <NavLink to={admin ? '/admin' : '/dashboard'} className="brand"><span className="brand-mark">b</span><span>boostora<span className="brand-dot">.</span></span></NavLink>
      <div className="workspace-switch"><span className="workspace-avatar">{admin ? 'A' : 'S'}</span><span className="workspace-copy"><strong>{admin ? 'Boostora Admin' : 'Social studio'}</strong><small>{admin ? 'Administrator' : 'Customer account'}</small></span><span className="switch-caret">⌄</span></div>
      <nav className="side-nav">{nav.map((item, i) => <div key={item.path}>{item.group && <div className={`nav-group ${i ? 'group-spaced' : ''}`}>{item.group}</div>}<NavLink end={item.path === '/admin' || item.path === '/dashboard'} to={item.path} onClick={() => setMobileOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Icon name={item.icon} /><span>{item.label}</span>{item.label === 'Support' && !admin && <span className="nav-count">1</span>}</NavLink></div>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><Icon name="life" size={17} /></div><strong>Need a hand?</strong><span>Our team is here for you.</span><NavLink to={admin ? '/admin/support' : '/support'}>Visit support <Icon name="arrow" size={13} /></NavLink></div><button className="collapse-button" onClick={() => setCollapsed(!collapsed)}><span><Icon name="chevron" size={16} /></span><span className="collapse-label">Collapse sidebar</span></button></div>
    </aside>
    {mobileOpen && <button aria-label="Close navigation" className="mobile-scrim" onClick={() => setMobileOpen(false)} />}
    <main className="main-area"><header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)}><Icon name="menu" /></button><div className="breadcrumbs"><span>Workspace</span><Icon name="chevron" size={14} /><strong>{(admin ? adminNav : customerNav).find(x => x.path === location.pathname)?.label ?? (location.pathname.startsWith('/support/') ? 'Support center' : 'Overview')}</strong></div></div><div className="topbar-actions"><label className="search-box"><Icon name="search" size={17} /><input placeholder="Search anything..." value={search} onChange={e => setSearch(e.target.value)} /><kbd>⌘ K</kbd></label>{import.meta.env.DEV && previewMode && <div className="dev-preview-tools"><span className="dev-preview-indicator">DEMO PREVIEW</span><button type="button" onClick={() => { const next = previewMode === 'admin' ? 'customer' : 'admin'; startPreview(next); navigate(next === 'admin' ? '/admin' : '/dashboard', { replace: true }); }}>{previewMode === 'admin' ? 'Customer Preview' : 'Admin Preview'}</button></div>}<span className="environment-pill"><i /> Development</span><button className="icon-button notification" aria-label="Notifications" onClick={() => setNotice(!notice)}><Icon name="bell" />{notice && <span className="notice-dot" />}</button><button className="profile-chip" title={previewMode ? 'Exit preview' : 'Sign out'} onClick={() => { setLogoutError(''); if (import.meta.env.DEV && previewMode) { exitPreview(); navigate('/login', { replace: true }); return; } void signOut().catch(error => setLogoutError(error instanceof Error ? error.message : 'Unable to sign out.')); }}><span className="profile-avatar">{initials}</span><span className="profile-name">{displayName}</span><span className="switch-caret">↪</span></button></div></header>{logoutError && <div className="auth-inline-error" role="alert">{logoutError}</div>}<div className="content">{children}<footer className="app-footer"><span>© 2026 Boostora</span><span>Made for growth <b>✦</b></span></footer></div></main>
  </div>;
}

function DashboardPage({ path, admin = false }: { path: string; admin?: boolean }) {
  const record = admin ? adminData[path] : customerData[path as keyof typeof customerData]; const [modal, setModal] = useState(false);
  if (!record) return <StatePanel mode="empty" title="Nothing here yet" text="This section is ready for your workspace data." />;
  const iconNames: IconName[] = ['wallet', 'layers', 'chart', 'check'];
  const tableTitle = admin ? (path === '/admin/customers' ? 'Recently active customers' : path === '/admin/providers' ? 'Provider connections' : 'Recent activity') : path === '/services' ? 'Popular services' : path === '/support' ? 'Recent conversations' : 'Recent activity';
  let headers = ['REFERENCE', 'DETAILS', 'DATE', 'STATUS', 'AMOUNT'];
  let rows: (string | React.ReactNode)[][] = [
    ['#BO-84920', <span className="row-primary">Instagram · Followers <small>Order 84920</small></span>, 'Today, 10:42 AM', <Badge tone="blue">In progress</Badge>, '$12.40'],
    ['#BO-84918', <span className="row-primary">TikTok · Video views <small>Order 84918</small></span>, 'Today, 9:18 AM', <Badge tone="green">Completed</Badge>, '$8.75'],
    ['#BO-84905', <span className="row-primary">YouTube · Subscribers <small>Order 84905</small></span>, 'Yesterday', <Badge tone="amber">Pending</Badge>, '$24.00'],
    ['#BO-84892', <span className="row-primary">Instagram · Story views <small>Order 84892</small></span>, 'Dec 08, 2026', <Badge tone="green">Completed</Badge>, '$5.20']
  ];
  if (path === '/admin/providers') { headers = ['PROVIDER', 'STATUS', 'SERVICES', 'LAST SYNC', '']; rows = [['SMMSun', <Badge>Not configured</Badge>, '—', '—', <Icon name="more" />]]; }
  if (path === '/admin/customers') { headers = ['CUSTOMER', 'EMAIL', 'JOINED', 'STATUS', 'SPEND']; rows = [['AM', 'Alex Morgan', 'alex.morgan@example.test', 'Dec 01, 2026', <Badge tone="green">Active</Badge>, '$1,842'], ['SK', 'Sam Kim', 'sam.kim@example.test', 'Nov 28, 2026', <Badge tone="green">Active</Badge>, '$980']].map(r => [r[1] as string, r[2] as string, r[3] as string, r[4] as React.ReactNode, r[5] as string]); }
  if (path === '/admin/deposits') { headers = ['CUSTOMER', 'METHOD', 'REQUESTED', 'STATUS', 'AMOUNT']; rows = [['Alex Morgan', 'Manual review', 'Today, 10:15 AM', <Badge tone="amber">Pending</Badge>, '$50.00'], ['Sam Kim', 'Manual review', 'Today, 9:42 AM', <Badge tone="amber">Pending</Badge>, '$100.00']]; }
  if (path === '/admin/support' || path === '/support') { headers = ['TICKET', 'SUBJECT', 'UPDATED', 'STATUS', 'PRIORITY']; rows = [['#TK-2041', 'Order delivery question', '2 hours ago', <Badge tone="blue">Open</Badge>, <Badge tone="amber">Normal</Badge>], ['#TK-2038', 'Deposit confirmation', 'Yesterday', <Badge tone="amber">Waiting</Badge>, <Badge>Low</Badge>]]; }
  if (path === '/services' || path === '/admin/services') { headers = ['SERVICE', 'CATEGORY', 'DELIVERY', 'QUALITY', 'PRICE / 1K']; rows = [['Instagram Followers', 'Instagram · Followers', '0–2 hours', <Badge tone="green">Stable</Badge>, '$2.40'], ['TikTok Video Views', 'TikTok · Views', 'Instant–1 hour', <Badge tone="green">Stable</Badge>, '$0.18'], ['YouTube Subscribers', 'YouTube · Subscribers', '1–6 hours', <Badge tone="blue">Popular</Badge>, '$18.00']]; }
  return <>
    <PageHeader title={record.title} eyebrow={record.eyebrow} description={record.description} action={path === '/dashboard' || path === '/orders' || path === '/services' ? <Link className="button button-primary" to="/new-order">Create order <span>＋</span></Link> : <Button onClick={() => setModal(true)}>{admin ? (path.includes('providers') ? 'Add provider' : path.includes('services') ? 'Add service' : path.includes('support') ? 'New ticket' : 'Export report') : path === '/deposits' ? 'Add funds' : 'New ticket'} <span>＋</span></Button>} />
    <div className={`metric-grid ${record.cards.length === 2 ? 'two-metrics' : ''}`}>{record.cards.map((item, i) => <Card className="metric-card" key={item[0]}><div className="metric-top"><span>{item[0]}</span><span className={`metric-icon metric-icon-${i % 4}`}><Icon name={iconNames[i % iconNames.length]} size={17} /></span></div><strong className="metric-value">{item[1]}</strong><div className="metric-note">{i === 0 && admin ? <span className="positive"><Icon name="trend" size={13} /> </span> : null}{item[2]}</div></Card>)}</div>
    {path === '/deposits' && <Card className="deposit-form"><div><div className="section-title">Choose an amount</div><p>Funds are added to your wallet after payment confirmation.</p></div><div className="amount-options">{['$10', '$25', '$50', '$100'].map((a, i) => <button className={`amount-option ${i === 2 ? 'selected' : ''}`} key={a} onClick={e => e.currentTarget.classList.toggle('selected')}>{a}</button>)}</div><FormField label="Custom amount" placeholder="$ 0.00" /><div className="notice-box"><Icon name="clock" size={16} /> Development preview. Payment methods will be available after production setup.</div></Card>}
    {path === '/wallet' && <Card className="wallet-highlight"><div><div className="section-title">Wallet activity</div><p>Your latest balance changes in one place.</p></div><div className="wallet-activity"><span className="activity-icon"><Icon name="layers" /></span><span><strong>Instagram Followers</strong><small>Order #BO-84920 · Today</small></span><Badge tone="red">− $12.40</Badge></div><div className="wallet-activity"><span className="activity-icon deposit"><Icon name="plus" /></span><span><strong>Wallet deposit</strong><small>Manual review · Dec 08</small></span><Badge tone="green">+ $50.00</Badge></div></Card>}
    <Card className="table-card"><div className="table-heading"><div><div className="section-title">{tableTitle}</div><p>{path === '/admin/providers' ? 'Provider adapters are disabled until configured.' : 'A quick look at the latest updates in your workspace.'}</p></div><div className="table-tools"><Dropdown label="Filter by status" /><button className="icon-button" aria-label="More options"><Icon name="more" /></button></div></div><DataTable headers={headers} rows={rows} /><div className="table-bottom"><span>Showing {rows.length} of {admin ? '2,418' : '184'} results <em>· Development sample data</em></span><div><button className="pager" disabled>Previous</button><button className="pager">Next</button></div></div></Card>
    <div className="state-examples"><StatePanel mode="empty" title="All caught up" text="There are no more updates to show." /><StatePanel mode="loading" title="Loading workspace" text="Your latest activity will appear here." /><StatePanel mode="error" title="Couldn't load this section" text="Check your connection and try again." /></div>
    {modal && <Modal title="Coming in the next step" onClose={() => setModal(false)} />}
  </>;
}

function CustomerLayout() { const location = useLocation(); return <RequireRole role="customer"><AppShell><DashboardPage key={location.pathname} path={location.pathname} /></AppShell></RequireRole>; }
function CustomerAppShell({ children }: { children: React.ReactNode }) { return <RequireRole role="customer"><AppShell>{children}</AppShell></RequireRole>; }
function AdminAppShell({ children }: { children: React.ReactNode }) { return <RequireRole role="admin"><AppShell admin>{children}</AppShell></RequireRole>; }
function App() { return <BrowserRouter><Routes>
  <Route path="/" element={<Navigate to="/dashboard" replace />} />
  <Route path="/login" element={<LoginPage />} /><Route path="/signup" element={<SignupPage />} /><Route path="/forgot-password" element={<ForgotPasswordPage />} /><Route path="/reset-password" element={<ResetPasswordPage />} />
  <Route path="/dashboard" element={<CustomerLayout />} /><Route path="/services" element={<CustomerLayout />} /><Route path="/new-order" element={<CustomerAppShell><NewOrderPage /></CustomerAppShell>} /><Route path="/mass-order" element={<CustomerAppShell><MassOrderPage /></CustomerAppShell>} /><Route path="/auto-boost" element={<CustomerAppShell><AutoBoostPage /></CustomerAppShell>} /><Route path="/orders" element={<CustomerAppShell><OrderHistoryPage /></CustomerAppShell>} /><Route path="/wallet" element={<CustomerAppShell><WalletPage /></CustomerAppShell>} /><Route path="/deposits" element={<CustomerAppShell><AddFundsPage /></CustomerAppShell>} /><Route path="/api" element={<CustomerAppShell><ApiManagementPage /></CustomerAppShell>} /><Route path="/support" element={<CustomerAppShell><SupportPages /></CustomerAppShell>} /><Route path="/support/:ticketId" element={<CustomerAppShell><SupportPages /></CustomerAppShell>} />
  <Route path="/admin" element={<AdminAppShell><AdminOverviewPage /></AdminAppShell>} /><Route path="/admin/customers" element={<AdminAppShell><AdminCustomersPage /></AdminAppShell>} /><Route path="/admin/orders" element={<AdminAppShell><AdminOrdersPage /></AdminAppShell>} /><Route path="/admin/deposits" element={<AdminAppShell><AdminDepositsPage /></AdminAppShell>} /><Route path="/admin/support" element={<AdminAppShell><AdminSupportPage /></AdminAppShell>} /><Route path="/admin/providers" element={<AdminAppShell><AdminProvidersPage /></AdminAppShell>} /><Route path="/admin/services" element={<AdminAppShell><AdminServicesPage /></AdminAppShell>} /><Route path="/admin/settings" element={<AdminAppShell><AdminSettingsPage /></AdminAppShell>} />
  <Route path="*" element={<Navigate to="/dashboard" replace />} />
</Routes></BrowserRouter>; }
export default App;
