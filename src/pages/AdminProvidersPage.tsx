import { useEffect, useState, type ComponentType } from 'react';
import { useAuth } from '../lib/auth-context';
import AdminProvidersLivePage from './AdminProvidersLivePage';

export default function AdminProvidersPage() {
  const { previewMode } = useAuth();
  const [DemoPage, setDemoPage] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV && previewMode) {
      void import('./AdminProvidersDemoPage').then(module => setDemoPage(() => module.default));
    } else setDemoPage(null);
  }, [previewMode]);
  if (import.meta.env.DEV && previewMode) return DemoPage ? <DemoPage /> : <div className="page-loading">Loading provider preview…</div>;
  return <AdminProvidersLivePage />;
}
