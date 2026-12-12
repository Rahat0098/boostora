import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { depositService, walletService, type DepositRecord, type DepositStatus, type PaymentMethod, type WalletTransaction } from '../lib/wallet-deposits';

const methods: { id: PaymentMethod; detail: string; mark: string }[] = [
  { id: 'bKash', detail: 'Mobile financial service', mark: 'b' },
  { id: 'Nagad', detail: 'Mobile financial service', mark: 'N' },
  { id: 'Rocket', detail: 'Mobile financial service', mark: 'R' },
  { id: 'USDT', detail: 'Crypto · Tether', mark: '₮' },
];
const depositTone: Record<DepositStatus, string> = { Pending: 'pending', Approved: 'approved', Rejected: 'rejected' };
function DepositBadge({ status }: { status: DepositStatus }) { return <span className={`wd-status wd-${depositTone[status]}`}><i />{status}</span>; }
function TransactionStatus({ status }: { status: WalletTransaction['status'] }) { return <span className={`wd-tx-status wd-tx-${status.toLowerCase()}`}><i />{status}</span>; }
function Money({ amount, currency = 'USD' }: { amount: number; currency?: 'USD' }) { return <>{amount < 0 ? '−' : '+'}{currency === 'USD' ? '$' : ''}{Math.abs(amount).toFixed(2)}</>; }

function DepositDetails({ deposit, onClose }: { deposit: DepositRecord; onClose: () => void }) {
  return <div className="wd-overlay" onMouseDown={onClose}><section className="wd-modal" role="dialog" aria-modal="true" aria-labelledby="deposit-detail-heading" onMouseDown={event => event.stopPropagation()}><button className="wd-modal-x" onClick={onClose} aria-label="Close">×</button><div className="wd-kicker">DEPOSIT DETAILS · DEVELOPMENT SAMPLE</div><div className="wd-modal-title"><h2 id="deposit-detail-heading">{deposit.id}</h2><DepositBadge status={deposit.status} /></div><div className="wd-detail-amount">${deposit.amount.toFixed(2)} <small>{deposit.currency}</small></div><div className="wd-detail-list"><div><span>Payment method</span><strong>{deposit.method}</strong></div><div><span>Transaction ID</span><strong>{deposit.transactionId}</strong></div><div><span>Payment reference</span><strong>{deposit.paymentReference}</strong></div><div><span>Submitted</span><strong>{deposit.submittedAt}</strong></div><div><span>Review status</span><strong>{deposit.status}</strong></div>{deposit.adminNote && <div className="wd-admin-note"><span>Admin note</span><strong>{deposit.adminNote}</strong></div>}</div><p className="wd-detail-disclaimer">Deposit funds are not added to any balance until an administrator approves the request.</p><button className="wd-primary wd-full" onClick={onClose}>Close details</button></section></div>;
}

function DepositHistory({ deposits, onOpen }: { deposits: DepositRecord[]; onOpen: (deposit: DepositRecord) => void }) {
  return <section className="wd-card wd-history"><div className="wd-card-heading"><div><h2>Deposit history</h2><p>Review submitted funding requests and their approval state.</p></div><span className="wd-dev-chip">DEVELOPMENT DATA</span></div>
    {deposits.length ? <><div className="wd-deposit-table-wrap"><table className="wd-table"><thead><tr><th>REFERENCE</th><th>METHOD</th><th>SUBMITTED</th><th>STATUS</th><th>AMOUNT</th><th></th></tr></thead><tbody>{deposits.map(deposit => <tr key={deposit.id}><td><strong>{deposit.id}</strong></td><td>{deposit.method}</td><td>{deposit.submittedAt}</td><td><DepositBadge status={deposit.status} /></td><td className="wd-amount-cell">${deposit.amount.toFixed(2)}</td><td><button className="wd-view" onClick={() => onOpen(deposit)}>Details</button></td></tr>)}</tbody></table></div><div className="wd-deposit-mobile-list">{deposits.map(deposit => <article className="wd-deposit-mobile" key={deposit.id}><div><strong>{deposit.id}</strong><span>${deposit.amount.toFixed(2)} · {deposit.method}</span><small>{deposit.submittedAt}</small></div><div><DepositBadge status={deposit.status} /><button className="wd-view" onClick={() => onOpen(deposit)}>Details</button></div></article>)}</div></> : <div className="wd-empty"><span>＋</span><strong>No deposits yet</strong><small>Your deposit requests will appear here.</small></div>}
  </section>;
}

