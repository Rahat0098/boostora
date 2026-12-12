export type SupportStatus = 'Open' | 'In Progress' | 'Waiting' | 'Closed';
export type SupportPriority = 'Low' | 'Normal' | 'High' | 'Urgent';
export type SupportCategory = 'Order issue' | 'Deposit & billing' | 'Account' | 'API' | 'Other';
export type SupportSender = 'Customer' | 'Admin';

export interface SupportMessage {
  id: string;
  sender: SupportSender;
  body: string;
  createdAt: string;
  unread: boolean;
  simulated?: boolean;
}

export interface SupportTicket {
  id: string;
  customerId: string;
  subject: string;
  category: SupportCategory;
  priority: SupportPriority;
  relatedOrderId: string | null;
  status: SupportStatus;
  createdAt: string;
  updatedAt: string;
  unreadCount: number;
  messages: SupportMessage[];
}

export interface SupportTicketInput {
  customerId: string;
  subject: string;
  category: SupportCategory;
  priority: SupportPriority;
  relatedOrderId?: string;
  message: string;
}

export interface SupportFilters { query?: string; status?: SupportStatus | 'All' }

/** Customer-scoped interface. A production adapter must enforce ownership with server-side RLS. */
export interface SupportService {
  listCustomerTickets(customerId: string, filters?: SupportFilters): SupportTicket[];
  getCustomerTicket(customerId: string, ticketId: string): SupportTicket | undefined;
  createTicket(input: SupportTicketInput): SupportTicket;
  replyToTicket(customerId: string, ticketId: string, message: string): SupportTicket;
  markRead(customerId: string, ticketId: string): void;
}

const DEMO_CUSTOMER_ID = 'demo-customer-001';
let nextTicketSequence = 2042;
const seedTickets: SupportTicket[] = [
  { id: 'TK-2041', customerId: DEMO_CUSTOMER_ID, subject: 'Order delivery question', category: 'Order issue', priority: 'Normal', relatedOrderId: 'BO-84920', status: 'In Progress', createdAt: 'Today, 8:42 AM', updatedAt: 'Today, 10:30 AM', unreadCount: 1, messages: [
    { id: 'm-2041-1', sender: 'Customer', body: 'My Instagram order has started, but I wanted to confirm the gradual delivery schedule.', createdAt: 'Today, 8:42 AM', unread: false },
    { id: 'm-2041-2', sender: 'Admin', body: 'Thanks for reaching out. The order is progressing within its sample schedule. We will keep an eye on the delivery updates.', createdAt: 'Today, 10:30 AM', unread: true, simulated: true },
  ] },
  { id: 'TK-2038', customerId: DEMO_CUSTOMER_ID, subject: 'Deposit confirmation', category: 'Deposit & billing', priority: 'High', relatedOrderId: null, status: 'Waiting', createdAt: 'Dec 09, 2026', updatedAt: 'Dec 09, 2026', unreadCount: 0, messages: [
    { id: 'm-2038-1', sender: 'Customer', body: 'I submitted a deposit reference yesterday. Could you check the review status?', createdAt: 'Dec 09, 2026', unread: false },
    { id: 'm-2038-2', sender: 'Admin', body: 'We can see your sample request in the review queue. Funds remain pending until approval.', createdAt: 'Dec 09, 2026', unread: false, simulated: true },
    { id: 'm-2038-3', sender: 'Customer', body: 'Understood, thank you. I will wait for the update.', createdAt: 'Dec 09, 2026', unread: false },
  ] },
  { id: 'TK-2026', customerId: DEMO_CUSTOMER_ID, subject: 'Update my account email', category: 'Account', priority: 'Low', relatedOrderId: null, status: 'Closed', createdAt: 'Dec 04, 2026', updatedAt: 'Dec 05, 2026', unreadCount: 0, messages: [
    { id: 'm-2026-1', sender: 'Customer', body: 'How do I update the email used for account notices?', createdAt: 'Dec 04, 2026', unread: false },
    { id: 'm-2026-2', sender: 'Admin', body: 'You can update it from account settings after confirming the new address.', createdAt: 'Dec 05, 2026', unread: false, simulated: true },
  ] },
  { id: 'TK-2019', customerId: DEMO_CUSTOMER_ID, subject: 'Question about API examples', category: 'API', priority: 'Normal', relatedOrderId: null, status: 'Open', createdAt: 'Dec 02, 2026', updatedAt: 'Dec 02, 2026', unreadCount: 0, messages: [
    { id: 'm-2019-1', sender: 'Customer', body: 'Are the API examples currently connected to a live endpoint?', createdAt: 'Dec 02, 2026', unread: false },
  ] },
];

function clone(ticket: SupportTicket): SupportTicket { return { ...ticket, messages: ticket.messages.map(message => ({ ...message })) }; }
function formatNow(): string { return new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }

/** Demo adapter only: process-local memory, no database, email, or push notifications. */
export class DevelopmentSupportAdapter implements SupportService {
  private tickets = seedTickets.map(clone);
  listCustomerTickets(customerId: string, filters: SupportFilters = {}): SupportTicket[] {
    const query = filters.query?.trim().toLowerCase() ?? '';
    return this.tickets.filter(ticket => ticket.customerId === customerId)
      .filter(ticket => !filters.status || filters.status === 'All' || ticket.status === filters.status)
      .filter(ticket => !query || [ticket.id, ticket.subject, ticket.category, ticket.relatedOrderId ?? '', ...ticket.messages.map(message => message.body)].some(value => value.toLowerCase().includes(query)))
      .map(clone);
  }
  getCustomerTicket(customerId: string, ticketId: string): SupportTicket | undefined {
    const ticket = this.tickets.find(item => item.id === ticketId && item.customerId === customerId);
    return ticket ? clone(ticket) : undefined;
  }
  createTicket(input: SupportTicketInput): SupportTicket {
    const subject = input.subject.trim(); const body = input.message.trim();
    if (!subject || !body) throw new Error('Subject and message are required.');
    const now = formatNow();
    const ticket: SupportTicket = { id: `TK-${nextTicketSequence++}`, customerId: input.customerId, subject, category: input.category, priority: input.priority, relatedOrderId: input.relatedOrderId?.trim() || null, status: 'Open', createdAt: now, updatedAt: now, unreadCount: 0, messages: [{ id: `m-${Date.now()}`, sender: 'Customer', body, createdAt: now, unread: false }] };
    this.tickets.unshift(ticket);
    return clone(ticket);
  }
  replyToTicket(customerId: string, ticketId: string, message: string): SupportTicket {
    const ticket = this.tickets.find(item => item.id === ticketId && item.customerId === customerId);
    if (!ticket) throw new Error('Ticket was not found for this customer.');
    if (ticket.status === 'Closed') throw new Error('This ticket is closed. Create a new ticket if you need more help.');
    const body = message.trim(); if (!body) throw new Error('Reply message is required.');
    const now = formatNow();
    ticket.messages.push({ id: `m-${Date.now()}`, sender: 'Customer', body, createdAt: now, unread: false });
    ticket.updatedAt = now; ticket.status = 'Open';
    return clone(ticket);
  }
  markRead(customerId: string, ticketId: string): void {
    const ticket = this.tickets.find(item => item.id === ticketId && item.customerId === customerId);
    if (!ticket) return;
    ticket.messages = ticket.messages.map(message => message.sender === 'Admin' ? { ...message, unread: false } : message);
    ticket.unreadCount = 0;
  }
}

export const supportService: SupportService = new DevelopmentSupportAdapter();
export const developmentCustomerId = DEMO_CUSTOMER_ID;
