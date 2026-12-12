export type AnalyticsRange = 'Today' | '7 Days' | '30 Days' | 'All Time';

export interface AnalyticsMetric {
  label: string;
  value: string;
  change: string;
  detail: string;
}

export interface AnalyticsPoint { label: string; value: number }
export interface RecentAdminOrder { id: string; customer: string; service: string; date: string; status: 'Pending' | 'Processing' | 'Completed' | 'Partial'; amount: number }
export interface RecentCustomer { initials: string; name: string; email: string; joined: string; status: 'Active' | 'Pending' }
export interface AdminActivity { id: string; title: string; detail: string; time: string; kind: 'order' | 'customer' | 'deposit' | 'support' }

export interface AdminAnalyticsOverview {
  range: AnalyticsRange;
  metrics: AnalyticsMetric[];
  revenueSeries: AnalyticsPoint[];
  orderSeries: AnalyticsPoint[];
  recentOrders: RecentAdminOrder[];
  recentCustomers: RecentCustomer[];
  activity: AdminActivity[];
  disclaimer: string;
}

export interface AdminAnalyticsService {
  getOverview(range: AnalyticsRange): AdminAnalyticsOverview;
}

const ranges: Record<AnalyticsRange, AdminAnalyticsOverview> = {
  Today: {
    range: 'Today', disclaimer: 'Illustrative demo values for this interface. Not live business analytics.',
    metrics: [
      { label: 'Total customers', value: '2,418', change: '+18 today', detail: 'Development sample' },
      { label: 'Total orders', value: '8,492', change: '42 today', detail: 'Development sample' },
      { label: 'Pending orders', value: '346', change: '11 need review', detail: 'Sample queue' },
      { label: 'Completed orders', value: '7,804', change: '31 today', detail: 'Development sample' },
      { label: 'Total revenue', value: '$12,840', change: '$384 today', detail: 'Demo USD total' },
      { label: 'Pending deposits', value: '14', change: '$1,240 awaiting review', detail: 'Sample queue' },
    ],
    revenueSeries: [{ label: '8 AM', value: 22 }, { label: '10 AM', value: 38 }, { label: '12 PM', value: 30 }, { label: '2 PM', value: 55 }, { label: '4 PM', value: 43 }, { label: '6 PM', value: 68 }, { label: '8 PM', value: 57 }],
    orderSeries: [{ label: '8 AM', value: 8 }, { label: '10 AM', value: 15 }, { label: '12 PM', value: 12 }, { label: '2 PM', value: 21 }, { label: '4 PM', value: 18 }, { label: '6 PM', value: 29 }, { label: '8 PM', value: 24 }],
    recentOrders: [
      { id: 'BO-84920', customer: 'Alex Morgan', service: 'Instagram · Followers', date: '10:42 AM', status: 'Processing', amount: 12.4 },
      { id: 'BO-84918', customer: 'Sam Kim', service: 'TikTok · Video views', date: '9:18 AM', status: 'Completed', amount: 8.75 },
      { id: 'BO-84905', customer: 'Jamie Lee', service: 'YouTube · Subscribers', date: '8:56 AM', status: 'Pending', amount: 24 },
      { id: 'BO-84899', customer: 'Taylor Reed', service: 'Instagram · Saves', date: '8:21 AM', status: 'Completed', amount: 6.2 },
    ],
    recentCustomers: [
      { initials: 'JR', name: 'Jamie Rivera', email: 'jamie.r@example.test', joined: 'Today, 10:31 AM', status: 'Active' },
      { initials: 'MK', name: 'Morgan Khan', email: 'morgan.k@example.test', joined: 'Today, 9:48 AM', status: 'Active' },
      { initials: 'AL', name: 'Avery Lane', email: 'avery.l@example.test', joined: 'Today, 8:17 AM', status: 'Pending' },
    ],
    activity: [
      { id: 'a1', title: 'Order BO-84920 placed', detail: 'Alex Morgan · Instagram Followers', time: '18 min ago', kind: 'order' },
      { id: 'a2', title: 'New customer registered', detail: 'Jamie Rivera joined Boostora', time: '29 min ago', kind: 'customer' },
      { id: 'a3', title: 'Deposit request received', detail: 'Sample request · $50.00', time: '42 min ago', kind: 'deposit' },
      { id: 'a4', title: 'Support ticket updated', detail: 'TK-2041 · Order delivery question', time: '1 hr ago', kind: 'support' },
    ],
  },
  '7 Days': {
    range: '7 Days', disclaimer: 'Illustrative demo values for this interface. Not live business analytics.',
    metrics: [
      { label: 'Total customers', value: '2,418', change: '+124 this week', detail: 'Development sample' },
      { label: 'Total orders', value: '8,492', change: '286 this week', detail: 'Development sample' },
      { label: 'Pending orders', value: '346', change: '11 need review', detail: 'Sample queue' },
      { label: 'Completed orders', value: '7,804', change: '251 this week', detail: 'Development sample' },
      { label: 'Total revenue', value: '$12,840', change: '$2,481 this week', detail: 'Demo USD total' },
      { label: 'Pending deposits', value: '14', change: '$1,240 awaiting review', detail: 'Sample queue' },
    ],
    revenueSeries: [{ label: 'Mon', value: 38 }, { label: 'Tue', value: 45 }, { label: 'Wed', value: 35 }, { label: 'Thu', value: 62 }, { label: 'Fri', value: 53 }, { label: 'Sat', value: 78 }, { label: 'Sun', value: 67 }],
    orderSeries: [{ label: 'Mon', value: 28 }, { label: 'Tue', value: 34 }, { label: 'Wed', value: 25 }, { label: 'Thu', value: 41 }, { label: 'Fri', value: 39 }, { label: 'Sat', value: 56 }, { label: 'Sun', value: 48 }],
    recentOrders: [
      { id: 'BO-84920', customer: 'Alex Morgan', service: 'Instagram · Followers', date: 'Today', status: 'Processing', amount: 12.4 },
      { id: 'BO-84918', customer: 'Sam Kim', service: 'TikTok · Video views', date: 'Today', status: 'Completed', amount: 8.75 },
      { id: 'BO-84892', customer: 'Taylor Reed', service: 'Instagram · Story views', date: 'Yesterday', status: 'Partial', amount: 5.2 },
      { id: 'BO-84876', customer: 'Morgan Khan', service: 'YouTube · Views', date: '2 days ago', status: 'Completed', amount: 18.6 },
    ],
    recentCustomers: [
      { initials: 'JR', name: 'Jamie Rivera', email: 'jamie.r@example.test', joined: 'Today', status: 'Active' },
      { initials: 'MK', name: 'Morgan Khan', email: 'morgan.k@example.test', joined: 'Yesterday', status: 'Active' },
      { initials: 'AL', name: 'Avery Lane', email: 'avery.l@example.test', joined: '2 days ago', status: 'Pending' },
    ],
    activity: [
      { id: 'a1', title: 'Order BO-84920 placed', detail: 'Alex Morgan · Instagram Followers', time: '18 min ago', kind: 'order' },
      { id: 'a2', title: 'New customer registered', detail: 'Jamie Rivera joined Boostora', time: '29 min ago', kind: 'customer' },
      { id: 'a3', title: 'Deposit request received', detail: 'Sample request · $50.00', time: '42 min ago', kind: 'deposit' },
      { id: 'a4', title: 'Support ticket updated', detail: 'TK-2041 · Order delivery question', time: '1 hr ago', kind: 'support' },
    ],
  },
  '30 Days': {
    range: '30 Days', disclaimer: 'Illustrative demo values for this interface. Not live business analytics.',
    metrics: [
      { label: 'Total customers', value: '2,418', change: '+412 this month', detail: 'Development sample' },
      { label: 'Total orders', value: '8,492', change: '1,104 this month', detail: 'Development sample' },
      { label: 'Pending orders', value: '346', change: '11 need review', detail: 'Sample queue' },
      { label: 'Completed orders', value: '7,804', change: '1,002 this month', detail: 'Development sample' },
      { label: 'Total revenue', value: '$12,840', change: '$8,920 this month', detail: 'Demo USD total' },
      { label: 'Pending deposits', value: '14', change: '$1,240 awaiting review', detail: 'Sample queue' },
    ],
    revenueSeries: [{ label: '1–4', value: 29 }, { label: '5–8', value: 40 }, { label: '9–12', value: 36 }, { label: '13–16', value: 56 }, { label: '17–20', value: 50 }, { label: '21–24', value: 71 }, { label: '25–30', value: 84 }],
    orderSeries: [{ label: '1–4', value: 24 }, { label: '5–8', value: 31 }, { label: '9–12', value: 28 }, { label: '13–16', value: 43 }, { label: '17–20', value: 38 }, { label: '21–24', value: 59 }, { label: '25–30', value: 67 }],
    recentOrders: [
      { id: 'BO-84920', customer: 'Alex Morgan', service: 'Instagram · Followers', date: 'Today', status: 'Processing', amount: 12.4 },
      { id: 'BO-84892', customer: 'Taylor Reed', service: 'Instagram · Story views', date: 'Yesterday', status: 'Partial', amount: 5.2 },
      { id: 'BO-84876', customer: 'Morgan Khan', service: 'YouTube · Views', date: '2 days ago', status: 'Completed', amount: 18.6 },
      { id: 'BO-84795', customer: 'Sam Kim', service: 'TikTok · Likes', date: '4 days ago', status: 'Completed', amount: 9.3 },
    ],
    recentCustomers: [
      { initials: 'JR', name: 'Jamie Rivera', email: 'jamie.r@example.test', joined: 'Today', status: 'Active' },
      { initials: 'MK', name: 'Morgan Khan', email: 'morgan.k@example.test', joined: 'Yesterday', status: 'Active' },
      { initials: 'AL', name: 'Avery Lane', email: 'avery.l@example.test', joined: '2 days ago', status: 'Pending' },
    ],
    activity: [
      { id: 'a1', title: 'Order BO-84920 placed', detail: 'Alex Morgan · Instagram Followers', time: '18 min ago', kind: 'order' },
      { id: 'a2', title: 'New customer registered', detail: 'Jamie Rivera joined Boostora', time: '29 min ago', kind: 'customer' },
      { id: 'a3', title: 'Deposit request received', detail: 'Sample request · $50.00', time: '42 min ago', kind: 'deposit' },
      { id: 'a4', title: 'Support ticket updated', detail: 'TK-2041 · Order delivery question', time: '1 hr ago', kind: 'support' },
    ],
  },
  'All Time': {
    range: 'All Time', disclaimer: 'Illustrative demo values for this interface. Not live business analytics.',
    metrics: [
      { label: 'Total customers', value: '2,418', change: 'All registrations', detail: 'Development sample' },
      { label: 'Total orders', value: '8,492', change: 'All order records', detail: 'Development sample' },
      { label: 'Pending orders', value: '346', change: '11 need review', detail: 'Sample queue' },
      { label: 'Completed orders', value: '7,804', change: 'All completed records', detail: 'Development sample' },
      { label: 'Total revenue', value: '$12,840', change: 'All-time demo total', detail: 'Demo USD total' },
      { label: 'Pending deposits', value: '14', change: '$1,240 awaiting review', detail: 'Sample queue' },
    ],
    revenueSeries: [{ label: 'Jul', value: 18 }, { label: 'Aug', value: 27 }, { label: 'Sep', value: 44 }, { label: 'Oct', value: 38 }, { label: 'Nov', value: 62 }, { label: 'Dec', value: 75 }],
    orderSeries: [{ label: 'Jul', value: 15 }, { label: 'Aug', value: 25 }, { label: 'Sep', value: 32 }, { label: 'Oct', value: 29 }, { label: 'Nov', value: 48 }, { label: 'Dec', value: 68 }],
    recentOrders: [
      { id: 'BO-84920', customer: 'Alex Morgan', service: 'Instagram · Followers', date: 'Today', status: 'Processing', amount: 12.4 },
      { id: 'BO-84892', customer: 'Taylor Reed', service: 'Instagram · Story views', date: 'Yesterday', status: 'Partial', amount: 5.2 },
      { id: 'BO-84876', customer: 'Morgan Khan', service: 'YouTube · Views', date: '2 days ago', status: 'Completed', amount: 18.6 },
      { id: 'BO-84795', customer: 'Sam Kim', service: 'TikTok · Likes', date: '4 days ago', status: 'Completed', amount: 9.3 },
    ],
    recentCustomers: [
      { initials: 'JR', name: 'Jamie Rivera', email: 'jamie.r@example.test', joined: 'Today', status: 'Active' },
      { initials: 'MK', name: 'Morgan Khan', email: 'morgan.k@example.test', joined: 'Yesterday', status: 'Active' },
      { initials: 'AL', name: 'Avery Lane', email: 'avery.l@example.test', joined: '2 days ago', status: 'Pending' },
    ],
    activity: [
      { id: 'a1', title: 'Order BO-84920 placed', detail: 'Alex Morgan · Instagram Followers', time: '18 min ago', kind: 'order' },
      { id: 'a2', title: 'New customer registered', detail: 'Jamie Rivera joined Boostora', time: '29 min ago', kind: 'customer' },
      { id: 'a3', title: 'Deposit request received', detail: 'Sample request · $50.00', time: '42 min ago', kind: 'deposit' },
      { id: 'a4', title: 'Support ticket updated', detail: 'TK-2041 · Order delivery question', time: '1 hr ago', kind: 'support' },
    ],
  },
};

/** Sample analytics only. A production implementation must use authorized server-side queries. */
export class DevelopmentAdminAnalyticsAdapter implements AdminAnalyticsService {
  getOverview(range: AnalyticsRange): AdminAnalyticsOverview {
    return structuredClone(ranges[range]);
  }
}

export const adminAnalyticsService: AdminAnalyticsService = new DevelopmentAdminAnalyticsAdapter();
