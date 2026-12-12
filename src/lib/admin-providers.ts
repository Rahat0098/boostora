export type ProviderType = 'SMM Reseller API' | 'Custom REST API' | 'Demo Adapter';
export type ProviderApiFormat = 'Unverified' | 'JSON' | 'Form URL Encoded' | 'XML';
export type ProviderAuthenticationMethod = 'API key parameter' | 'Bearer token' | 'Basic authentication' | 'None';
export type ProviderConnectionState = 'Connected' | 'Not tested' | 'Unavailable';
export type ProviderActivityKind = 'Created' | 'Updated' | 'Enabled' | 'Disabled' | 'Connection test' | 'Balance check';

export interface AdminProviderConfiguration {
  name: string;
  endpoint: string;
  providerType: ProviderType;
  apiFormat: ProviderApiFormat;
  authenticationMethod: ProviderAuthenticationMethod;
  secretReferenceName: string;
}

export interface ProviderActivity {
  id: string;
  kind: ProviderActivityKind;
  createdAt: string;
  actor: string;
  detail: string;
  demo: true;
}

export interface AdminProvider extends AdminProviderConfiguration {
  id: string;
  connectionState: ProviderConnectionState;
  lastCheckedAt: string | null;
  lastKnownBalance: number | null;
  currency: 'USD';
  enabled: boolean;
  updatedAt: string;
  activity: ProviderActivity[];
}

export interface ProviderFilters { query?: string; status?: 'All' | 'Enabled' | 'Disabled' | 'Connected' | 'Needs setup'; page?: number; pageSize?: number }
export interface ProviderPage { items: AdminProvider[]; total: number; page: number; pageSize: number; pageCount: number }
export interface SimulatedProviderResult { success: boolean; message: string; checkedAt: string; simulated: true }

/** No secret value or external credential is accepted by this service contract. */
export interface AdminProviderService {
  listProviders(filters?: ProviderFilters): ProviderPage;
  getProvider(id: string): AdminProvider | undefined;
  createProvider(configuration: AdminProviderConfiguration): AdminProvider;
  updateProvider(id: string, configuration: AdminProviderConfiguration): AdminProvider;
  setEnabled(id: string, enabled: boolean): AdminProvider;
  testConnection(id: string): SimulatedProviderResult;
  checkBalance(id: string): { result: SimulatedProviderResult; balance: number | null; currency: 'USD' };
}

function activity(id: string, kind: ProviderActivityKind, detail: string, createdAt = 'Dec 10, 2026 · 9:00 AM'): ProviderActivity {
  return { id, kind, createdAt, actor: 'Jordan Davis · Demo Admin', detail, demo: true };
}
function sampleProvider(id: string, configuration: AdminProviderConfiguration, enabled: boolean, connectionState: ProviderConnectionState, checked: string | null, balance: number | null, detail: string): AdminProvider {
  return { ...configuration, id, enabled, connectionState, lastCheckedAt: checked, lastKnownBalance: balance, currency: 'USD', updatedAt: checked ?? 'Nov 20, 2026', activity: [activity(`${id}-activity-1`, connectionState === 'Connected' ? 'Connection test' : 'Created', detail, checked ?? 'Nov 20, 2026')] };
}

const sampleProviders: AdminProvider[] = [
  sampleProvider('provider-smmsun-demo', { name: 'SMMSun', endpoint: 'https://my.smmsun.com/api/v2', providerType: 'SMM Reseller API', apiFormat: 'Unverified', authenticationMethod: 'API key parameter', secretReferenceName: 'SMMSUN_API_KEY' }, true, 'Not tested', null, null, 'SMMSun endpoint recorded from the supplied API contract; request encoding and credentials are not configured.'),
  sampleProvider('provider-northstar-demo', { name: 'Northstar Panel', endpoint: 'https://northstar.example.test/api', providerType: 'Custom REST API', apiFormat: 'Form URL Encoded', authenticationMethod: 'Bearer token', secretReferenceName: 'NORTHSTAR_PROVIDER_TOKEN' }, true, 'Not tested', null, null, 'Sample provider created; no connection has been attempted.'),
  sampleProvider('provider-cloud-demo', { name: 'CloudSocial Demo', endpoint: 'https://cloudsocial.example.test/v1', providerType: 'Demo Adapter', apiFormat: 'JSON', authenticationMethod: 'None', secretReferenceName: 'CLOUDSOCIAL_API_SECRET' }, false, 'Not tested', null, null, 'Development adapter only; no external provider exists.'),
];

