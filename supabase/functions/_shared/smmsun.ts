/**
 * Server-only SMMSun adapter. Never import this module from `src/`.
 * The endpoint and documented fields are supplied by the Boostora integration
 * contract. Request encoding remains explicit configuration because the
 * available documentation only confirms POST + JSON responses.
 */
export type RequestFormat = 'json' | 'form';
export interface SmmsunConfig {
  apiKey: string;
  requestFormat: RequestFormat;
  endpoint?: string;
  timeoutMs?: number;
  fetcher?: typeof fetch;
}

export interface ProviderDiagnostic {
  action: string;
  httpStatus?: number;
  contentType?: string;
  responseKind: 'json-object' | 'json-array' | 'invalid-json' | 'empty' | 'http-error';
}
export type ProviderResult<T> = { ok: true; data: T; diagnostic: ProviderDiagnostic } | { ok: false; code: 'http_error' | 'invalid_json' | 'unknown_response' | 'timeout' | 'network_error'; diagnostic: ProviderDiagnostic };

export interface SmmsunService {
  service: string | number;
  name: string;
  type: string;
  category: string;
  rate: string | number;
  min: string | number;
  max: string | number;
  refill: unknown;
  cancel: unknown;
}
export interface SmmsunBalance { balance: string | number; currency: string }
export interface SmmsunOrderStatus {
  charge: string | number;
  start_count: string | number;
  status: string;
  remains: string | number;
  currency: string;
}
export interface SmmsunCreatedOrder { order: string | number }

const DEFAULT_ENDPOINT = 'https://my.smmsun.com/api/v2';
const BULK_LIMIT = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function hasFields(value: unknown, fields: string[]): value is Record<string, unknown> {
  return isRecord(value) && fields.every(field => field in value);
}
function diagnostic(action: string, responseKind: ProviderDiagnostic['responseKind'], response?: Response): ProviderDiagnostic {
  return {
    action,
    responseKind,
    ...(response ? { httpStatus: response.status, contentType: response.headers.get('content-type') ?? undefined } : {}),
  };
}

async function request<T>(config: SmmsunConfig, action: string, fields: Record<string, string>, validate: (value: unknown) => value is T): Promise<ProviderResult<T>> {
  const endpoint = config.endpoint ?? DEFAULT_ENDPOINT;
  let parsedEndpoint: URL;
  try { parsedEndpoint = new URL(endpoint); } catch { throw new Error('Invalid provider endpoint configuration.'); }
  if (parsedEndpoint.protocol !== 'https:' || parsedEndpoint.hostname !== 'my.smmsun.com' || parsedEndpoint.pathname !== '/api/v2') {
    throw new Error('SMMSun endpoint must be https://my.smmsun.com/api/v2.');
  }
  if (!config.apiKey.trim()) throw new Error('SMMSun server-side API key is not configured.');

  const params = { key: config.apiKey, action, ...fields };
  const headers = new Headers({ accept: 'application/json' });
  let body: string;
  if (config.requestFormat === 'json') {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(params);
  } else {
    headers.set('content-type', 'application/x-www-form-urlencoded');
    body = new URLSearchParams(params).toString();
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(1_000, Math.min(config.timeoutMs ?? 15_000, 60_000)));
  let response: Response;
  try {
    response = await (config.fetcher ?? fetch)(endpoint, { method: 'POST', headers, body, signal: controller.signal, redirect: 'error' });
  } catch (error) {
    clearTimeout(timeout);
    const timedOut = error instanceof DOMException && error.name === 'AbortError';
    return { ok: false, code: timedOut ? 'timeout' : 'network_error', diagnostic: diagnostic(action, 'empty') };
  }
  clearTimeout(timeout);
  const contentType = response.headers.get('content-type') ?? undefined;
  const text = await response.text();
  let value: unknown;
  try { value = JSON.parse(text); } catch {
    return { ok: false, code: 'invalid_json', diagnostic: { ...diagnostic(action, text.trim() ? 'invalid-json' : 'empty', response), contentType } };
  }
  if (!response.ok) return { ok: false, code: 'http_error', diagnostic: diagnostic(action, 'http-error', response) };
  if (!validate(value)) {
    return { ok: false, code: 'unknown_response', diagnostic: diagnostic(action, Array.isArray(value) ? 'json-array' : 'json-object', response) };
  }
  return { ok: true, data: value, diagnostic: diagnostic(action, Array.isArray(value) ? 'json-array' : 'json-object', response) };
}

