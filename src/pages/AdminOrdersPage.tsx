import { useEffect, useState, type ComponentType } from 'react';
import { useAuth } from '../lib/auth-context';
import AdminOrdersLivePage from './AdminOrdersLivePage';

export default function AdminOrdersPage() {
  const { previewMode } = useAuth();
  const [DemoPage, setDemoPage] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV && previewMode) {
      void import('./AdminOrdersDemoPage').then(module => setDemoPage(() => module.default));
    } else setDemoPage(null);
  }, [previewMode]);
  if (import.meta.env.DEV && previewMode) return DemoPage ? <DemoPage /> : <div className="page-loading">Loading orders preview…</div>;
  return <AdminOrdersLivePage />;
}
