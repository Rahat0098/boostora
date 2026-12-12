import { useEffect, useState, type ComponentType } from 'react';
import { useAuth } from '../lib/auth-context';
import OrderHistoryLivePage from './OrderHistoryLivePage';

export default function OrderHistoryPage() {
  const { previewMode } = useAuth();
  const [DemoPage, setDemoPage] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV && previewMode) {
      void import('./OrderHistoryDemoPage').then(module => setDemoPage(() => module.default));
    } else setDemoPage(null);
  }, [previewMode]);
  if (import.meta.env.DEV && previewMode) return DemoPage ? <DemoPage /> : <div className="page-loading">Loading order preview…</div>;
  return <OrderHistoryLivePage />;
}
