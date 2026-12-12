import { DEVELOPMENT_ORDER_LIMITS, getDevelopmentPlatform, getDevelopmentService } from './development-service-catalog';

export interface OrderEntryInput {
  platformId: string;
  serviceId: string;
  targetUrl: string;
  quantity: number;
}

export interface OrderEntryValidation {
  valid: boolean;
  errors: { field: 'platform' | 'service' | 'targetUrl' | 'quantity'; message: string }[];
}

export function validateTargetUrl(platformId: string, targetUrl: string): string | undefined {
  const platform = getDevelopmentPlatform(platformId);
  if (!platform) return 'Select a supported platform.';
  let parsed: URL;
  try { parsed = new URL(targetUrl.trim()); }
  catch { return 'Enter a valid URL.'; }
  if (parsed.protocol !== 'https:') return 'Use a secure HTTPS URL.';
  const hostname = parsed.hostname.toLowerCase();
  if (!platform.domains.some(domain => hostname === domain || hostname.endsWith(`.${domain}`))) {
    return `Enter a public ${platform.name} URL.`;
  }
  return undefined;
}

export function validateInstagramReelUrl(targetUrl: string): string | undefined {
  const urlError = validateTargetUrl('instagram', targetUrl);
  if (urlError) return urlError;
  let parsed: URL;
  try { parsed = new URL(targetUrl.trim()); }
  catch { return 'Enter a valid Instagram Reel URL.'; }
  if (!/^\/reels?\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)) {
    return 'Enter an Instagram Reel URL such as https://www.instagram.com/reel/ABC123/.';
  }
  return undefined;
}

export function validateInstagramProfileUrl(targetUrl: string): string | undefined {
  const urlError = validateTargetUrl('instagram', targetUrl);
  if (urlError) return urlError;
  let parsed: URL;
  try { parsed = new URL(targetUrl.trim()); }
  catch { return 'Enter a valid Instagram profile URL.'; }
  const username = parsed.pathname.split('/').filter(Boolean);
  const reserved = new Set(['accounts', 'explore', 'p', 'reel', 'reels', 'stories', 'direct', 'about']);
  if (username.length !== 1 || !/^[A-Za-z0-9._]{1,30}$/.test(username[0]) || reserved.has(username[0].toLowerCase())) {
    return 'Enter an Instagram profile URL such as https://www.instagram.com/username/.';
  }
  return undefined;
}

export function validateOrderEntry(input: OrderEntryInput): OrderEntryValidation {
  const errors: OrderEntryValidation['errors'] = [];
  if (!getDevelopmentPlatform(input.platformId)) errors.push({ field: 'platform', message: 'Select a supported platform.' });
  if (!getDevelopmentService(input.platformId, input.serviceId)) errors.push({ field: 'service', message: 'Select a service for this platform.' });
  const urlError = validateTargetUrl(input.platformId, input.targetUrl);
  if (urlError) errors.push({ field: 'targetUrl', message: urlError });
  if (!Number.isInteger(input.quantity) || input.quantity < DEVELOPMENT_ORDER_LIMITS.min || input.quantity > DEVELOPMENT_ORDER_LIMITS.max) {
    errors.push({ field: 'quantity', message: `Quantity must be a whole number from ${DEVELOPMENT_ORDER_LIMITS.min.toLocaleString()} to ${DEVELOPMENT_ORDER_LIMITS.max.toLocaleString()}.` });
  }
  return { valid: errors.length === 0, errors };
}

export function estimateOrderPrice(platformId: string, serviceId: string, quantity: number): number {
  const service = getDevelopmentService(platformId, serviceId);
  if (!service || !Number.isFinite(quantity) || quantity <= 0) return 0;
  return (quantity / 1000) * service.pricePerThousand;
}
