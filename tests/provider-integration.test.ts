import { describe, expect, it } from 'vitest';
import { createCampaignRunPlan } from '../src/lib/order-scheduling.ts';
import { adminServiceManagement } from '../src/lib/admin-service-management.ts';
import { SmmsunAdapter } from '../supabase/functions/_shared/smmsun.ts';

function assert(condition: unknown, message = 'Assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}
function equal(actual: unknown, expected: unknown, message = 'Values differ') {
  if (actual !== expected) throw new Error(`${message}: expected ${String(expected)}, received ${String(actual)}`);
}
function throws(callback: () => unknown, match?: RegExp) {
  try {
    callback();
  } catch (error) {
    if (match && !(error instanceof Error && match.test(error.message))) throw error;
    return;
  }
  throw new Error('Expected operation to throw');
}

const status = { charge: '1.25', start_count: '50', status: 'In progress', remains: '50', currency: 'USD' };
const service = { service: '42', name: 'Reel views', type: 'Default', category: 'Instagram', rate: '0.12', min: '100', max: '50000', refill: 'unknown', cancel: 'unknown' };
let lastBody = '';
const fakeFetch: typeof fetch = async (_input, init) => {
  lastBody = String(init?.body ?? '');
  const action = new URLSearchParams(lastBody).get('action');
  const data = action === 'services' ? [service]
    : action === 'balance' ? { balance: '17.50', currency: 'USD' }
      : action === 'add' ? { order: 98765 }
        : action === 'status' ? (new URLSearchParams(lastBody).has('orders') ? Array.from({ length: new URLSearchParams(lastBody).get('orders')!.split(',').length }, () => status) : status) : {};
  return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
};

async function providerAdapterTests() {
  const adapter = new SmmsunAdapter({ apiKey: 'TEST_PROVIDER_API_KEY_PLACEHOLDER', requestFormat: 'form', fetcher: fakeFetch });
  const services = await adapter.listServices();
  equal(services.ok, true);
  if (services.ok) equal(services.data[0]?.service, '42');
  equal((await adapter.getBalance()).ok, true);
  const created = await adapter.addOrder({ service: '42', link: 'https://www.instagram.com/reel/abc/', quantity: 120 });
  equal(created.ok, true);
  if (created.ok) equal(String(created.data.order), '98765');
  equal(new URLSearchParams(lastBody).get('key'), 'TEST_PROVIDER_API_KEY_PLACEHOLDER');
  const checked = await adapter.getOrderStatus('98765');
  equal(checked.ok, true);
  const bulk = await adapter.getOrderStatuses(Array.from({ length: 100 }, (_, i) => String(i + 1)));
  equal(bulk.ok, true);
  throws(() => adapter.getOrderStatuses(Array.from({ length: 101 }, (_, i) => String(i + 1))), /1–100/);
  equal((await adapter.cancelOrder('98765')).ok, false, 'unverified cancel must not claim success');

  const unknownAdapter = new SmmsunAdapter({ apiKey: 'TEST_PROVIDER_API_KEY_PLACEHOLDER', requestFormat: 'form', fetcher: async () => new Response('<html>error</html>', { status: 200 }) });
  const unknown = await unknownAdapter.listServices();
  equal(unknown.ok, false);
  equal(JSON.stringify(unknown).includes('TEST_PROVIDER_API_KEY_PLACEHOLDER'), false);
  equal(JSON.stringify(unknown).includes('<html>'), false);
}

function schedulingTests() {
  const quantities = [100, 500, 1_000, 10_000];
  for (const quantity of quantities) {
    for (const minPerRun of [10, 25, 100]) {
      const maxPerRun = Math.max(minPerRun, Math.min(1_500, quantity));
      const minRuns = Math.ceil(quantity / maxPerRun);
      const maxRuns = Math.floor(quantity / minPerRun);
      if (minRuns > maxRuns) continue;
      for (const runs of [minRuns, Math.min(maxRuns, minRuns + 1), maxRuns]) {
        for (const variancePercent of [10, 30, 50]) {
          const plan = createCampaignRunPlan({ quantity, minOrder: quantity, maxOrder: quantity, minPerRun, maxPerRun, variancePercent, peakHoursBoost: false, deliveryTime: '24h', runMode: 'manual', manualRuns: runs });
          equal(plan.runs.reduce((sum, run) => sum + run.quantity, 0), quantity);
          assert(plan.runs.every(run => Number.isInteger(run.quantity) && run.quantity >= minPerRun && run.quantity <= maxPerRun));
        }
      }
      throws(() => createCampaignRunPlan({ quantity, minOrder: quantity, maxOrder: quantity, minPerRun, maxPerRun, variancePercent: 30, peakHoursBoost: false, deliveryTime: 'auto', runMode: 'manual', manualRuns: maxRuns + 1 }));
    }
  }
  throws(() => createCampaignRunPlan({ quantity: 100, minOrder: 100, maxOrder: 100, minPerRun: 60, maxPerRun: 70, variancePercent: 25, peakHoursBoost: false, deliveryTime: 'auto', runMode: 'auto', manualRuns: 1 }), /cannot be split/);
}

function customerProjectionTests() {
  const rows = adminServiceManagement.listCustomerOrderServices('Instagram');
  assert(rows.length > 0);
  for (const row of rows) {
    const serialized = JSON.stringify(row).toLowerCase();
    equal(serialized.includes('provider'), false);
    equal(serialized.includes('cost'), false);
    equal(serialized.includes('smmsun-demo-'), false);
  }
}

describe('provider integration (mocked)', () => {
  it('handles SMMSun adapter responses safely without real API calls', async () => {
    await providerAdapterTests();
  });

  it('allocates campaign runs within limits and preserves total quantity', () => {
    schedulingTests();
  });

  it('keeps customer service projections free of provider/cost fields', () => {
    customerProjectionTests();
    // sanity check: test actually exercised the projection
    expect(adminServiceManagement.listCustomerOrderServices('Instagram').length).toBeGreaterThan(0);
  });
});

