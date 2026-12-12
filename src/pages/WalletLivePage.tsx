import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth-context';
import { supabase } from '../lib/supabase';
import {
  filterTransactionsForWallet,
  formatMoneyMinor,
  toCustomerWalletTransactionView,
  toCustomerWalletView,
  type CustomerWalletRow,
  type CustomerWalletTransactionRow,
  type CustomerWalletTransactionView,
  type CustomerWalletView,
} from '../lib/customer-wallet';

function dateLabel(value: string) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}

function shortId(id: string) { return id.length > 12 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id; }

export function WalletLivePage() {
  const { session } = useAuth();
  const [wallet, setWallet] = useState<CustomerWalletView | null>(null);
  const [transactions, setTransactions] = useState<CustomerWalletTransactionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [txError, setTxError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const client = supabase;
      const userId = session?.user.id;
      if (!client || !userId) { setError('Sign in to view your wallet.'); setLoading(false); return; }
      setLoading(true); setError(''); setTxError('');
      // Use customer_wallets view (owner-scoped by auth.uid() in SQL). No direct balance mutation.
      const walletRes = await client.from('customer_wallets').select('id,currency,balance_minor,created_at,updated_at').order('created_at', { ascending: true }).limit(1).maybeSingle();
      if (cancelled) return;
      if (walletRes.error) {
        setError(walletRes.error.message);
        setWallet(null);
        setTransactions([]);
        setLoading(false);
        return;
      }
      if (!walletRes.data) {
        setWallet(null);
        setTransactions([]);
        setLoading(false);
        return;
      }

      const walletView = toCustomerWalletView(walletRes.data as CustomerWalletRow);
      setWallet(walletView);

      // Only columns granted to authenticated customers (002): id,wallet_id,entry_type,amount_minor,balance_after_minor,memo,created_at (+ order/payment ids exist but not needed).
      const txRes = await client
        .from('wallet_transactions')
        .select('id,wallet_id,entry_type,amount_minor,balance_after_minor,memo,created_at')
        .eq('wallet_id', walletView.id)
        .order('created_at', { ascending: false })
        .limit(100);
      if (cancelled) return;
      if (txRes.error) {
        setTxError(txRes.error.message);
        setTransactions([]);
      } else {
        const ownedRows = filterTransactionsForWallet((txRes.data ?? []) as CustomerWalletTransactionRow[], walletView.id);
        setTransactions(ownedRows.map(toCustomerWalletTransactionView));
      }
      setLoading(false);
    };
    void load();
    return () => { cancelled = true; };
  }, [session?.user.id]);

  const summary = useMemo(() => {
    const credits = transactions.filter(t => t.amountMinor > 0).reduce((sum, t) => sum + t.amountMinor, 0);
    const debits = transactions.filter(t => t.amountMinor < 0).reduce((sum, t) => sum + t.amountMinor, 0);
    return { credits, debits };
  }, [transactions]);

  return <div className="wallet-page"><div className="page-heading wd-page-heading"><div><div className="eyebrow">ACCOUNT BALANCE</div><h1>Wallet</h1><p>Track your available balance and wallet activity.</p></div><Link className="button button-primary" to="/deposits">Add funds <span>＋</span></Link></div>
    <div className="wd-data-banner"><span>◇</span><div><strong>Live wallet data</strong><small>Read-only balance and ledger history from your account. Deposit submission is not enabled in live mode.</small></div></div>
    {error && <div className="provider-page-error" role="alert">{error}</div>}
    {loading ? <div className="om-empty"><strong>Loading your wallet…</strong></div> : !wallet ? <div className="om-empty"><strong>No wallet found</strong><p>Your account does not have a wallet record yet. If you recently signed up, contact support or try again later.</p></div> : <>
      <div className="wd-balance-grid"><article className="wd-balance-card wd-primary-balance"><div><span>Wallet balance</span><span className="wd-balance-icon">◈</span></div><strong>{formatMoneyMinor(wallet.balanceMinor, wallet.currency)}</strong><small>Updated {dateLabel(wallet.updatedAt)}</small><div className="wd-wallet-glow" /></article><article className="wd-balance-card"><div><span>Currency</span><span className="wd-balance-icon available">✓</span></div><strong>{wallet.currency}</strong><small>Wallet ID: {shortId(wallet.id)}</small><div className="wd-balance-line"><span>Ledger credits (loaded)</span><b>{formatMoneyMinor(summary.credits, wallet.currency)}</b></div><div className="wd-balance-line"><span>Ledger debits (loaded)</span><b>{formatMoneyMinor(summary.debits, wallet.currency)}</b></div></article></div>
      <section className="wd-card wd-history"><div className="wd-card-heading"><div><h2>Transaction history</h2><p>Safe ledger entries for your wallet (entry type, amount, balance after, memo, date).</p></div><span className="wd-dev-chip">LIVE LEDGER</span></div>
        {txError && <div className="provider-page-error" role="alert">{txError}</div>}
        {!txError && transactions.length === 0 ? <div className="wd-empty"><span>◷</span><strong>No transactions yet</strong><small>Your wallet ledger entries will appear here when available.</small></div> : !txError && <><div className="wd-transaction-table-wrap"><table className="wd-table"><thead><tr><th>TRANSACTION</th><th>TYPE</th><th>DATE</th><th>BALANCE AFTER</th><th>AMOUNT</th></tr></thead><tbody>{transactions.map(tx => <tr key={tx.id}><td><strong>{tx.label}</strong><small>{shortId(tx.id)}{tx.memo ? ` · ${tx.memo}` : ''}</small></td><td>{tx.entryType}</td><td>{dateLabel(tx.createdAt)}</td><td>{formatMoneyMinor(tx.balanceAfterMinor, wallet.currency)}</td><td className={`wd-amount-cell ${tx.direction === 'credit' ? 'incoming' : 'outgoing'}`}>{formatMoneyMinor(tx.amountMinor, wallet.currency)}</td></tr>)}</tbody></table></div><div className="wd-transaction-mobile-list">{transactions.map(tx => <article className="wd-transaction-mobile" key={tx.id}><div><strong>{tx.label}</strong><small>{tx.entryType} · {dateLabel(tx.createdAt)}</small>{tx.memo && <small>{tx.memo}</small>}</div><div><b className={tx.direction === 'credit' ? 'incoming' : 'outgoing'}>{formatMoneyMinor(tx.amountMinor, wallet.currency)}</b><small style={{ opacity: .75 }}>Bal {formatMoneyMinor(tx.balanceAfterMinor, wallet.currency)}</small></div></article>)}</div></>}
      </section>
      <section className="wd-card wd-history"><div className="wd-card-heading"><div><h2>Deposits</h2><p>Live deposit submission and deposit history are not enabled in this phase.</p></div><span className="wd-dev-chip">READ ONLY</span></div><div className="wd-empty"><span>＋</span><strong>Deposit actions unavailable</strong><small>Use DEV Preview Mode to view the deposit demo flow. No live deposit mutation is performed.</small></div></section>
    </>}
  </div>;
}
