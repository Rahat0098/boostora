export type WalletEntryType =
  | 'deposit_credit'
  | 'order_charge'
  | 'order_refund'
  | 'deposit_reversal'
  | 'manual_credit'
  | 'manual_debit';

export interface CustomerWalletRow {
  id: string;
  currency: string;
  balance_minor: number | string;
  created_at: string;
  updated_at: string;
}

export interface CustomerWalletTransactionRow {
  id: string;
  wallet_id: string;
  entry_type: string;
  amount_minor: number | string;
  balance_after_minor: number | string;
  memo: string | null;
  created_at: string;
}

export interface CustomerWalletView {
  id: string;
  currency: string;
  balanceMinor: number;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerWalletTransactionView {
  id: string;
  walletId: string;
  entryType: WalletEntryType | 'other';
  label: string;
  amountMinor: number;
  balanceAfterMinor: number;
  memo: string | null;
  createdAt: string;
  direction: 'credit' | 'debit';
}

const ENTRY_LABELS: Record<string, string> = {
  deposit_credit: 'Deposit credit',
  order_charge: 'Order charge',
  order_refund: 'Order refund',
  deposit_reversal: 'Deposit reversal',
  manual_credit: 'Manual credit',
  manual_debit: 'Manual debit',
};

function toMinor(value: number | string): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function formatMoneyMinor(amountMinor: number, currency: string): string {
  const sign = amountMinor < 0 ? '-' : '';
  const abs = Math.abs(amountMinor) / 100;
  if (currency === 'USD') return `${sign}$${abs.toFixed(2)}`;
  return `${sign}${abs.toFixed(2)} ${currency}`;
}

export function toCustomerWalletView(row: CustomerWalletRow): CustomerWalletView {
  return {
    id: row.id,
    currency: row.currency,
    balanceMinor: toMinor(row.balance_minor),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toCustomerWalletTransactionView(row: CustomerWalletTransactionRow): CustomerWalletTransactionView {
  const amountMinor = toMinor(row.amount_minor);
  const entryType = (Object.hasOwn(ENTRY_LABELS, row.entry_type) ? row.entry_type : 'other') as CustomerWalletTransactionView['entryType'];
  return {
    id: row.id,
    walletId: row.wallet_id,
    entryType,
    label: ENTRY_LABELS[row.entry_type] ?? 'Wallet transaction',
    amountMinor,
    balanceAfterMinor: toMinor(row.balance_after_minor),
    memo: row.memo ?? null,
    createdAt: row.created_at,
    direction: amountMinor >= 0 ? 'credit' : 'debit',
  };
}

/** Defense-in-depth: RLS is primary. Keep only rows for the loaded wallet. */
export function filterTransactionsForWallet(rows: CustomerWalletTransactionRow[], walletId: string): CustomerWalletTransactionRow[] {
  return rows.filter(row => row.wallet_id === walletId);
}
