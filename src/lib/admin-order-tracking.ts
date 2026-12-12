export interface ProviderOrderRow {
  campaign_id: string | null;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  service_order_id: string;
  service_id: string;
  service_name_snapshot: string;
  run_id: string | null;
  run_number: number | null;
  provider_tracking_id: string | null;
  provider_service_mapping_id: string | null;
  provider_connection_id: string;
  provider_name: string;
  provider_service_id: string;
  external_provider_order_id: string | null;
  requested_quantity: number;
  submitted_quantity: number | null;
  target_url: string;
  submission_state: string;
  provider_status: string | null;
  provider_charge: number | null;
  remaining_quantity: number | null;
  start_count: number | null;
  provider_currency: string | null;
  submission_attempted_at: string | null;
  provider_accepted_at: string | null;
  last_status_synchronized_at: string | null;
  sanitized_error_code: string | null;
  sanitized_error_message: string | null;
}

export const ADMIN_ORDER_TRACKING_PAGE_SIZE = 20;
export const ADMIN_ORDER_TRACKING_SYNC_LIMIT = 100;

export function filterProviderOrderRows(rows: ProviderOrderRow[], query: string, submissionState: string): ProviderOrderRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter(row => (submissionState === 'all' || row.submission_state === submissionState)
    && (!needle || [row.campaign_id, row.service_order_id, row.run_id, row.provider_name, row.external_provider_order_id, row.target_url, row.customer_name, row.customer_email]
      .some(value => String(value ?? '').toLowerCase().includes(needle))));
}

export function paginateProviderOrderRows(rows: ProviderOrderRow[], page: number, pageSize = ADMIN_ORDER_TRACKING_PAGE_SIZE) {
  const safePageSize = Math.max(1, pageSize);
  const pageCount = Math.max(1, Math.ceil(rows.length / safePageSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const start = (currentPage - 1) * safePageSize;
  return { items: rows.slice(start, start + safePageSize), page: currentPage, pageCount, total: rows.length, pageSize: safePageSize };
}

export function getSyncTrackingIds(rows: ProviderOrderRow[]): string[] {
  return rows.map(row => row.provider_tracking_id).filter((id): id is string => Boolean(id));
}
