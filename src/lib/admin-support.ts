export type AdminSupportStatus = 'Open' | 'In Progress' | 'Waiting' | 'Closed';
export type AdminSupportPriority = 'Low' | 'Normal' | 'High' | 'Urgent';
export type AdminSupportCategory = 'Order issue' | 'Deposit & billing' | 'Account' | 'API' | 'Other';

export interface AdminSupportMessage {
  id: string;
  sender: 'Customer' | 'Admin';
  senderName: string;
  body: string;
  createdAt: string;
  unreadByAdmin: boolean;
  demo: true;
}

export interface AdminSupportAction {
  id: string;
  action: string;
  actor: string;
  createdAt: string;
  details: string;
}

export interface AdminSupportTicket {
  id: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  subject: string;
  category: AdminSupportCategory;
  priority: AdminSupportPriority;
  relatedOrderId: string | null;
  status: AdminSupportStatus;
  createdAt: string;
  lastReplyAt: string;
  unreadCount: number;
  messages: AdminSupportMessage[];
  actionHistory: AdminSupportAction[];
}

export interface AdminSupportFilters {
  query?: string;
  status?: AdminSupportStatus | 'All';
  priority?: AdminSupportPriority | 'All';
  page?: number;
  pageSize?: number;
}

export interface AdminSupportPage { items: AdminSupportTicket[]; total: number; page: number; pageSize: number; pageCount: number }

export interface AdminSupportService {
  listTickets(filters?: AdminSupportFilters): AdminSupportPage;
  getTicket(id: string): AdminSupportTicket | undefined;
  markRead(id: string): void;
  replyToTicket(id: string, body: string, adminName: string): AdminSupportTicket;
  updateStatus(id: string, status: AdminSupportStatus, adminName: string): AdminSupportTicket;
  updatePriority(id: string, priority: AdminSupportPriority, adminName: string): AdminSupportTicket;
}

function ticket(id: string, customerId: string, customerName: string, customerEmail: string, subject: string, category: AdminSupportCategory, priority: AdminSupportPriority, relatedOrderId: string | null, status: AdminSupportStatus, createdAt: string, messages: AdminSupportMessage[]): AdminSupportTicket {
  const lastReplyAt = messages[messages.length - 1]?.createdAt ?? createdAt;
  return { id, customerId, customerName, customerEmail, subject, category, priority, relatedOrderId, status, createdAt, lastReplyAt, unreadCount: messages.filter(message => message.sender === 'Customer' && message.unreadByAdmin).length, messages, actionHistory: [{ id: `${id}-created`, action: 'Ticket created', actor: 'Customer · Demo', createdAt, details: 'Sample ticket submitted.' }] };
}