function serviceList(value: unknown): value is SmmsunService[] {
  return Array.isArray(value) && value.every(row => hasFields(row, ['service', 'name', 'type', 'category', 'rate', 'min', 'max', 'refill', 'cancel'])
    && (typeof row.service === 'string' || typeof row.service === 'number')
    && ['name', 'type', 'category'].every(key => typeof row[key] === 'string')
    && ['rate', 'min', 'max'].every(key => typeof row[key] === 'string' || typeof row[key] === 'number'));
}
function balance(value: unknown): value is SmmsunBalance { return hasFields(value, ['balance', 'currency']) && (typeof value.balance === 'string' || typeof value.balance === 'number') && typeof value.currency === 'string'; }
function createdOrder(value: unknown): value is SmmsunCreatedOrder { return hasFields(value, ['order']) && (typeof value.order === 'string' || typeof value.order === 'number'); }
function orderStatus(value: unknown): value is SmmsunOrderStatus { return hasFields(value, ['charge', 'start_count', 'status', 'remains', 'currency']) && ['charge', 'start_count', 'remains'].every(key => typeof value[key] === 'string' || typeof value[key] === 'number') && typeof value.status === 'string' && typeof value.currency === 'string'; }
function safeId(id: string): string { if (!id.trim() || id.length > 128 || /[\r\n,]/.test(id)) throw new Error('Provider order ID is invalid.'); return id.trim(); }

export class SmmsunAdapter {
  constructor(private readonly config: SmmsunConfig) {}

  listServices(): Promise<ProviderResult<SmmsunService[]>> { return request(this.config, 'services', {}, serviceList); }
  getBalance(): Promise<ProviderResult<SmmsunBalance>> { return request(this.config, 'balance', {}, balance); }

  addOrder(input: { service: string; link: string; quantity: number; runs?: number; interval?: number }): Promise<ProviderResult<SmmsunCreatedOrder>> {
    if (!input.service.trim() || !input.link.trim() || !Number.isSafeInteger(input.quantity) || input.quantity < 1) throw new Error('Order parameters are invalid.');
    if (input.runs !== undefined && (!Number.isSafeInteger(input.runs) || input.runs < 1)) throw new Error('Runs must be a positive integer.');
    if (input.interval !== undefined && (!Number.isSafeInteger(input.interval) || input.interval < 1)) throw new Error('Interval must be a positive number of minutes.');
    return request(this.config, 'add', { service: input.service, link: input.link, quantity: String(input.quantity), ...(input.runs === undefined ? {} : { runs: String(input.runs) }), ...(input.interval === undefined ? {} : { interval: String(input.interval) }) }, createdOrder);
  }

  getOrderStatus(id: string): Promise<ProviderResult<SmmsunOrderStatus>> { return request(this.config, 'status', { order: safeId(id) }, orderStatus); }
  getOrderStatuses(ids: string[]): Promise<ProviderResult<SmmsunOrderStatus[]>> {
    if (ids.length < 1 || ids.length > BULK_LIMIT) throw new Error(`Bulk status checks require 1–${BULK_LIMIT} provider order IDs.`);
    const safeIds = ids.map(safeId);
    return request(this.config, 'status', { orders: safeIds.join(',') }, (value): value is SmmsunOrderStatus[] => Array.isArray(value) && value.every(orderStatus));
  }

  /**
   * Refill/cancel/refill_status response schemas and refill request parameter
   * details are not part of the verified contract. These methods deliberately
   * return a safe unknown result rather than guessing fields or claiming success.
   */
  async requestRefill(_id: string): Promise<ProviderResult<never>> { safeId(_id); return this.unverified('refill'); }
  async getRefillStatus(_id: string): Promise<ProviderResult<never>> { safeId(_id); return this.unverified('refill_status'); }
  async cancelOrder(_id: string): Promise<ProviderResult<never>> { safeId(_id); return this.unverified('cancel'); }
  async requestBulkOperation(action: 'refill' | 'cancel', ids: string[]): Promise<ProviderResult<never>> {
    if (ids.length < 1 || ids.length > BULK_LIMIT) throw new Error(`Bulk operation requires 1–${BULK_LIMIT} provider order IDs.`);
    ids.forEach(safeId);
    return this.unverified(action);
  }

  private async unverified(action: string): Promise<ProviderResult<never>> {
    return { ok: false, code: 'unknown_response', diagnostic: { action, responseKind: 'empty' } };
  }
}
