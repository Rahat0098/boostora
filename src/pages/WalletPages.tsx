import { useEffect, useState, type ComponentType } from 'react';
import { useAuth } from '../lib/auth-context';
import { WalletLivePage } from './WalletLivePage';

export function WalletPage() {
  const { previewMode } = useAuth();
  const [DemoPage, setDemoPage] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV && previewMode) {
      void import('./WalletDemoPage').then(module => setDemoPage(() => module.WalletDemoPage));
    } else setDemoPage(null);
  }, [previewMode]);
  if (import.meta.env.DEV && previewMode) return DemoPage ? <DemoPage /> : <div className="page-loading">Loading wallet preview…</div>;
  return <WalletLivePage />;
}

export function AddFundsPage() {
  // Phase 4A: deposits remain demo-only and unchanged (no live mutations). Keep existing DEV preview demo behavior.
  const { previewMode } = useAuth();
  const [DemoPage, setDemoPage] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV && previewMode) {
      void import('./WalletDemoPage').then(module => setDemoPage(() => module.AddFundsDemoPage));
    } else {
      // Preserve existing demo-only page outside preview mode as before.
      void import('./WalletDemoPage').then(module => setDemoPage(() => module.AddFundsDemoPage));
    }
  }, [previewMode]);
  return DemoPage ? <DemoPage /> : <div className="page-loading">Loading deposits…</div>;
}