const seed: AdminSupportTicket[] = [
  ticket('TK-2041', 'CUS-10482', 'Alex Morgan', 'alex.morgan@example.test', 'Order delivery question', 'Order issue', 'Normal', 'BO-84920', 'In Progress', 'Today, 8:42 AM', [
    { id: '2041-1', sender: 'Customer', senderName: 'Alex Morgan', body: 'My Instagram order has started, but I wanted to confirm the gradual delivery schedule.', createdAt: 'Today, 8:42 AM', unreadByAdmin: false, demo: true },
    { id: '2041-2', sender: 'Admin', senderName: 'Boostora Support', body: 'Thanks for reaching out. The order is progressing within its sample schedule. We will keep an eye on the delivery updates.', createdAt: 'Today, 10:30 AM', unreadByAdmin: false, demo: true },
    { id: '2041-3', sender: 'Customer', senderName: 'Alex Morgan', body: 'Thanks. Could you also confirm whether I need to do anything while the next run is queued?', createdAt: 'Today, 11:05 AM', unreadByAdmin: true, demo: true },
  ]),
  ticket('TK-2038', 'CUS-10481', 'Sam Kim', 'sam.kim@example.test', 'Deposit confirmation', 'Deposit & billing', 'High', null, 'Waiting', 'Dec 09, 2026', [
    { id: '2038-1', sender: 'Customer', senderName: 'Sam Kim', body: 'I submitted a deposit reference yesterday. Could you check the review status?', createdAt: 'Dec 09, 2026', unreadByAdmin: false, demo: true },
    { id: '2038-2', sender: 'Admin', senderName: 'Boostora Support', body: 'We can see your sample request in the review queue. Funds remain pending until approval.', createdAt: 'Dec 09, 2026', unreadByAdmin: false, demo: true },
  ]),
  ticket('TK-2034', 'CUS-10479', 'Morgan Khan', 'morgan.khan@example.test', 'Instagram service selection', 'Order issue', 'Urgent', 'BO-84905', 'Open', 'Dec 08, 2026', [
    { id: '2034-1', sender: 'Customer', senderName: 'Morgan Khan', body: 'I am not sure which service option is best for my campaign. Can someone explain the differences?', createdAt: 'Dec 08, 2026', unreadByAdmin: true, demo: true },
  ]),
  ticket('TK-2026', 'CUS-10478', 'Jamie Lee', 'jamie.lee@example.test', 'Update my account email', 'Account', 'Low', null, 'Closed', 'Dec 04, 2026', [
    { id: '2026-1', sender: 'Customer', senderName: 'Jamie Lee', body: 'How do I update the email used for account notices?', createdAt: 'Dec 04, 2026', unreadByAdmin: false, demo: true },
    { id: '2026-2', sender: 'Admin', senderName: 'Boostora Support', body: 'You can update it from account settings after confirming the new address.', createdAt: 'Dec 05, 2026', unreadByAdmin: false, demo: true },
  ]),
  ticket('TK-2019', 'CUS-10477', 'Avery Lane', 'avery.lane@example.test', 'Question about API examples', 'API', 'Normal', null, 'Open', 'Dec 02, 2026', [
    { id: '2019-1', sender: 'Customer', senderName: 'Avery Lane', body: 'Are the API examples currently connected to a live endpoint?', createdAt: 'Dec 02, 2026', unreadByAdmin: false, demo: true },
  ]),
  ticket('TK-2014', 'CUS-10476', 'Jordan Rivera', 'jordan.rivera@example.test', 'Partial order delivery', 'Order issue', 'High', 'BO-84892', 'In Progress', 'Dec 01, 2026', [
    { id: '2014-1', sender: 'Customer', senderName: 'Jordan Rivera', body: 'The order is marked partial. Please let me know what options are available.', createdAt: 'Dec 01, 2026', unreadByAdmin: false, demo: true },
    { id: '2014-2', sender: 'Admin', senderName: 'Boostora Support', body: 'We are reviewing the sample delivery data and will follow up here.', createdAt: 'Dec 02, 2026', unreadByAdmin: false, demo: true },
  ]),
  ticket('TK-2007', 'CUS-10482', 'Alex Morgan', 'alex.morgan@example.test', 'Payment reference question', 'Deposit & billing', 'Normal', null, 'Waiting', 'Nov 28, 2026', [
    { id: '2007-1', sender: 'Customer', senderName: 'Alex Morgan', body: 'Where can I find the payment reference for my sample deposit?', createdAt: 'Nov 28, 2026', unreadByAdmin: false, demo: true },
    { id: '2007-2', sender: 'Admin', senderName: 'Boostora Support', body: 'It appears in the deposit details after you submit the development form.', createdAt: 'Nov 28, 2026', unreadByAdmin: false, demo: true },
  ]),
  ticket('TK-1998', 'CUS-10481', 'Sam Kim', 'sam.kim@example.test', 'Service availability', 'Other', 'Low', null, 'Closed', 'Nov 25, 2026', [
    { id: '1998-1', sender: 'Customer', senderName: 'Sam Kim', body: 'Will the service catalog include more platforms?', createdAt: 'Nov 25, 2026', unreadByAdmin: false, demo: true },
    { id: '1998-2', sender: 'Admin', senderName: 'Boostora Support', body: 'Additional catalog entries may be added in a future release.', createdAt: 'Nov 25, 2026', unreadByAdmin: false, demo: true },
  ]),
];

