import { describe, expect, it } from 'vitest';
import {
  ADMIN_ORDER_TRACKING_SYNC_LIMIT,
  filterProviderOrderRows,
  getSyncTrackingIds,
  paginateProviderOrderRows,
  type ProviderOrderRow,
} from '../src/lib/admin-order-tracking.ts';

function row(overrides: Partial<ProviderOrderRow>): ProviderOrderRow {
  return {
    campaign_id: 'camp-1',
    customer_id: 'cust-1',
    customer_name: 'Alex Morgan',
    customer_email: 'alex@example.test',
    service_order_id: 'order-1',
    service_id: 'svc-1',
    service_name_snapshot: 'Instagram Followers',
    run_id: 'run-1',
    run_number: 1,
    provider_tracking_id: 'track-1',
    provider_service_mapping_id: 'map-1',
    provider_connection_id: 'conn-1',
    provider_name: 'SMMSun',
    provider_service_id: '42',
    external_provider_order_id: '98765',
    requested_quantity: 100,
    submitted_quantity: 100,
    target_url: 'https://instagram.com/example',
    submission_state: 'submitted',
    provider_status: 'In progress',
    provider_charge: 1.25,
    remaining_quantity: 50,
    start_count: 10,
    provider_currency: 'USD',
    submission_attempted_at: '2026-12-10T10:00:00.000Z',
    provider_accepted_at: '2026-12-10T10:00:05.000Z',
    last_status_synchronized_at: null,
    sanitized_error_code: null,
    sanitized_error_message: null,
    ...overrides,
  };
}

describe('admin order tracking helpers', () => {
  it('filters by submission state and search query across admin-visible fields', () => {
    const rows = [
      row({ service_order_id: 'order-1', submission_state: 'submitted', customer_email: 'alex@example.test' }),
      row({ service_order_id: 'order-2', submission_state: 'failed', customer_email: 'sam@example.test', external_provider_order_id: null, provider_name: 'Other', campaign_id: 'camp-2' }),
    ];

    expect(filterProviderOrderRows(rows, '', 'all')).toHaveLength(2);
    expect(filterProviderOrderRows(rows, '', 'failed').map(r => r.service_order_id)).toEqual(['order-2']);
    expect(filterProviderOrderRows(rows, 'alex@', 'all').map(r => r.service_order_id)).toEqual(['order-1']);
    expect(filterProviderOrderRows(rows, 'camp-2', 'all').map(r => r.service_order_id)).toEqual(['order-2']);
  });

  it('paginates deterministically and clamps page bounds', () => {
    const rows = Array.from({ length: 45 }, (_, i) => row({ service_order_id: `order-${i + 1}`, run_id: `run-${i + 1}` }));
    const page1 = paginateProviderOrderRows(rows, 1, 20);
    const page3 = paginateProviderOrderRows(rows, 3, 20);
    const clamped = paginateProviderOrderRows(rows, 99, 20);

    expect(page1.pageCount).toBe(3);
    expect(page1.items).toHaveLength(20);
    expect(page1.items[0].service_order_id).toBe('order-1');
    expect(page3.page).toBe(3);
    expect(page3.items).toHaveLength(5);
    expect(clamped.page).toBe(3);
    expect(clamped.items[0].service_order_id).toBe('order-41');
  });

  it('returns only present tracking IDs for status sync and respects the existing sync limit constant', () => {
    const rows = [
      row({ provider_tracking_id: 'track-1' }),
      row({ provider_tracking_id: null, run_id: 'run-2' }),
      row({ provider_tracking_id: 'track-3', run_id: 'run-3' }),
    ];

    expect(getSyncTrackingIds(rows)).toEqual(['track-1', 'track-3']);
    expect(ADMIN_ORDER_TRACKING_SYNC_LIMIT).toBe(100);
  });
});
