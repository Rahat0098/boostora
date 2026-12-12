export type PaymentMethod = 'bKash' | 'Nagad' | 'Rocket' | 'USDT';
export type DepositStatus = 'Pending' | 'Approved' | 'Rejected';
export type WalletTransactionStatus = 'Completed' | 'Pending' | 'Failed';

export interface WalletSnapshot {
  currency: 'USD';
  balance: number;
  availableBalance: number;
  pendingDepositTotal: number;
  updatedLabel: string;
}

export interface DepositRecord {
  id: string;
  amount: number;
  currency: 'USD';
  method: PaymentMethod;
  transactionId: string;
  paymentReference: string;
  status: DepositStatus;
  submittedAt: string;
  adminNote?: string;
}

export interface WalletTransaction {
  id: string;
  type: 'Deposit' | 'Order payment' | 'Refund' | 'Adjustment';
  description: string;
  amount: number;
  currency: 'USD';
  date: string;
  status: WalletTransactionStatus;
}

export interface DepositDraft {
  amount: number;
  method: PaymentMethod;
  transactionId: string;
  paymentReference: string;
}

export interface WalletService {
  getSnapshot(): WalletSnapshot;
  listTransactions(): WalletTransaction[];
}

export interface DepositService {
  listDeposits(): DepositRecord[];
  getDeposit(id: string): DepositRecord | undefined;
  createDepositRequest(draft: DepositDraft): DepositRecord;
}

const sampleSnapshot: WalletSnapshot = { currency: 'USD', balance: 248.6, availableBalance: 248.6, pendingDepositTotal: 50, updatedLabel: 'Updated just now · Development data' };
const sampleDeposits: DepositRecord[] = [
  { id: 'DP-20481', amount: 50, currency: 'USD', method: 'bKash', transactionId: '8N4K2P7Q1X', paymentReference: 'BOOST-78421', status: 'Pending', submittedAt: 'Today, 10:15 AM' },
  { id: 'DP-20436', amount: 100, currency: 'USD', method: 'Nagad', transactionId: 'N9D7A3K5T2', paymentReference: 'BOOST-78190', status: 'Approved', submittedAt: 'Dec 08, 2026', adminNote: 'Payment verified by admin.' },
  { id: 'DP-20388', amount: 25, currency: 'USD', method: 'Rocket', transactionId: 'RKT-88B2-51', paymentReference: 'BOOST-77812', status: 'Rejected', submittedAt: 'Dec 05, 2026', adminNote: 'Transaction reference could not be verified.' },
  { id: 'DP-20341', amount: 75, currency: 'USD', method: 'USDT', transactionId: '0x8a4f…27c1', paymentReference: 'BOOST-77403', status: 'Approved', submittedAt: 'Dec 02, 2026', adminNote: 'Payment verified by admin.' },
];
const sampleTransactions: WalletTransaction[] = [
  { id: 'TX-94108', type: 'Order payment', description: 'Instagram Followers · BO-84920', amount: -12.4, currency: 'USD', date: 'Today, 10:42 AM', status: 'Completed' },
  { id: 'TX-94082', type: 'Deposit', description: 'Nagad deposit · DP-20436', amount: 100, currency: 'USD', date: 'Dec 08, 2026', status: 'Completed' },
  { id: 'TX-94015', type: 'Refund', description: 'Partial order refund · BO-84875', amount: 4.8, currency: 'USD', date: 'Dec 07, 2026', status: 'Completed' },
  { id: 'TX-93976', type: 'Deposit', description: 'bKash deposit · DP-20481', amount: 50, currency: 'USD', date: 'Today, 10:15 AM', status: 'Pending' },
  { id: 'TX-93894', type: 'Order payment', description: 'TikTok Video Views · BO-84918', amount: -8.75, currency: 'USD', date: 'Dec 06, 2026', status: 'Completed' },
  { id: 'TX-93802', type: 'Deposit', description: 'Rocket deposit · DP-20388', amount: 25, currency: 'USD', date: 'Dec 05, 2026', status: 'Failed' },
];

/** Development adapter only. New deposits remain Pending and never alter wallet totals. */
class DevelopmentWalletDepositAdapter implements WalletService, DepositService {
  private deposits = [...sampleDeposits];
  getSnapshot(): WalletSnapshot { return { ...sampleSnapshot }; }
  listTransactions(): WalletTransaction[] { return [...sampleTransactions]; }
  listDeposits(): DepositRecord[] { return [...this.deposits].sort((a, b) => b.id.localeCompare(a.id)); }
  getDeposit(id: string): DepositRecord | undefined { return this.deposits.find(deposit => deposit.id === id); }
  createDepositRequest(draft: DepositDraft): DepositRecord {
    if (!Number.isFinite(draft.amount) || draft.amount < 5) throw new RangeError('Minimum deposit is $5.00.');
    if (!draft.transactionId.trim() || !draft.paymentReference.trim()) throw new Error('Transaction ID and payment reference are required.');
    const deposit: DepositRecord = {
      id: `DP-DEV-${Date.now().toString().slice(-6)}`, amount: Math.round(draft.amount * 100) / 100,
      currency: 'USD', method: draft.method, transactionId: draft.transactionId.trim(),
      paymentReference: draft.paymentReference.trim(), status: 'Pending', submittedAt: 'Just now · Development session',
    };
    this.deposits = [deposit, ...this.deposits];
    return deposit;
  }
}

const developmentAdapter = new DevelopmentWalletDepositAdapter();
export const walletService: WalletService = developmentAdapter;
export const depositService: DepositService = developmentAdapter;
