import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth-context';

function safeNextPath(value: string | null): string {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : '/dashboard';
}
function AuthFrame({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  return <main className="auth-page"><section className="auth-card"><Link className="auth-brand" to="/login"><span className="brand-mark">b</span><span>boostora<span className="brand-dot">.</span></span></Link><div className="eyebrow">SECURE ACCOUNT ACCESS</div><h1>{title}</h1><p className="auth-subtitle">{subtitle}</p>{children}{footer && <div className="auth-footer">{footer}</div>}</section><div className="auth-bottom-note">Boostora · Secure account access</div></main>;
}
function ConfigNotice({ configured }: { configured: boolean }) {
  return configured ? null : <div className="auth-config-notice" role="status"><strong>Supabase is not configured</strong><span>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in Antigem’s project environment, then restart or rebuild. Authentication is unavailable until configured.</span></div>;
}
function AuthError({ error }: { error: string }) { return error ? <div className="auth-error" role="alert">{error}</div> : null; }
function LoadingMessage({ text = 'Restoring secure session…' }: { text?: string }) { return <div className="auth-loading"><span className="auth-spinner" />{text}</div>; }

export function LoginPage() {
  const { configured, signIn, loading, session, profile, previewMode, startPreview } = useAuth();
  const location = useLocation(); const navigate = useNavigate();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [submitting, setSubmitting] = useState(false);
  if (import.meta.env.DEV && previewMode) return <Navigate to={previewMode === 'admin' ? '/admin' : '/dashboard'} replace />;
  if (session && !loading && profile) return <Navigate to={profile.role === 'admin' ? '/admin' : '/dashboard'} replace />;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setSubmitting(true);
    try { await signIn(email, password); navigate(safeNextPath(new URLSearchParams(location.search).get('next')), { replace: true }); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to sign in.'); }
    finally { setSubmitting(false); }
  };
  return <AuthFrame title="Welcome back" subtitle="Sign in to continue to your Boostora workspace." footer={<>New to Boostora? <Link to="/signup">Create an account</Link></>}>
    {import.meta.env.DEV && <section className="dev-preview-entry" aria-label="Development preview mode"><div><strong>Development preview</strong><small>Open the existing demo UI without Supabase authentication.</small></div><div className="dev-preview-entry-actions"><button type="button" onClick={() => { startPreview('customer'); navigate('/dashboard', { replace: true }); }}>Customer Preview</button><button type="button" onClick={() => { startPreview('admin'); navigate('/admin', { replace: true }); }}>Admin Preview</button></div><small>Demo data only · No real transactions or provider calls</small></section>}
    <ConfigNotice configured={configured} /><form className="auth-form" onSubmit={submit}><label>Email address<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" /></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} placeholder="Enter your password" /></label><div className="auth-forgot-row"><Link to="/forgot-password">Forgot password?</Link></div><AuthError error={error} /><button className="auth-submit" disabled={!configured || submitting}>{submitting ? 'Signing in…' : 'Sign in'}</button></form>
  </AuthFrame>;
}

export function SignupPage() {
  const { configured, signUp } = useAuth(); const navigate = useNavigate();
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [submitting, setSubmitting] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setNotice(''); setSubmitting(true);
    try {
      const result = await signUp(email, password, name);
      if (result.needsEmailConfirmation) setNotice('Account request received. Check your email to confirm the address before signing in.');
      else navigate('/dashboard', { replace: true });
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to create the account.'); }
    finally { setSubmitting(false); }
  };
  return <AuthFrame title="Create your account" subtitle="Start with a secure Boostora customer account." footer={<>Already have an account? <Link to="/login">Sign in</Link></>}><ConfigNotice configured={configured} /><form className="auth-form" onSubmit={submit}><label>Full name<input autoComplete="name" required maxLength={120} value={name} onChange={event => setName(event.target.value)} placeholder="Your name" /></label><label>Email address<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" /></label><label>Password<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 8 characters" /><small>Use at least 8 characters. Supabase may enforce stronger project password rules.</small></label><AuthError error={error} />{notice && <div className="auth-success" role="status">{notice}</div>}<button className="auth-submit" disabled={!configured || submitting}>{submitting ? 'Creating account…' : 'Create customer account'}</button><small className="auth-role-note">New signups receive the customer role from the database. Role selection is not available here.</small></form></AuthFrame>;
}

export function ForgotPasswordPage() {
  const { configured, sendPasswordReset } = useAuth();
  const [email, setEmail] = useState(''); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [submitting, setSubmitting] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setNotice(''); setSubmitting(true);
    try { await sendPasswordReset(email); setNotice('If this address belongs to an account, Supabase will send a password reset link.'); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to request a password reset.'); }
    finally { setSubmitting(false); }
  };
  return <AuthFrame title="Reset your password" subtitle="We’ll send a secure password reset link to your account email." footer={<Link to="/login">← Back to sign in</Link>}><ConfigNotice configured={configured} /><form className="auth-form" onSubmit={submit}><label>Email address<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" /></label><AuthError error={error} />{notice && <div className="auth-success" role="status">{notice}</div>}<button className="auth-submit" disabled={!configured || submitting}>{submitting ? 'Sending…' : 'Send reset link'}</button></form></AuthFrame>;
}

export function ResetPasswordPage() {
  const { configured, session, loading, updatePassword } = useAuth(); const navigate = useNavigate();
  const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [submitting, setSubmitting] = useState(false);
  if (loading) return <AuthFrame title="Restoring reset session" subtitle="Checking your secure password reset link."><LoadingMessage /></AuthFrame>;
  if (!session) return <AuthFrame title="Reset link required" subtitle="Open the password reset link from your email to continue." footer={<Link to="/forgot-password">Request another reset link</Link>}><div className="auth-config-notice">This page only changes a password after Supabase verifies the recovery session.</div></AuthFrame>;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setSubmitting(true);
    try { await updatePassword(password); navigate('/dashboard', { replace: true }); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Unable to update the password.'); }
    finally { setSubmitting(false); }
  };
  return <AuthFrame title="Choose a new password" subtitle="Set a new password for your Boostora account."><ConfigNotice configured={configured} /><form className="auth-form" onSubmit={submit}><label>New password<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 8 characters" /></label><AuthError error={error} /><button className="auth-submit" disabled={!configured || submitting}>{submitting ? 'Updating…' : 'Update password'}</button></form></AuthFrame>;
}

function AccessIssue({ title, message, children }: { title: string; message: string; children?: ReactNode }) {
  return <main className="auth-page"><section className="auth-card auth-access-card"><Link className="auth-brand" to="/dashboard"><span className="brand-mark">b</span><span>boostora<span className="brand-dot">.</span></span></Link><div className="eyebrow">ACCOUNT ACCESS</div><h1>{title}</h1><p className="auth-subtitle">{message}</p>{children}</section></main>;
}

export function RequireRole({ role, children }: { role: 'customer' | 'admin'; children: ReactNode }) {
  const { configured, session, profile, loading, profileError, refreshProfile, signOut, previewMode } = useAuth(); const location = useLocation();
  const [signOutError, setSignOutError] = useState('');
  if (import.meta.env.DEV && previewMode) {
    if (role === 'admin' && previewMode !== 'admin') return <Navigate to="/dashboard" replace />;
    if (role === 'customer' && previewMode !== 'customer') return <Navigate to="/admin" replace />;
    return <>{children}</>;
  }
  if (loading) return <AccessIssue title="Restoring your session" message="Verifying your signed-in account and database role."><LoadingMessage /></AccessIssue>;
  if (!configured) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (!session) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (profileError) return <AccessIssue title="Could not verify account access" message={profileError}><AuthError error={signOutError} /><div className="auth-access-actions"><button className="auth-submit" onClick={() => void refreshProfile()}>Retry role check</button><button className="auth-secondary" onClick={() => void signOut().catch(error => setSignOutError(error.message))}>Sign out</button></div></AccessIssue>;
  if (!profile) return <AccessIssue title="Verifying your account" message="Loading the role assigned to this account."><LoadingMessage text="Checking the Boostora profile…" /></AccessIssue>;
  if (!profile.is_active) return <AccessIssue title="Account unavailable" message="This account is disabled. Contact Boostora support if you think this is a mistake."><button className="auth-secondary" onClick={() => void signOut().catch(error => setSignOutError(error.message))}>Sign out</button><AuthError error={signOutError} /></AccessIssue>;
  if (role === 'admin' && profile.role !== 'admin') return <Navigate to="/dashboard" replace />;
  if (role === 'customer' && profile.role !== 'customer') return <Navigate to={profile.role === 'admin' ? '/admin' : '/login'} replace />;
  return <>{children}</>;
}