export function WalletDemoPage() {
  const snapshot = walletService.getSnapshot(); const transactions = walletService.listTransactions(); const deposits = depositService.listDeposits();
  const [selectedDeposit, setSelectedDeposit] = useState<DepositRecord | null>(null);
  return <div className="wallet-page"><div className="page-heading wd-page-heading"><div><div className="eyebrow">ACCOUNT BALANCE</div><h1>Wallet</h1><p>Track your available balance, deposits, and wallet activity.</p></div><Link className="button button-primary" to="/deposits">Add funds <span>＋</span></Link></div>
    <div className="wd-data-banner"><span>◇</span><div><strong>Development wallet data</strong><small>Sample balances and transactions only. No real funds or ledger records are changed.</small></div></div>
    <div className="wd-balance-grid"><article className="wd-balance-card wd-primary-balance"><div><span>Total wallet balance</span><span className="wd-balance-icon">◈</span></div><strong>${snapshot.balance.toFixed(2)}</strong><small>{snapshot.updatedLabel}</small><div className="wd-wallet-glow" /></article><article className="wd-balance-card"><div><span>Available balance</span><span className="wd-balance-icon available">✓</span></div><strong>${snapshot.availableBalance.toFixed(2)}</strong><small>Available for new orders · Development data</small><div className="wd-balance-line"><span>Pending deposits</span><b>${snapshot.pendingDepositTotal.toFixed(2)}</b></div></article></div>
    <section className="wd-card wd-history"><div className="wd-card-heading"><div><h2>Transaction history</h2><p>Development sample ledger entries. Pending deposits are not spendable.</p></div><span className="wd-dev-chip">SAMPLE LEDGER</span></div><div className="wd-transaction-table-wrap"><table className="wd-table"><thead><tr><th>TRANSACTION</th><th>TYPE</th><th>DATE</th><th>STATUS</th><th>AMOUNT</th></tr></thead><tbody>{transactions.map(transaction => <tr key={transaction.id}><td><strong>{transaction.description}</strong><small>{transaction.id}</small></td><td>{transaction.type}</td><td>{transaction.date}</td><td><TransactionStatus status={transaction.status} /></td><td className={`wd-amount-cell ${transaction.amount > 0 ? 'incoming' : 'outgoing'}`}><Money amount={transaction.amount} /></td></tr>)}</tbody></table></div><div className="wd-transaction-mobile-list">{transactions.map(transaction => <article className="wd-transaction-mobile" key={transaction.id}><div><strong>{transaction.description}</strong><small>{transaction.type} · {transaction.date}</small></div><div><b className={transaction.amount > 0 ? 'incoming' : 'outgoing'}><Money amount={transaction.amount} /></b><TransactionStatus status={transaction.status} /></div></article>)}</div></section>
    <DepositHistory deposits={deposits} onOpen={setSelectedDeposit} />
    {selectedDeposit && <DepositDetails deposit={selectedDeposit} onClose={() => setSelectedDeposit(null)} />}
  </div>;
}

