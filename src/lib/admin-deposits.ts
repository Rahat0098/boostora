export type AdminDepositStatus = 'Pending' | 'Approved' | 'Rejected';
export type AdminDepositStatusFilter = 'All' | AdminDepositStatus;
export type AdminDepositMethod = 'bKash' | 'Nagad' | 'Rocket' | 'USDT';

export interface AdminDepositAction {
  id: string;
  action: 'Submitted' | 'Approved' | 'Rejected';
  reviewer: string;
  createdAt: string;
  reason: string | null;
  demo: true;
}

export interface AdminDeposit {
  id: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  method: AdminDepositMethod;
  amount: number;
  currency: 'USD';
  transactionId: string;
  paymentReference: string;
  submittedAt: string;
  status: AdminDepositStatus;
  customerNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  actionHistory: AdminDepositAction[];
}

export interface AdminDepositFilters { query?: string; status?: AdminDepositStatusFilter; page?: number; pageSize?: number }
export interface AdminDepositPage { items: AdminDeposit[]; total: number; page: number; pageSize: number; pageCount: number }

export interface AdminDepositService {
  listDeposits(filters?: AdminDepositFilters): AdminDepositPage;
  getDeposit(id: string): AdminDeposit | undefined;
  approveDemoDeposit(id: string, reviewer: string): AdminDeposit;
  rejectDemoDeposit(id: string, reviewer: string, reason: string): AdminDeposit;
}

function makeSample(id: string, customerId: string, customerName: string, customerEmail: string, method: AdminDepositMethod, amount: number, transactionId: string, paymentReference: string, submittedAt: string, status: AdminDepositStatus, extra: Partial<AdminDeposit> = {}): AdminDeposit {
  const reviewer = status === 'Pending' ? null : 'Jordan Davis · Demo Admin';
  const reviewedAt = status === 'Pending' ? null : extra.reviewedAt ?? submittedAt;
  const rejectionReason = status === 'Rejected' ? extra.rejectionReason ?? 'Transaction reference could not be verified in this sample.' : null;
  return {
    id, customerId, customerName, customerEmail, method, amount, currency: 'USD', transactionId, paymentReference, submittedAt, status,
    customerNote: extra.customerNote ?? null, reviewedBy: reviewer, reviewedAt, rejectionReason,
    actionHistory: [
      ...(status === 'Pending' ? [] : [{ id: `${id}-review`, action: status, reviewer: reviewer!, createdAt: reviewedAt!, reason: rejectionReason, demo: true as const }]),
      { id: `${id}-submitted`, action: 'Submitted', reviewer: 'Customer submission · Demo', createdAt: submittedAt, reason: null, demo: true as const },
    ],
  };
}

const sampleDeposits: AdminDeposit[] = [
  makeSample('DP-20481', 'CUS-10482', 'Alex Morgan', 'alex.morgan@example.test', 'bKash', 50, '8N4K2P7Q1X', 'BOOST-78421', 'Today, 10:15 AM', 'Pending', { customerNote: 'Top up for next campaign.' }),
  makeSample('DP-20479', 'CUS-10479', 'Morgan Khan', 'morgan.khan@example.test', 'Nagad', 100, 'N9D7A3K5T2', 'BOOST-78319', 'Today, 9:42 AM', 'Pending'),
  makeSample('DP-20436', 'CUS-10481', 'Sam Kim', 'sam.kim@example.test', 'Nagad', 100, 'NGD-7D19-04A2', 'BOOST-78190', 'Dec 08, 2026', 'Approved', { reviewedAt: 'Dec 08, 2026 · 2:14 PM' }),
  makeSample('DP-20412', 'CUS-10478', 'Jamie Lee', 'jamie.lee@example.test', 'USDT', 75, '0x71ab…4f20', 'BOOST-78012', 'Dec 07, 2026', 'Approved', { reviewedAt: 'Dec 07, 2026 · 5:32 PM' }),
  makeSample('DP-20388', 'CUS-10477', 'Avery Lane', 'avery.lane@example.test', 'Rocket', 25, 'RKT-88B2-51', 'BOOST-77812', 'Dec 05, 2026', 'Rejected', { reviewedAt: 'Dec 05, 2026 · 11:20 AM', rejectionReason: 'Transaction reference could not be verified in this sample.' }),
  makeSample('DP-20351', 'CUS-10476', 'Jordan Rivera', 'jordan.rivera@example.test', 'bKash', 40, 'BKS-1029-91PK', 'BOOST-77542', 'Dec 03, 2026', 'Rejected', { reviewedAt: 'Dec 03, 2026 · 4:08 PM', rejectionReason: 'Submitted amount did not match the sample request details.' }),
  makeSample('DP-20324', 'CUS-10482', 'Alex Morgan', 'alex.morgan@example.test', 'USDT', 150, '0x2ca1…98bd', 'BOOST-77290', 'Dec 01, 2026', 'Approved', { reviewedAt: 'Dec 01, 2026 · 9:43 AM' }),
  makeSample('DP-20298', 'CUS-10481', 'Sam Kim', 'sam.kim@example.test', 'Rocket', 60, 'RKT-4DF2-81', 'BOOST-77010', 'Nov 29, 2026', 'Pending'),
  makeSample('DP-20270', 'CUS-10479', 'Morgan Khan', 'morgan.khan@example.test', 'bKash', 80, 'BKS-09K2-32LA', 'BOOST-76772', 'Nov 27, 2026', 'Approved', { reviewedAt: 'Nov 27, 2026 · 3:55 PM' }),
  makeSample('DP-20241', 'CUS-10478', 'Jamie Lee', 'jamie.lee@example.test', 'Nagad', 35, 'NGD-8041-3E2B', 'BOOST-76482', 'Nov 24, 2026', 'Rejected', { reviewedAt: 'Nov 24, 2026 · 10:01 AM', rejectionReason: 'Payment reference did not match the request.' }),
];

