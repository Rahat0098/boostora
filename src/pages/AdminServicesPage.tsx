import { useEffect, useState, type ComponentType } from 'react';
import { useAuth } from '../lib/auth-context';
import AdminServicesLivePage from './AdminServicesLivePage';

export default function AdminServicesPage() {
  const { previewMode } = useAuth();
  const [DemoPage, setDemoPage] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV && previewMode) {
      void import('./AdminServicesDemoPage').then(module => setDemoPage(() => module.default));
    } else setDemoPage(null);
  }, [previewMode]);
  if (import.meta.env.DEV && previewMode) return DemoPage ? <DemoPage /> : <div className="page-loading">Loading preview catalog…</div>;
  return <AdminServicesLivePage />;
}
