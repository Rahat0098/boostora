import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthError, Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './supabase';

export type AccountRole = 'customer' | 'support' | 'admin';
export type DevelopmentPreviewMode = 'customer' | 'admin';
export interface AuthProfile { id: string; email: string | null; display_name: string; role: AccountRole; is_active: boolean }

const PREVIEW_MODE_STORAGE_KEY = 'boostora.dev-preview-mode';

function readDevelopmentPreviewMode(): DevelopmentPreviewMode | null {
  if (!import.meta.env.DEV) return null;
  try {
    const stored = window.localStorage.getItem(PREVIEW_MODE_STORAGE_KEY);
    return stored === 'customer' || stored === 'admin' ? stored : null;
  } catch {
    return null;
  }
}

interface AuthContextValue {
  configured: boolean;
  previewMode: DevelopmentPreviewMode | null;
  session: Session | null;
  profile: AuthProfile | null;
  loading: boolean;
  profileError: string | null;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, displayName: string): Promise<{ needsEmailConfirmation: boolean }>;
  signOut(): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  refreshProfile(): Promise<void>;
  startPreview(mode: DevelopmentPreviewMode): void;
  exitPreview(): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then restart the development server or rebuild.');
  return supabase;
}
function message(error: AuthError | Error): string { return error.message || 'Authentication request failed.'; }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [previewMode, setPreviewMode] = useState<DevelopmentPreviewMode | null>(readDevelopmentPreviewMode);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) { setSessionLoading(false); return; }
    let alive = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!alive) return;
      setSession(nextSession);
      setSessionLoading(false);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) setProfileError(message(error));
      setSession(data.session);
      setSessionLoading(false);
    }).catch(error => {
      if (!alive) return;
      setProfileError(error instanceof Error ? error.message : 'Unable to restore the saved session.');
      setSessionLoading(false);
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);

  const userId = session?.user.id ?? null;
  const loadProfile = useCallback(async (id: string) => {
    const client = getClient();
    const { data, error } = await client.from('profiles').select('id,email,display_name,role,is_active').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Your account profile is missing. Contact an administrator to restore it.');
    if (data.role !== 'customer' && data.role !== 'support' && data.role !== 'admin') throw new Error('Your account has an unrecognized role.');
    return data as AuthProfile;
  }, []);

  useEffect(() => {
    let alive = true;
    if (!userId) {
      setProfile(null); setProfileError(null); setProfileLoading(false);
      return () => { alive = false; };
    }
    setProfile(null); setProfileError(null); setProfileLoading(true);
    void loadProfile(userId).then(value => {
      if (alive) setProfile(value);
    }).catch(error => {
      if (alive) setProfileError(error instanceof Error ? error.message : 'Unable to verify your account role.');
    }).finally(() => { if (alive) setProfileLoading(false); });
    return () => { alive = false; };
  }, [userId, loadProfile]);

  const refreshProfile = useCallback(async () => {
    if (!userId) { setProfile(null); return; }
    setProfileLoading(true); setProfileError(null);
    try { setProfile(await loadProfile(userId)); }
    catch (error) { setProfile(null); setProfileError(error instanceof Error ? error.message : 'Unable to verify your account role.'); }
    finally { setProfileLoading(false); }
  }, [loadProfile, userId]);

  const verifiedProfile = session && profile?.id === session.user.id ? profile : null;

  const value = useMemo<AuthContextValue>(() => ({
    configured: isSupabaseConfigured,
    previewMode,
    session,
    profile: verifiedProfile,
    loading: sessionLoading || profileLoading || Boolean(session && !verifiedProfile && !profileError),
    profileError,
    async signIn(email, password) {
      const { data, error } = await getClient().auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw new Error(message(error));
      setSession(data.session);
    },
    async signUp(email, password, displayName) {
      const { data, error } = await getClient().auth.signUp({
        email: email.trim(), password,
        options: { data: { full_name: displayName.trim() }, emailRedirectTo: `${window.location.origin}/login` },
      });
      if (error) throw new Error(message(error));
      if (data.session) setSession(data.session);
      return { needsEmailConfirmation: !data.session };
    },
    async signOut() {
      const { error } = await getClient().auth.signOut();
      if (error) throw new Error(message(error));
      setSession(null);
    },
    async sendPasswordReset(email) {
      const { error } = await getClient().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
      if (error) throw new Error(message(error));
    },
    async updatePassword(password) {
      const { error } = await getClient().auth.updateUser({ password });
      if (error) throw new Error(message(error));
    },
    startPreview(mode) {
      if (!import.meta.env.DEV) throw new Error('Development preview is unavailable outside development builds.');
      setPreviewMode(mode);
      try { window.localStorage.setItem(PREVIEW_MODE_STORAGE_KEY, mode); } catch { /* Preview can continue for this tab if storage is unavailable. */ }
    },
    exitPreview() {
      if (!import.meta.env.DEV) return;
      setPreviewMode(null);
      try { window.localStorage.removeItem(PREVIEW_MODE_STORAGE_KEY); } catch { /* The guard still exits for this session. */ }
    },
    refreshProfile,
  }), [previewMode, session, verifiedProfile, sessionLoading, profileLoading, profileError, refreshProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