function clone(provider: AdminProvider): AdminProvider { return { ...provider, activity: provider.activity.map(item => ({ ...item })) }; }
function nowLabel(): string { return new Date().toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }
function addActivity(provider: AdminProvider, kind: ProviderActivityKind, detail: string): string { const createdAt = nowLabel(); provider.activity.unshift(activity(`${provider.id}-activity-${Date.now()}`, kind, detail, createdAt)); provider.updatedAt = createdAt; return createdAt; }
function validateConfiguration(value: AdminProviderConfiguration): void {
  if (!value.name.trim()) throw new Error('Provider name is required.');
  let endpoint: URL;
  try { endpoint = new URL(value.endpoint); } catch { throw new Error('Enter a valid HTTPS API endpoint.'); }
  if (endpoint.protocol !== 'https:') throw new Error('Provider endpoint must use HTTPS.');
  if (!/^[A-Z][A-Z0-9_]{2,63}$/.test(value.secretReferenceName.trim())) throw new Error('Use an uppercase environment-style secret reference name, not a key value.');
}

/** Development-only adapter. Tests and balance checks are fixed simulated responses, never network calls. */
export class DevelopmentAdminProviderAdapter implements AdminProviderService {
  private records = sampleProviders.map(clone);
  listProviders(filters: ProviderFilters = {}): ProviderPage {
    const query = filters.query?.trim().toLowerCase() ?? ''; const status = filters.status ?? 'All'; const pageSize = Math.max(1, filters.pageSize ?? 6);
    const matches = this.records.filter(provider => (!query || [provider.name, provider.endpoint, provider.providerType].some(value => value.toLowerCase().includes(query))) && (status === 'All' || (status === 'Enabled' && provider.enabled) || (status === 'Disabled' && !provider.enabled) || (status === 'Connected' && provider.connectionState === 'Connected') || (status === 'Needs setup' && provider.connectionState !== 'Connected')));
    const pageCount = Math.max(1, Math.ceil(matches.length / pageSize)); const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);
    return { items: matches.slice((page - 1) * pageSize, page * pageSize).map(clone), total: matches.length, page, pageSize, pageCount };
  }
  getProvider(id: string): AdminProvider | undefined { const provider = this.records.find(item => item.id === id); return provider ? clone(provider) : undefined; }
  createProvider(configuration: AdminProviderConfiguration): AdminProvider {
    validateConfiguration(configuration);
    if (this.records.some(provider => provider.name.toLowerCase() === configuration.name.trim().toLowerCase())) throw new Error('A provider with that name already exists.');
    const id = `provider-demo-${Date.now()}`; const now = nowLabel();
    const provider: AdminProvider = { ...configuration, name: configuration.name.trim(), endpoint: configuration.endpoint.trim(), secretReferenceName: configuration.secretReferenceName.trim(), id, connectionState: 'Not tested', lastCheckedAt: null, lastKnownBalance: null, currency: 'USD', enabled: false, updatedAt: now, activity: [activity(`${id}-created`, 'Created', 'Provider configuration created in demo memory only.', now)] };
    this.records.unshift(provider); return clone(provider);
  }
  updateProvider(id: string, configuration: AdminProviderConfiguration): AdminProvider {
    validateConfiguration(configuration); const provider = this.find(id);
    if (this.records.some(item => item.id !== id && item.name.toLowerCase() === configuration.name.trim().toLowerCase())) throw new Error('A provider with that name already exists.');
    provider.name = configuration.name.trim(); provider.endpoint = configuration.endpoint.trim(); provider.providerType = configuration.providerType; provider.apiFormat = configuration.apiFormat; provider.authenticationMethod = configuration.authenticationMethod; provider.secretReferenceName = configuration.secretReferenceName.trim();
    addActivity(provider, 'Updated', 'Configuration fields updated in demo memory only.'); return clone(provider);
  }
  setEnabled(id: string, enabled: boolean): AdminProvider {
    const provider = this.find(id); provider.enabled = enabled; addActivity(provider, enabled ? 'Enabled' : 'Disabled', `Provider marked ${enabled ? 'enabled' : 'disabled'} in demo memory only.`); return clone(provider);
  }
  testConnection(id: string): SimulatedProviderResult {
    const provider = this.find(id); const checkedAt = nowLabel();
    addActivity(provider, 'Connection test', 'No connection test was performed. Live server configuration is unavailable in this development adapter.');
    return { success: false, message: 'No connection test was performed. Configure the server-side provider function first.', checkedAt, simulated: true };
  }
  checkBalance(id: string): { result: SimulatedProviderResult; balance: number | null; currency: 'USD' } {
    const provider = this.find(id); const checkedAt = nowLabel();
    addActivity(provider, 'Balance check', 'No balance request was performed. Live server configuration is unavailable in this development adapter.');
    return { result: { success: false, message: 'No balance request was performed. Configure the server-side provider function first.', checkedAt, simulated: true }, balance: null, currency: 'USD' };
  }
  private find(id: string): AdminProvider { const provider = this.records.find(item => item.id === id); if (!provider) throw new Error('Sample provider was not found.'); return provider; }
}

export const adminProviderService: AdminProviderService = new DevelopmentAdminProviderAdapter();
