export type AdminOrderStatus = 'Pending' | 'Processing' | 'Completed' | 'Partial' | 'Canceled' | 'Failed';
export type AdminOrderStatusFilter = 'All' | AdminOrderStatus;

export interface AdminOrderActionRecord {
  id: string;
  action: string;
  fromStatus: AdminOrderStatus | null;
  toStatus: AdminOrderStatus | null;
  createdAt: string;
  note: string;
}

export interface AdminOrder {
  id: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  platform: string;
  service: string;
  targetUrl: string;
  quantity: number;
  price: number;
  status: AdminOrderStatus;
  createdAt: string;
  startCount: number | null;
  delivered: number;
  runs: number;
  intervalMinutes: number;
  scheduledRunQuantities: number[];
  actionHistory: AdminOrderActionRecord[];
}

export interface AdminOrderFilters { query?: string; status?: AdminOrderStatusFilter; page?: number; pageSize?: number }
export interface AdminOrderPage { items: AdminOrder[]; total: number; page: number; pageSize: number; pageCount: number }

export interface AdminOrderService {
  listOrders(filters?: AdminOrderFilters): AdminOrderPage;
  getOrder(id: string): AdminOrder | undefined;
  updateStatus(id: string, status: AdminOrderStatus, note?: string): AdminOrder;
}

function spread(total: number, runs: number): number[] {
  const count = Math.max(1, Math.min(runs, total));
  const base = Math.floor(total / count); const remainder = total % count;
  return Array.from({ length: count }, (_, index) => base + (index < remainder ? 1 : 0));
}

function record(id: string, customerId: string, customerName: string, customerEmail: string, platform: string, service: string, targetUrl: string, quantity: number, price: number, status: AdminOrderStatus, createdAt: string, startCount: number | null, delivered: number, runs: number, intervalMinutes: number): AdminOrder {
  return { id, customerId, customerName, customerEmail, platform, service, targetUrl, quantity, price, status, createdAt, startCount, delivered, runs, intervalMinutes, scheduledRunQuantities: spread(quantity, runs), actionHistory: [{ id: `${id}-created`, action: 'Order created', fromStatus: null, toStatus: status, createdAt, note: 'Initial sample order event.' }] };
}

const sampleOrders: AdminOrder[] = [
  record('BO-84920', 'CUS-10482', 'Alex Morgan', 'alex.morgan@example.test', 'Instagram', 'Followers', 'https://instagram.com/aurora.studio', 1000, 2.4, 'Processing', 'Today, 10:42 AM', 8240, 620, 3, 25),
  record('BO-84918', 'CUS-10481', 'Sam Kim', 'sam.kim@example.test', 'TikTok', 'Video views', 'https://tiktok.com/@northstar/video/7482019', 25000, 4.5, 'Completed', 'Today, 9:18 AM', 128500, 25000, 5, 8),
  record('BO-84905', 'CUS-10479', 'Morgan Khan', 'morgan.khan@example.test', 'YouTube', 'Subscribers', 'https://youtube.com/@wildfern', 500, 9, 'Pending', 'Yesterday, 4:32 PM', null, 0, 2, 60),
  record('BO-84892', 'CUS-10478', 'Jamie Lee', 'jamie.lee@example.test', 'Instagram', 'Story views', 'https://instagram.com/p/C8aZ2m', 2000, 1.8, 'Partial', 'Dec 08, 2026', 4310, 1420, 4, 25),
  record('BO-84875', 'CUS-10477', 'Avery Lane', 'avery.lane@example.test', 'X', 'Likes', 'https://x.com/aurorastudio/status/20481230', 800, 1.36, 'Canceled', 'Dec 07, 2026', 220, 180, 3, 60),
  record('BO-84862', 'CUS-10476', 'Jordan Rivera', 'jordan.rivera@example.test', 'Facebook', 'Shares', 'https://facebook.com/post/807241', 300, 0.84, 'Failed', 'Dec 06, 2026', 90, 0, 1, 8),
  record('BO-84841', 'CUS-10482', 'Alex Morgan', 'alex.morgan@example.test', 'TikTok', 'Saves', 'https://tiktok.com/@northstar/video/7430912', 1500, 3.45, 'Processing', 'Dec 05, 2026', 24100, 900, 4, 25),
  record('BO-84822', 'CUS-10481', 'Sam Kim', 'sam.kim@example.test', 'YouTube', 'Views', 'https://youtu.be/Zk2dA8P3', 10000, 7.2, 'Completed', 'Dec 03, 2026', 56300, 10000, 4, 8),
  record('BO-84798', 'CUS-10479', 'Morgan Khan', 'morgan.khan@example.test', 'Instagram', 'Comments', 'https://instagram.com/p/B7qVx1', 120, 1.01, 'Partial', 'Dec 01, 2026', 1040, 86, 3, 60),
  record('BO-84772', 'CUS-10478', 'Jamie Lee', 'jamie.lee@example.test', 'Facebook', 'Likes', 'https://facebook.com/post/800121', 1000, 1.5, 'Canceled', 'Nov 29, 2026', 5010, 360, 3, 25),
  record('BO-84753', 'CUS-10477', 'Avery Lane', 'avery.lane@example.test', 'X', 'Reposts', 'https://x.com/aurorastudio/status/20471122', 250, 0.73, 'Failed', 'Nov 28, 2026', 601, 0, 1, 8),
  record('BO-84721', 'CUS-10476', 'Jordan Rivera', 'jordan.rivera@example.test', 'Instagram', 'Saves', 'https://instagram.com/p/A9dPq2', 400, 1.1, 'Pending', 'Nov 26, 2026', null, 0, 2, 60),
];

function timestamp(): string { return new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
function clone(order: AdminOrder): AdminOrder { return { ...order, scheduledRunQuantities: [...order.scheduledRunQuantities], actionHistory: order.actionHistory.map(action => ({ ...action })) }; }

/** Development-only adapter; all writes are local demo status/history mutations. */
export class DevelopmentAdminOrderAdapter implements AdminOrderService {
  private records = sampleOrders.map(clone);
  listOrders(filters: AdminOrderFilters = {}): AdminOrderPage {
    const query = filters.query?.trim().toLowerCase() ?? '';
    const status = filters.status ?? 'All'; const pageSize = Math.max(1, filters.pageSize ?? 6);
    const matched = this.records.filter(order => (status === 'All' || order.status === status) && (!query || [order.id, order.customerName, order.customerEmail, order.targetUrl].some(item => item.toLowerCase().includes(query))));
    const pageCount = Math.max(1, Math.ceil(matched.length / pageSize)); const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);
    return { items: matched.slice((page - 1) * pageSize, page * pageSize).map(clone), total: matched.length, page, pageSize, pageCount };
  }
  getOrder(id: string): AdminOrder | undefined { const order = this.records.find(item => item.id === id); return order ? clone(order) : undefined; }
  updateStatus(id: string, status: AdminOrderStatus, note = 'Admin demo status update.'): AdminOrder {
    const order = this.records.find(item => item.id === id);
    if (!order) throw new Error('Sample order was not found.');
    const previousStatus = order.status; const createdAt = timestamp();
    order.status = status;
    order.actionHistory.unshift({ id: `${id}-action-${Date.now()}`, action: `Marked as ${status}`, fromStatus: previousStatus, toStatus: status, createdAt, note });
    return clone(order);
  }
}

export const adminOrderService: AdminOrderService = new DevelopmentAdminOrderAdapter();
