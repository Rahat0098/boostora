import { describe, expect, it } from 'vitest';
import {
  filterTransactionsForWallet,
  formatMoneyMinor,
  toCustomerWalletTransactionView,
  toCustomerWalletView,
  type CustomerWalletRow,
  type CustomerWalletTransactionRow,
} from '../src/lib/customer-wallet.ts';

describe('customer wallet projections', () => {
  it('projects wallet row to safe customer view (no user_id leakage)', () => {
    const row: CustomerWalletRow = {
      id: 'wallet-1',
      currency: 'USD',
      balance_minor: 12345,
      created_at: '2026-12-10T10:00:00.000Z',
      updated_at: '2026-12-10T11:00:00.000Z',
    };

    const view = toCustomerWalletView(row);
    expect(view).toEqual({
      id: 'wallet-1',
      currency: 'USD',
      balanceMinor: 12345,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
    const serialized = JSON.stringify(view).toLowerCase();
    expect(serialized).not.toContain('user_id');
    expect(serialized).not.toContain('provider');
    expect(serialized).not.toContain('secret');
  });

  it('projects transactions safely and keeps only display-safe fields', () => {
    const row: CustomerWalletTransactionRow = {
      id: 'tx-1',
      wallet_id: 'wallet-1',
      entry_type: 'deposit_credit',
      amount_minor: 5000,
      balance_after_minor: 15000,
      memo: 'Manual deposit credit',
      created_at: '2026-12-10T10:00:00.000Z',
    };

    const view = toCustomerWalletTransactionView(row);
    expect(view.label).toBe('Deposit credit');
    expect(view.direction).toBe('credit');
    expect(formatMoneyMinor(view.amountMinor, 'USD')).toBe('$50.00');
    expect(formatMoneyMinor(view.balanceAfterMinor, 'USD')).toBe('$150.00');

    const serialized = JSON.stringify(view).toLowerCase();
    expect(serialized).not.toContain('payment_record');
    expect(serialized).not.toContain('order_id');
    expect(serialized).not.toContain('gateway');
    expect(serialized).not.toContain('provider');
    expect(serialized).not.toContain('secret');
  });

  it('filters transactions to the loaded wallet (defense-in-depth ownership)', () => {
    const rows: CustomerWalletTransactionRow[] = [
      { id: 'tx-1', wallet_id: 'wallet-1', entry_type: 'order_charge', amount_minor: -1000, balance_after_minor: 4000, memo: null, created_at: '2026-12-10T10:00:00.000Z' },
      { id: 'tx-2', wallet_id: 'wallet-other', entry_type: 'deposit_credit', amount_minor: 2000, balance_after_minor: 2000, memo: 'should not leak', created_at: '2026-12-10T10:01:00.000Z' },
    ];

    expect(filterTransactionsForWallet(rows, 'wallet-1').map(r => r.id)).toEqual(['tx-1']);
  });

  it('handles unknown entry types and string minors safely', () => {
    const row: CustomerWalletTransactionRow = {
      id: 'tx-x',
      wallet_id: 'wallet-1',
      entry_type: 'unexpected_future_type',
      amount_minor: '-250' as unknown as number,
      balance_after_minor: '750' as unknown as number,
      memo: null,
      created_at: '2026-12-10T10:00:00.000Z',
    };

    const view = toCustomerWalletTransactionView(row);
    expect(view.entryType).toBe('other');
    expect(view.label).toBe('Wallet transaction');
    expect(view.amountMinor).toBe(-250);
    expect(view.balanceAfterMinor).toBe(750);
    expect(view.direction).toBe('debit');
  });
});
