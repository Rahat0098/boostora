import type { DeliverySpeed } from './order-scheduling';

export type ManagedOrderStatus = 'Pending' | 'Processing' | 'Completed' | 'Partial' | 'Canceled' | 'Failed';
export type OrderAction = 'refill' | 'cancellation';

export interface ManagedOrder {
  id: string;
  platform: string;
  service: string;
  targetUrl: string;
  quantity: number;
  price: number;
  status: ManagedOrderStatus;
  createdAt: string;
  startCount: number | null;
  delivered: number;
  speed: DeliverySpeed;
  runs: number;
  intervalMinutes: number;
  refillAvailableAt?: string;
}

export interface OrderFilters {
  query?: string;
  status?: ManagedOrderStatus | 'All';
}

export interface OrderActionEligibility {
  eligible: boolean;
  reason: string;
}

/** Read/write boundary for order management. Real implementations belong on the server. */
export interface OrderManagementService {
  listOrders(filters?: OrderFilters): ManagedOrder[];
  getOrder(id: string): ManagedOrder | undefined;
  getActionEligibility(order: ManagedOrder, action: OrderAction): OrderActionEligibility;
  previewAction(order: ManagedOrder, action: OrderAction): { orderId: string; action: OrderAction; submitted: false };
}

const developmentOrders: ManagedOrder[] = [
  { id: 'BO-84920', platform: 'Instagram', service: 'Followers', targetUrl: 'https://instagram.com/aurora.studio', quantity: 1000, price: 2.4, status: 'Processing', createdAt: 'Today, 10:42 AM', startCount: 8240, delivered: 620, speed: 'MEDIUM', runs: 3, intervalMinutes: 25 },
  { id: 'BO-84918', platform: 'TikTok', service: 'Video views', targetUrl: 'https://tiktok.com/@northstar/video/7482019', quantity: 25000, price: 4.5, status: 'Completed', createdAt: 'Today, 9:18 AM', startCount: 128500, delivered: 25000, speed: 'HIGH', runs: 5, intervalMinutes: 8, refillAvailableAt: 'Jan 10, 2027' },
  { id: 'BO-84905', platform: 'YouTube', service: 'Subscribers', targetUrl: 'https://youtube.com/@wildfern', quantity: 500, price: 9, status: 'Pending', createdAt: 'Yesterday, 4:32 PM', startCount: null, delivered: 0, speed: 'LOW', runs: 2, intervalMinutes: 60 },
  { id: 'BO-84892', platform: 'Instagram', service: 'Story views', targetUrl: 'https://instagram.com/p/C8aZ2m', quantity: 2000, price: 1.8, status: 'Partial', createdAt: 'Dec 08, 2026', startCount: 4310, delivered: 1420, speed: 'MEDIUM', runs: 4, intervalMinutes: 25, refillAvailableAt: 'Jan 08, 2027' },
  { id: 'BO-84875', platform: 'X', service: 'Likes', targetUrl: 'https://x.com/aurorastudio/status/20481230', quantity: 800, price: 1.36, status: 'Canceled', createdAt: 'Dec 07, 2026', startCount: 220, delivered: 180, speed: 'LOW', runs: 3, intervalMinutes: 60 },
  { id: 'BO-84862', platform: 'Facebook', service: 'Shares', targetUrl: 'https://facebook.com/post/807241', quantity: 300, price: 0.84, status: 'Failed', createdAt: 'Dec 06, 2026', startCount: 90, delivered: 0, speed: 'HIGH', runs: 1, intervalMinutes: 8 },
  { id: 'BO-84841', platform: 'TikTok', service: 'Saves', targetUrl: 'https://tiktok.com/@northstar/video/7430912', quantity: 1500, price: 3.45, status: 'Processing', createdAt: 'Dec 05, 2026', startCount: 24100, delivered: 900, speed: 'MEDIUM', runs: 4, intervalMinutes: 25 },
  { id: 'BO-84822', platform: 'YouTube', service: 'Views', targetUrl: 'https://youtu.be/Zk2dA8P3', quantity: 10000, price: 7.2, status: 'Completed', createdAt: 'Dec 03, 2026', startCount: 56300, delivered: 10000, speed: 'HIGH', runs: 4, intervalMinutes: 8, refillAvailableAt: 'Jan 03, 2027' },
  { id: 'BO-84798', platform: 'Instagram', service: 'Comments', targetUrl: 'https://instagram.com/p/B7qVx1', quantity: 120, price: 1.01, status: 'Partial', createdAt: 'Dec 01, 2026', startCount: 1040, delivered: 86, speed: 'LOW', runs: 3, intervalMinutes: 60, refillAvailableAt: 'Jan 01, 2027' },
  { id: 'BO-84772', platform: 'Facebook', service: 'Likes', targetUrl: 'https://facebook.com/post/800121', quantity: 1000, price: 1.5, status: 'Canceled', createdAt: 'Nov 29, 2026', startCount: 5010, delivered: 360, speed: 'MEDIUM', runs: 3, intervalMinutes: 25 },
  { id: 'BO-84753', platform: 'X', service: 'Reposts', targetUrl: 'https://x.com/aurorastudio/status/20471122', quantity: 250, price: 0.73, status: 'Failed', createdAt: 'Nov 28, 2026', startCount: 601, delivered: 0, speed: 'HIGH', runs: 1, intervalMinutes: 8 },
];

export class DevelopmentOrderManagementService implements OrderManagementService {
  listOrders(filters: OrderFilters = {}): ManagedOrder[] {
    const query = filters.query?.trim().toLowerCase() ?? '';
    return developmentOrders.filter(order => {
      const matchesStatus = !filters.status || filters.status === 'All' || order.status === filters.status;
      const matchesQuery = !query || [order.id, order.service, order.platform, order.targetUrl].some(value => value.toLowerCase().includes(query));
      return matchesStatus && matchesQuery;
    });
  }

  getOrder(id: string): ManagedOrder | undefined { return developmentOrders.find(order => order.id === id); }

  getActionEligibility(order: ManagedOrder, action: OrderAction): OrderActionEligibility {
    if (action === 'refill') {
      if (order.status === 'Completed' || order.status === 'Partial') return { eligible: true, reason: order.refillAvailableAt ? `Available until ${order.refillAvailableAt}` : 'This order is within the sample refill window.' };
      return { eligible: false, reason: 'Refills are available for completed or partial orders only.' };
    }
    if (order.status === 'Pending' || order.status === 'Processing') return { eligible: true, reason: 'This order can be marked for cancellation while it is still active.' };
    return { eligible: false, reason: 'Only pending or processing orders can be canceled.' };
  }

  previewAction(order: ManagedOrder, action: OrderAction) {
    return { orderId: order.id, action, submitted: false as const };
  }
}

export const orderManagementService: OrderManagementService = new DevelopmentOrderManagementService();