export function AddFundsDemoPage() {
  const [method, setMethod] = useState<PaymentMethod>('bKash'); const [amount, setAmount] = useState('50');
  const [transactionId, setTransactionId] = useState(''); const [paymentReference, setPaymentReference] = useState('');
  const [error, setError] = useState(''); const [created, setCreated] = useState<DepositRecord | null>(null);
  const deposits = useMemo(() => depositService.listDeposits(), [created]);
  const parsedAmount = Number(amount);
  const formValid = Number.isFinite(parsedAmount) && parsedAmount >= 5 && Boolean(transactionId.trim()) && Boolean(paymentReference.trim());
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setCreated(null);
    if (!formValid) { setError('Enter an amount of at least $5, plus your transaction ID and payment reference.'); return; }
    try { setCreated(depositService.createDepositRequest({ amount: parsedAmount, method, transactionId, paymentReference })); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to prepare the development request.'); }
  };
  return <div className="wallet-page add-funds-page"><div className="page-heading wd-page-heading"><div><div className="eyebrow">WALLET FUNDING</div><h1>Add funds</h1><p>Submit a deposit reference for administrator review.</p></div><Link className="wd-back-link" to="/wallet">← Back to wallet</Link></div>
    <div className="wd-data-banner"><span>◇</span><div><strong>Development deposit flow</strong><small>No payment gateway is connected. This form creates only a local Pending sample request.</small></div></div>
    <div className="wd-add-layout"><form className="wd-card wd-deposit-form" onSubmit={submit}><div className="wd-card-heading"><div><h2>Deposit information</h2><p>Enter payment details for a sample request.</p></div><span className="wd-dev-chip">NOT A PAYMENT</span></div>
      <div className="wd-form-field"><span className="wd-field-title">Payment method</span><div className="wd-method-grid">{methods.map(item => <button className={`wd-method-option ${method === item.id ? 'selected' : ''}`} type="button" key={item.id} onClick={() => setMethod(item.id)} aria-pressed={method === item.id}><span className={`wd-method-mark method-${item.id.toLowerCase()}`}>{item.mark}</span><span><strong>{item.id}</strong><small>{item.detail}</small></span><i className="wd-method-radio" /></button>)}</div></div>
      <label className="wd-form-field"><span className="wd-field-title">Amount <small>Minimum $5.00</small></span><span className="wd-amount-input"><b>$</b><input type="number" min="5" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0.00" required /></span></label>
      <div className="wd-form-two"><label className="wd-form-field"><span className="wd-field-title">Transaction ID</span><input value={transactionId} onChange={event => setTransactionId(event.target.value)} placeholder="Enter payment transaction ID" required /></label><label className="wd-form-field"><span className="wd-field-title">Payment reference</span><input value={paymentReference} onChange={event => setPaymentReference(event.target.value)} placeholder="Your Boostora reference" required /></label></div>
      <div className="wd-payment-note"><span>ⓘ</span><p>These values are captured only in the current development session. Use fictitious data; do not enter real payment credentials or transfer funds.</p></div>
      {error && <div className="wd-form-error" role="alert">{error}</div>}
      {created && <div className="wd-created-notice" role="status"><span>◷</span><div><strong>Development request prepared · Pending</strong><small>{created.id} · ${created.amount.toFixed(2)} · Awaiting admin approval. No funds were added.</small></div></div>}
      <button className="wd-primary wd-full" disabled={!formValid}>Submit for review <span>→</span></button><div className="wd-no-transaction">Submitting does not process a payment or update your wallet.</div>
    </form><aside className="wd-side-info"><section className="wd-card wd-howto"><div className="wd-card-heading"><div><h2>How deposits work</h2><p>Approval is required before funds are credited.</p></div></div><div className="wd-how-step"><span>1</span><div><strong>Choose a method</strong><small>Select the payment channel for the deposit reference.</small></div></div><div className="wd-how-step"><span>2</span><div><strong>Submit payment details</strong><small>Provide transaction ID and payment reference.</small></div></div><div className="wd-how-step"><span>3</span><div><strong>Wait for admin review</strong><small>Status remains Pending until approved.</small></div></div><div className="wd-review-rule"><strong>Approval rule</strong><span>A deposit is not successful or spendable until an administrator verifies and approves it.</span></div></section><section className="wd-card wd-recent-deposits"><div className="wd-card-heading"><div><h2>Recent requests</h2><p>Development sample history.</p></div></div>{deposits.slice(0, 3).map(deposit => <div className="wd-recent-row" key={deposit.id}><span><strong>{deposit.id}</strong><small>{deposit.method} · ${deposit.amount.toFixed(2)}</small></span><DepositBadge status={deposit.status} /></div>)}<Link to="/wallet">View wallet history →</Link></section></aside></div>
  </div>;
}
