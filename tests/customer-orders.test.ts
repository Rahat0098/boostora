import { describe, expect, it } from 'vitest';
import {
  buildCustomerCampaignViews,
  filterCustomerCampaignViews,
  filterOwnedRows,
  isMissingCampaignIdOrderColumnError,
  mapCustomerOrderStatus,
  toCustomerOrderView,
  type CustomerCampaignRow,
  type CustomerOrderRow,
} from '../src/lib/customer-orders.ts';

describe('customer order history projections', () => {
  it('maps DB order statuses to customer-safe UI statuses', () => {
    expect(mapCustomerOrderStatus('queued')).toBe('Pending');
    expect(mapCustomerOrderStatus('submitted')).toBe('Processing');
    expect(mapCustomerOrderStatus('in_progress')).toBe('Processing');
    expect(mapCustomerOrderStatus('completed')).toBe('Completed');
    expect(mapCustomerOrderStatus('partial')).toBe('Partial');
    expect(mapCustomerOrderStatus('canceled')).toBe('Canceled');
    expect(mapCustomerOrderStatus('failed')).toBe('Failed');
    expect(mapCustomerOrderStatus('on_hold')).toBe('Pending');
    expect(mapCustomerOrderStatus('something-new')).toBe('Pending');
  });

  it('keeps only customer-safe fields in projected order views', () => {
    const row: CustomerOrderRow = {
      id: 'order-1',
      customer_id: 'cust-1',
      campaign_id: 'camp-1',
      service_name_snapshot: 'Instagram Followers',
      target: 'https://instagram.com/example',
      quantity: 1000,
      charged_amount_minor: 240,
      currency: 'USD',
      status: 'submitted',
      provider_start_count: 100,
      provider_remains: 900,
      created_at: '2026-12-10T10:00:00.000Z',
      updated_at: '2026-12-10T10:05:00.000Z',
    };

    const view = toCustomerOrderView(row);
    const serialized = JSON.stringify(view).toLowerCase();
    expect(view.status).toBe('Processing');
    expect(view.campaignId).toBe('camp-1');
    expect(serialized).not.toContain('provider_connection');
    expect(serialized).not.toContain('external_service_id');
    expect(serialized).not.toContain('provider_cost');
    expect(serialized).not.toContain('secret');
  });

  it('groups orders by campaign and includes legacy non-campaign orders without mixing campaigns', () => {
    const campaigns: CustomerCampaignRow[] = [
      { id: 'camp-a', customer_id: 'cust-1', reel_url: 'https://instagram.com/reel/a', profile_url: null, currency: 'USD', charged_amount_minor: 500, created_at: '2026-12-10T10:00:00.000Z' },
      { id: 'camp-b', customer_id: 'cust-1', reel_url: null, profile_url: 'https://instagram.com/profile_b', currency: 'USD', charged_amount_minor: 300, created_at: '2026-12-09T10:00:00.000Z' },
    ];
    const orders: CustomerOrderRow[] = [
      { id: 'o-1', customer_id: 'cust-1', campaign_id: 'camp-a', service_name_snapshot: 'Likes', target: 'https://instagram.com/reel/a', quantity: 100, charged_amount_minor: 200, currency: 'USD', status: 'queued', provider_start_count: null, provider_remains: null, created_at: '2026-12-10T10:00:00.000Z', updated_at: '2026-12-10T10:00:00.000Z' },
      { id: 'o-2', customer_id: 'cust-1', campaign_id: 'camp-a', service_name_snapshot: 'Views', target: 'https://instagram.com/reel/a', quantity: 1000, charged_amount_minor: 300, currency: 'USD', status: 'submitted', provider_start_count: null, provider_remains: null, created_at: '2026-12-10T10:00:00.000Z', updated_at: '2026-12-10T10:00:00.000Z' },
      { id: 'o-3', customer_id: 'cust-1', campaign_id: 'camp-b', service_name_snapshot: 'Followers', target: 'https://instagram.com/profile_b', quantity: 100, charged_amount_minor: 300, currency: 'USD', status: 'completed', provider_start_count: null, provider_remains: null, created_at: '2026-12-09T10:00:00.000Z', updated_at: '2026-12-09T10:00:00.000Z' },
      { id: 'o-legacy', customer_id: 'cust-1', campaign_id: null, service_name_snapshot: 'Legacy Order', target: 'https://instagram.com/legacy', quantity: 50, charged_amount_minor: 99, currency: 'USD', status: 'completed', provider_start_count: null, provider_remains: null, created_at: '2026-12-08T10:00:00.000Z', updated_at: '2026-12-08T10:00:00.000Z' },
    ];

    const views = buildCustomerCampaignViews(campaigns, orders);
    expect(views.map(v => v.id)).toEqual(['camp-a', 'camp-b', 'order-o-legacy']);
    expect(views[0].orders.map(o => o.service)).toEqual(['Likes', 'Views']);
    expect(views[1].orders).toHaveLength(1);
    expect(views[2].orders[0].id).toBe('o-legacy');

    // ownership boundary is enforced by DB/RLS; helper must not invent cross-campaign merges
    expect(views.find(v => v.id === 'camp-b')?.orders.some(o => o.campaignId === 'camp-a')).toBe(false);
  });

  it('keeps campaigns and orders separate when campaign linkage is unavailable (no heuristic linking)', () => {
    const campaigns: CustomerCampaignRow[] = [
      { id: 'camp-a', customer_id: 'cust-1', reel_url: 'https://instagram.com/reel/a', profile_url: null, currency: 'USD', charged_amount_minor: 500, created_at: '2026-12-10T10:00:00.000Z' },
    ];
    const orders: CustomerOrderRow[] = [
      // Same target/date/quantity as campaign would be tempting heuristics; must NOT be linked.
      { id: 'o-1', customer_id: 'cust-1', campaign_id: null, service_name_snapshot: 'Likes', target: 'https://instagram.com/reel/a', quantity: 500, charged_amount_minor: 500, currency: 'USD', status: 'queued', provider_start_count: null, provider_remains: null, created_at: '2026-12-10T10:00:00.000Z', updated_at: '2026-12-10T10:00:00.000Z' },
    ];

    const views = buildCustomerCampaignViews(campaigns, orders, { linkageUnavailable: true });
    const campaign = views.find(v => v.id === 'camp-a');
    const order = views.find(v => v.id === 'order-o-1');
    expect(campaign?.orders).toEqual([]);
    expect(order?.orders.map(o => o.id)).toEqual(['o-1']);
    expect(order?.orders[0].campaignId).toBeNull();
  });

  it('filters owned rows by authenticated customer id (defense-in-depth; RLS is primary)', () => {
    const rows = [
      { customer_id: 'cust-1', id: 'a' },
      { customer_id: 'cust-2', id: 'b' },
      { customer_id: 'cust-1', id: 'c' },
    ];
    expect(filterOwnedRows(rows, 'cust-1').map(r => r.id)).toEqual(['a', 'c']);
    expect(filterOwnedRows(rows, 'cust-2').map(r => r.id)).toEqual(['b']);
  });

  it('filters by query and customer-visible status', () => {
    const campaigns: CustomerCampaignRow[] = [
      { id: 'camp-a', customer_id: 'cust-1', reel_url: 'https://instagram.com/reel/a', profile_url: null, currency: 'USD', charged_amount_minor: 500, created_at: '2026-12-10T10:00:00.000Z' },
    ];
    const orders: CustomerOrderRow[] = [
      { id: 'o-1', customer_id: 'cust-1', campaign_id: 'camp-a', service_name_snapshot: 'Likes', target: 'https://instagram.com/reel/a', quantity: 100, charged_amount_minor: 500, currency: 'USD', status: 'failed', provider_start_count: null, provider_remains: null, created_at: '2026-12-10T10:00:00.000Z', updated_at: '2026-12-10T10:00:00.000Z' },
    ];
    const views = buildCustomerCampaignViews(campaigns, orders);
    expect(filterCustomerCampaignViews(views, 'likes', 'All')).toHaveLength(1);
    expect(filterCustomerCampaignViews(views, 'missing', 'All')).toHaveLength(0);
    expect(filterCustomerCampaignViews(views, '', 'Failed')).toHaveLength(1);
    expect(filterCustomerCampaignViews(views, '', 'Completed')).toHaveLength(0);
  });

  it('detects only expected missing-campaign_id column/permission errors for fallback', () => {
    expect(isMissingCampaignIdOrderColumnError('column orders.campaign_id does not exist')).toBe(true);
    expect(isMissingCampaignIdOrderColumnError("Could not find the 'campaign_id' column of 'orders' in the schema cache")).toBe(true);
    expect(isMissingCampaignIdOrderColumnError('permission denied for column campaign_id on table orders')).toBe(true);

    // Unrelated errors must NOT trigger fallback.
    expect(isMissingCampaignIdOrderColumnError('permission denied for table orders')).toBe(false);
    expect(isMissingCampaignIdOrderColumnError('JWT expired')).toBe(false);
    expect(isMissingCampaignIdOrderColumnError('column orders.target does not exist')).toBe(false);
    expect(isMissingCampaignIdOrderColumnError('new row violates row-level security policy for table "orders"')).toBe(false);
  });
});