function clone(value: AdminSupportTicket): AdminSupportTicket { return { ...value, messages: value.messages.map(message => ({ ...message })), actionHistory: value.actionHistory.map(action => ({ ...action })) }; }
function nowLabel(): string { return new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }

/** Development-only admin adapter. Replies/status/priority and read markers stay in process memory. */
export class DevelopmentAdminSupportAdapter implements AdminSupportService {
  private records = seed.map(clone);
  listTickets(filters: AdminSupportFilters = {}): AdminSupportPage {
    const query = filters.query?.trim().toLowerCase() ?? ''; const status = filters.status ?? 'All'; const priority = filters.priority ?? 'All'; const pageSize = Math.max(1, filters.pageSize ?? 6);
    const matches = this.records.filter(item => (status === 'All' || item.status === status) && (priority === 'All' || item.priority === priority) && (!query || [item.id, item.customerName, item.customerEmail, item.subject].some(value => value.toLowerCase().includes(query))));
    const pageCount = Math.max(1, Math.ceil(matches.length / pageSize)); const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);
    return { items: matches.slice((page - 1) * pageSize, page * pageSize).map(clone), total: matches.length, page, pageSize, pageCount };
  }
  getTicket(id: string): AdminSupportTicket | undefined { const item = this.records.find(ticketItem => ticketItem.id === id); return item ? clone(item) : undefined; }
  markRead(id: string): void { const item = this.find(id); item.messages = item.messages.map(message => message.sender === 'Customer' ? { ...message, unreadByAdmin: false } : message); item.unreadCount = 0; }
  replyToTicket(id: string, body: string, adminName: string): AdminSupportTicket {
    const item = this.find(id); const messageBody = body.trim(); if (!messageBody) throw new Error('Enter a reply before sending.');
    const createdAt = nowLabel(); item.messages.push({ id: `${id}-reply-${Date.now()}`, sender: 'Admin', senderName: adminName, body: messageBody, createdAt, unreadByAdmin: false, demo: true }); item.lastReplyAt = createdAt;
    item.actionHistory.unshift({ id: `${id}-action-${Date.now()}`, action: 'Admin reply added', actor: `${adminName} · Demo Admin`, createdAt, details: 'Reply added to the in-memory sample conversation. No email or notification was sent.' });
    if (item.status === 'Open' || item.status === 'Waiting') this.changeStatus(item, 'In Progress', `${adminName} · Demo Admin`, createdAt);
    return clone(item);
  }
  updateStatus(id: string, status: AdminSupportStatus, adminName: string): AdminSupportTicket {
    const item = this.find(id); if (item.status !== status) this.changeStatus(item, status, `${adminName} · Demo Admin`, nowLabel()); return clone(item);
  }
  updatePriority(id: string, priority: AdminSupportPriority, adminName: string): AdminSupportTicket {
    const item = this.find(id); if (item.priority !== priority) { const previous = item.priority; item.priority = priority; const createdAt = nowLabel(); item.actionHistory.unshift({ id: `${id}-action-${Date.now()}`, action: 'Priority updated', actor: `${adminName} · Demo Admin`, createdAt, details: `${previous} → ${priority} · demo only` }); }
    return clone(item);
  }
  private changeStatus(item: AdminSupportTicket, status: AdminSupportStatus, actor: string, createdAt: string): void {
    const previous = item.status; item.status = status; item.actionHistory.unshift({ id: `${item.id}-action-${Date.now()}`, action: 'Status updated', actor, createdAt, details: `${previous} → ${status} · demo only` });
  }
  private find(id: string): AdminSupportTicket { const item = this.records.find(ticketItem => ticketItem.id === id); if (!item) throw new Error('Sample support ticket was not found.'); return item; }
}

export const adminSupportService: AdminSupportService = new DevelopmentAdminSupportAdapter();
