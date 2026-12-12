export type CustomerAccountStatus = 'Active' | 'Suspended';
export type CustomerStatusFilter = 'All' | CustomerAccountStatus;

export interface AdminCustomer {
  id: string;
  name: string;
  email: string;
  registrationDate: string;
  walletBalance: number;
  totalOrders: number;
  completedOrders: number;
  pendingOrders: number;
  accountStatus: CustomerAccountStatus;
  lastActive: string;
  country: string;
}

export interface AdminCustomerFilters {
  query?: string;
  status?: CustomerStatusFilter;
  page?: number;
  pageSize?: number;
}

export interface AdminCustomerPage {
  items: AdminCustomer[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

/** No role or privilege mutation methods are exposed by this interface. */
export interface AdminCustomerService {
  listCustomers(filters?: AdminCustomerFilters): AdminCustomerPage;
  getCustomer(id: string): AdminCustomer | undefined;
  setAccountStatus(id: string, status: CustomerAccountStatus): AdminCustomer;
}

const sampleCustomers: AdminCustomer[] = [
  { id: 'CUS-10482', name: 'Alex Morgan', email: 'alex.morgan@example.test', registrationDate: 'Dec 01, 2026', walletBalance: 248.6, totalOrders: 184, completedOrders: 165, pendingOrders: 3, accountStatus: 'Active', lastActive: 'Today, 10:42 AM', country: 'United States' },
  { id: 'CUS-10481', name: 'Sam Kim', email: 'sam.kim@example.test', registrationDate: 'Nov 28, 2026', walletBalance: 124.25, totalOrders: 96, completedOrders: 89, pendingOrders: 1, accountStatus: 'Active', lastActive: 'Today, 9:18 AM', country: 'South Korea' },
  { id: 'CUS-10480', name: 'Taylor Reed', email: 'taylor.reed@example.test', registrationDate: 'Nov 27, 2026', walletBalance: 0, totalOrders: 42, completedOrders: 37, pendingOrders: 0, accountStatus: 'Suspended', lastActive: 'Dec 08, 2026', country: 'United Kingdom' },
  { id: 'CUS-10479', name: 'Morgan Khan', email: 'morgan.khan@example.test', registrationDate: 'Nov 25, 2026', walletBalance: 862.4, totalOrders: 312, completedOrders: 297, pendingOrders: 4, accountStatus: 'Active', lastActive: 'Today, 8:54 AM', country: 'Bangladesh' },
  { id: 'CUS-10478', name: 'Jamie Lee', email: 'jamie.lee@example.test', registrationDate: 'Nov 22, 2026', walletBalance: 73.8, totalOrders: 28, completedOrders: 24, pendingOrders: 1, accountStatus: 'Active', lastActive: 'Yesterday', country: 'Canada' },
  { id: 'CUS-10477', name: 'Avery Lane', email: 'avery.lane@example.test', registrationDate: 'Nov 19, 2026', walletBalance: 16, totalOrders: 11, completedOrders: 8, pendingOrders: 1, accountStatus: 'Active', lastActive: 'Dec 09, 2026', country: 'Australia' },
  { id: 'CUS-10476', name: 'Jordan Rivera', email: 'jordan.rivera@example.test', registrationDate: 'Nov 16, 2026', walletBalance: 342.1, totalOrders: 147, completedOrders: 139, pendingOrders: 0, accountStatus: 'Active', lastActive: 'Today, 7:35 AM', country: 'Spain' },
  { id: 'CUS-10475', name: 'Casey Brooks', email: 'casey.brooks@example.test', registrationDate: 'Nov 12, 2026', walletBalance: 0, totalOrders: 7, completedOrders: 2, pendingOrders: 0, accountStatus: 'Suspended', lastActive: 'Nov 30, 2026', country: 'New Zealand' },
  { id: 'CUS-10474', name: 'Riley Chen', email: 'riley.chen@example.test', registrationDate: 'Nov 10, 2026', walletBalance: 91.5, totalOrders: 54, completedOrders: 52, pendingOrders: 1, accountStatus: 'Active', lastActive: 'Dec 09, 2026', country: 'Singapore' },
  { id: 'CUS-10473', name: 'Drew Patel', email: 'drew.patel@example.test', registrationDate: 'Nov 04, 2026', walletBalance: 29.99, totalOrders: 19, completedOrders: 15, pendingOrders: 0, accountStatus: 'Active', lastActive: 'Dec 07, 2026', country: 'India' },
  { id: 'CUS-10472', name: 'Robin Park', email: 'robin.park@example.test', registrationDate: 'Oct 30, 2026', walletBalance: 204.15, totalOrders: 81, completedOrders: 74, pendingOrders: 2, accountStatus: 'Active', lastActive: 'Dec 08, 2026', country: 'Japan' },
  { id: 'CUS-10471', name: 'Quinn Blake', email: 'quinn.blake@example.test', registrationDate: 'Oct 26, 2026', walletBalance: 0, totalOrders: 3, completedOrders: 0, pendingOrders: 0, accountStatus: 'Suspended', lastActive: 'Nov 18, 2026', country: 'Ireland' },
];

/** Development-only sample adapter. Status actions mutate memory only. */
export class DevelopmentAdminCustomerAdapter implements AdminCustomerService {
  private records = sampleCustomers.map(customer => ({ ...customer }));
  listCustomers(filters: AdminCustomerFilters = {}): AdminCustomerPage {
    const query = filters.query?.trim().toLowerCase() ?? '';
    const status = filters.status ?? 'All';
    const pageSize = Math.max(1, filters.pageSize ?? 5);
    const matches = this.records.filter(customer => (!query || customer.name.toLowerCase().includes(query) || customer.email.toLowerCase().includes(query)) && (status === 'All' || customer.accountStatus === status));
    const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
    const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);
    const start = (page - 1) * pageSize;
    return { items: matches.slice(start, start + pageSize).map(customer => ({ ...customer })), total: matches.length, page, pageSize, pageCount };
  }
  getCustomer(id: string): AdminCustomer | undefined {
    const customer = this.records.find(item => item.id === id);
    return customer ? { ...customer } : undefined;
  }
  setAccountStatus(id: string, status: CustomerAccountStatus): AdminCustomer {
    const customer = this.records.find(item => item.id === id);
    if (!customer) throw new Error('Sample customer was not found.');
    customer.accountStatus = status;
    return { ...customer };
  }
}

export const adminCustomerService: AdminCustomerService = new DevelopmentAdminCustomerAdapter();