function clone(deposit: AdminDeposit): AdminDeposit { return { ...deposit, actionHistory: deposit.actionHistory.map(action => ({ ...action })) }; }
function timestamp(): string { return new Date().toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }

/** Demo adapter only. Approval/rejection changes sample status and history in memory; never credits wallet. */
export class DevelopmentAdminDepositAdapter implements AdminDepositService {
  private records = sampleDeposits.map(clone);
  listDeposits(filters: AdminDepositFilters = {}): AdminDepositPage {
    const query = filters.query?.trim().toLowerCase() ?? ''; const status = filters.status ?? 'All'; const pageSize = Math.max(1, filters.pageSize ?? 6);
    const matching = this.records.filter(deposit => (status === 'All' || deposit.status === status) && (!query || [deposit.id, deposit.customerName, deposit.customerEmail, deposit.transactionId, deposit.paymentReference].some(value => value.toLowerCase().includes(query))));
    const pageCount = Math.max(1, Math.ceil(matching.length / pageSize)); const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);
    return { items: matching.slice((page - 1) * pageSize, page * pageSize).map(clone), total: matching.length, page, pageSize, pageCount };
  }
  getDeposit(id: string): AdminDeposit | undefined { const deposit = this.records.find(item => item.id === id); return deposit ? clone(deposit) : undefined; }
  approveDemoDeposit(id: string, reviewer: string): AdminDeposit {
    const deposit = this.findPending(id); const now = timestamp(); deposit.status = 'Approved'; deposit.reviewedBy = `${reviewer} · Demo Admin`; deposit.reviewedAt = now; deposit.rejectionReason = null;
    deposit.actionHistory.unshift({ id: `${id}-action-${Date.now()}`, action: 'Approved', reviewer: deposit.reviewedBy, createdAt: now, reason: 'Marked approved in demo only. No payment verification or wallet credit occurred.', demo: true });
    return clone(deposit);
  }
  rejectDemoDeposit(id: string, reviewer: string, reason: string): AdminDeposit {
    const cleanReason = reason.trim(); if (!cleanReason) throw new Error('A rejection reason is required.');
    const deposit = this.findPending(id); const now = timestamp(); deposit.status = 'Rejected'; deposit.reviewedBy = `${reviewer} · Demo Admin`; deposit.reviewedAt = now; deposit.rejectionReason = cleanReason;
    deposit.actionHistory.unshift({ id: `${id}-action-${Date.now()}`, action: 'Rejected', reviewer: deposit.reviewedBy, createdAt: now, reason: cleanReason, demo: true });
    return clone(deposit);
  }
  private findPending(id: string): AdminDeposit {
    const deposit = this.records.find(item => item.id === id);
    if (!deposit) throw new Error('Sample deposit was not found.');
    if (deposit.status !== 'Pending') throw new Error('Only pending sample deposits can be reviewed.');
    return deposit;
  }
}

export const adminDepositService: AdminDepositService = new DevelopmentAdminDepositAdapter();
