export type ApiKeyStatus = 'Active' | 'Revoked' | 'Expired';

export interface ApiKeyMetadata {
  id: string;
  name: string;
  maskedKey: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  status: ApiKeyStatus;
  requestCount: number;
}

export interface ApiUsageSummary {
  totalRequests: number;
  last24Hours: number;
  successRate: number;
  lastUsedAt: string;
}

export interface CreateApiKeyInput { name: string; expiresAt?: string }
export interface CreatedApiKey { id: string; name: string; tokenOnce: string; warning: string }

export interface ApiManagementService {
  listKeys(): Promise<ApiKeyMetadata[]>;
  getUsage(): ApiUsageSummary;
  createKey(input: CreateApiKeyInput): Promise<CreatedApiKey>;
  revokeKey(id: string): Promise<void>;
}

interface StoredApiKeyRecord extends ApiKeyMetadata {
  /** SHA-256 digest only. The adapter never retains a key's plaintext token. */
  keyHash: string;
  revokedAt: string | null;
}

function bytesToHex(bytes: Uint8Array): string { return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''); }

async function sha256(value: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Secure key hashing is unavailable in this browser context.');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(digest));
}

function generatePreviewToken(): string {
  if (!globalThis.crypto?.getRandomValues) throw new Error('Secure random generation is unavailable in this browser context.');
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(24));
  return `bst_demo_${bytesToHex(bytes)}`;
}

function statusOf(record: StoredApiKeyRecord): ApiKeyStatus {
  if (record.revokedAt) return 'Revoked';
  if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) return 'Expired';
  return 'Active';
}

/** Development-only adapter. Generated demo tokens do not authenticate requests. */
export class DevelopmentApiManagementAdapter implements ApiManagementService {
  private records: StoredApiKeyRecord[] = [];
  private readonly ready: Promise<void>;

  constructor() { this.ready = this.seed(); }

  private async seed(): Promise<void> {
    const fixtures = [
      { id: 'key-demo-01', name: 'Analytics dashboard', createdAt: 'Nov 12, 2026', lastUsedAt: 'Today, 9:42 AM', expiresAt: null, requestCount: 2841, label: 'fixture-record-001' },
      { id: 'key-demo-02', name: 'Staging integration', createdAt: 'Oct 24, 2026', lastUsedAt: 'Dec 07, 2026', expiresAt: '2027-01-31', requestCount: 1980, label: 'fixture-record-002' },
      { id: 'key-demo-03', name: 'Old reporting key', createdAt: 'Sep 02, 2026', lastUsedAt: 'Nov 16, 2026', expiresAt: null, requestCount: 0, label: 'fixture-record-003', revokedAt: 'Nov 20, 2026' },
    ];
    this.records = await Promise.all(fixtures.map(async fixture => ({
      id: fixture.id, name: fixture.name, maskedKey: `bst_demo_••••••••${fixture.id.slice(-2)}`, createdAt: fixture.createdAt,
      lastUsedAt: fixture.lastUsedAt, expiresAt: fixture.expiresAt, status: fixture.revokedAt ? 'Revoked' as const : 'Active' as const,
      requestCount: fixture.requestCount, keyHash: await sha256(`development-fixture:${fixture.label}`), revokedAt: fixture.revokedAt ?? null,
    })));
  }

  async listKeys(): Promise<ApiKeyMetadata[]> {
    await this.ready;
    return this.records.map(record => ({ ...record, status: statusOf(record) })).map(({ keyHash: _hash, revokedAt: _revoked, ...publicRecord }) => publicRecord);
  }

  getUsage(): ApiUsageSummary {
    return { totalRequests: 4821, last24Hours: 318, successRate: 98.8, lastUsedAt: 'Today, 9:42 AM' };
  }

  async createKey(input: CreateApiKeyInput): Promise<CreatedApiKey> {
    await this.ready;
    const name = input.name.trim();
    if (!name) throw new Error('Enter a name for this key.');
    if (input.expiresAt && new Date(input.expiresAt).getTime() <= Date.now()) throw new Error('Expiry must be a future date.');
    const tokenOnce = generatePreviewToken();
    const keyHash = await sha256(tokenOnce);
    const id = `key-preview-${Date.now()}`;
    this.records.unshift({
      id, name, maskedKey: `${tokenOnce.slice(0, 13)}••••${tokenOnce.slice(-4)}`, createdAt: 'Just now · Demo',
      lastUsedAt: null, expiresAt: input.expiresAt || null, status: 'Active', requestCount: 0, keyHash, revokedAt: null,
    });
    return { id, name, tokenOnce, warning: 'Demo token only. It is not a real API credential and cannot authenticate requests.' };
  }

  async revokeKey(id: string): Promise<void> {
    await this.ready;
    const record = this.records.find(item => item.id === id);
    if (!record) throw new Error('API key was not found.');
    if (record.revokedAt) return;
    record.revokedAt = new Date().toISOString();
    record.status = 'Revoked';
  }
}

export const apiManagementService: ApiManagementService = new DevelopmentApiManagementAdapter();
