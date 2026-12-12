export type CustomerOrderStatus = 'Pending' | 'Processing' | 'Completed' | 'Partial' | 'Canceled' | 'Failed';

export interface CustomerCampaignRow {
  id: string;
  customer_id: string;
  reel_url: string | null;
  profile_url: string | null;
  currency: string;
  charged_amount_minor: number;
  created_at: string;
}

export interface CustomerOrderRow {
  id: string;
  customer_id: string;
  campaign_id?: string | null; // optional: not granted by base orders column grants; used when available
  service_name_snapshot: string;
  target: string;
  quantity: number;
  charged_amount_minor: number;
  currency: string;
  status: string;
  provider_start_count: number | null;
  provider_remains: number | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerOrderView {
  id: string;
  campaignId: string | null;
  service: string;
  targetUrl: string;
  quantity: number;
  chargedAmountMinor: number;
  currency: string;
  status: CustomerOrderStatus;
  rawStatus: string;
  createdAt: string;
  updatedAt: string;
  startCount: number | null;
  remains: number | null;
}

export interface CustomerCampaignView {
  id: string;
  reelUrl: string | null;
  profileUrl: string | null;
  currency: string;
  chargedAmountMinor: number;
  createdAt: string;
  orders: CustomerOrderView[];
  linkageUnavailable?: boolean;
}

const STATUS_MAP: Record<string, CustomerOrderStatus> = {
  queued: 'Pending',
  submitted: 'Processing',
  in_progress: 'Processing',
  completed: 'Completed',
  partial: 'Partial',
  canceled: 'Canceled',
  failed: 'Failed',
  on_hold: 'Pending',
};

export function mapCustomerOrderStatus(status: string): CustomerOrderStatus {
  return STATUS_MAP[status] ?? 'Pending';
}

export function formatMoneyMinor(amountMinor: number, currency: string): string {
  const value = amountMinor / 100;
  if (currency === 'USD') return `$${value.toFixed(2)}`;
  return `${value.toFixed(2)} ${currency}`;
}

export function toCustomerOrderView(row: CustomerOrderRow): CustomerOrderView {
  return {
    id: row.id,
    campaignId: row.campaign_id ?? null,
    service: row.service_name_snapshot,
    targetUrl: row.target,
    quantity: row.quantity,
    chargedAmountMinor: row.charged_amount_minor,
    currency: row.currency,
    status: mapCustomerOrderStatus(row.status),
    rawStatus: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    startCount: row.provider_start_count,
    remains: row.provider_remains,
  };
}

/** Groups owner-visible order rows by campaign. No provider/cost-internal fields are accepted. */
export function buildCustomerCampaignViews(campaigns: CustomerCampaignRow[], orders: CustomerOrderRow[], options?: { linkageUnavailable?: boolean }): CustomerCampaignView[] {
  const linkageUnavailable = options?.linkageUnavailable === true;
  const byCampaign = new Map<string, CustomerOrderView[]>();
  const loose: CustomerOrderView[] = [];
  for (const order of orders.map(toCustomerOrderView)) {
    // When campaign linkage is unavailable, never guess links from URL/date/quantity.
    if (!linkageUnavailable && order.campaignId) {
      const list = byCampaign.get(order.campaignId) ?? [];
      list.push(order);
      byCampaign.set(order.campaignId, list);
    } else {
      loose.push(order);
    }
  }
  const views: CustomerCampaignView[] = campaigns.map(campaign => ({
    id: campaign.id,
    reelUrl: campaign.reel_url,
    profileUrl: campaign.profile_url,
    currency: campaign.currency,
    chargedAmountMinor: campaign.charged_amount_minor,
    createdAt: campaign.created_at,
    orders: linkageUnavailable ? [] : (byCampaign.get(campaign.id) ?? []).sort((a, b) => a.service.localeCompare(b.service)),
    linkageUnavailable,
  }));
  // Include legacy/non-campaign orders (or all orders when linkage is unavailable) as standalone entries.
  for (const order of loose) {
    views.push({
      id: `order-${order.id}`,
      reelUrl: null,
      profileUrl: null,
      currency: order.currency,
      chargedAmountMinor: order.chargedAmountMinor,
      createdAt: order.createdAt,
      orders: [order],
      linkageUnavailable,
    });
  }
  return views.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
}

export function filterCustomerCampaignViews(views: CustomerCampaignView[], query: string, status: CustomerOrderStatus | 'All'): CustomerCampaignView[] {
  const needle = query.trim().toLowerCase();
  return views.filter(view => {
    const matchesStatus = status === 'All' || view.orders.some(order => order.status === status);
    const haystack = [view.id, view.reelUrl ?? '', view.profileUrl ?? '', ...view.orders.flatMap(order => [order.id, order.service, order.targetUrl, order.status])].join(' ').toLowerCase();
    const matchesQuery = !needle || haystack.includes(needle);
    return matchesStatus && matchesQuery;
  });
}

export function getCampaignPrimaryTarget(view: CustomerCampaignView): string {
  return view.reelUrl || view.profileUrl || view.orders[0]?.targetUrl || '—';
}

/** Defense-in-depth ownership filter. RLS is the primary control; this prevents accidental cross-user merges in UI state. */
export function filterOwnedRows<T extends { customer_id: string }>(rows: T[], customerId: string): T[] {
  return rows.filter(row => row.customer_id === customerId);
}

/**
 * Only treat the explicit campaign_id-column-missing/column-permission case as fallback-eligible.
 * Unrelated Supabase errors must remain visible.
 */
export function isMissingCampaignIdOrderColumnError(message: string): boolean {
  const normalized = message.toLowerCase();
  if (!normalized.includes('campaign_id')) return false;
  const mentionsMissingColumn =
    (normalized.includes('column') && (normalized.includes('does not exist') || normalized.includes('not found') || normalized.includes('could not find')))
    || normalized.includes('schema cache')
    || normalized.includes('permission denied for column');
  return mentionsMissingColumn;
}
