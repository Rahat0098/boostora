import { adminProviderService } from './admin-providers';

export type ManagedServiceStatus = 'Active' | 'Inactive';
export type ManagedServiceCategory = 'Followers' | 'Likes' | 'Views' | 'Comments' | 'Shares' | 'Reposts' | 'Saves' | 'Subscribers';
export type ManagedDeliverySpeed = 'LOW' | 'MEDIUM' | 'HIGH';
export type ManagedServiceType = 'Standard' | 'Custom comments' | 'Targeted' | 'Drip-feed';
export type ProviderCapability = 'Confirmed' | 'Unsupported' | 'Unknown';

export interface DeliveryCapabilities {
  speeds: ManagedDeliverySpeed[];
  supportsScheduledRuns: boolean;
  supportsRefill: boolean;
  supportsCancellation: boolean;
}

/** Admin-only provider mapping. Never include this shape in a customer projection. */
export interface ProviderServiceMapping {
  id: string;
  providerId: string;
  providerName: string;
  providerServiceId: string;
  providerCostPerThousand: number;
  enabled: boolean;
  approved: boolean;
  primary: boolean;
  nativeDripFeed: ProviderCapability;
  minimumOrder: number;
  maximumOrder: number;
  minimumQuantityPerRun: number;
  maximumQuantityPerRun: number;
}

/** Admin-only service record. Do not pass this object to customer-facing code. */
export interface AdminManagedService {
  id: string;
  name: string;
  platform: string;
  category: ManagedServiceCategory;
  serviceType: ManagedServiceType;
  providerName: string;
  providerServiceId: string;
  providerCostPerThousand: number;
  providerMappings: ProviderServiceMapping[];
  customerPricePerThousand: number;
  minimumQuantity: number;
  maximumQuantity: number;
  status: ManagedServiceStatus;
  deliveryCapabilities: DeliveryCapabilities;
  createdAt: string;
  updatedAt: string;
}

/** Safe catalog projection. Contains no provider IDs, external service IDs, or costs. */
export interface CustomerCatalogPreview {
  id: string;
  name: string;
  platform: string;
  category: ManagedServiceCategory;
  serviceType: ManagedServiceType;
  customerPricePerThousand: number;
  minimumQuantity: number;
  maximumQuantity: number;
  minimumQuantityPerRun: number;
  maximumQuantityPerRun: number;
  refillSupported: boolean;
  cancellationSupported: boolean;
  deliverySpeeds: ManagedDeliverySpeed[];
  scheduledRunsSupported: boolean;
}

/** Customer order projection used by the campaign builder; mapping internals are excluded. */
export interface CustomerOrderService {
  id: string;
  name: string;
  platform: string;
  category: ManagedServiceCategory;
  customerPricePerThousand: number;
  minimumOrder: number;
  maximumOrder: number;
  minimumQuantityPerRun: number;
  maximumQuantityPerRun: number;
}

export interface AdminServiceFilters {
  query?: string;
  platform?: string | 'All';
  provider?: string | 'All';
  category?: ManagedServiceCategory | 'All';
  status?: ManagedServiceStatus | 'All';
  page?: number;
  pageSize?: number;
}

export interface AdminManagedServicePage { items: AdminManagedService[]; total: number; page: number; pageSize: number; pageCount: number }

export interface AdminServiceManagement {
  listServices(filters?: AdminServiceFilters): AdminManagedServicePage;
  getService(id: string): AdminManagedService | undefined;
  createService(input: Omit<AdminManagedService, 'id' | 'createdAt' | 'updatedAt'>): AdminManagedService;
  updateService(id: string, input: Omit<AdminManagedService, 'id' | 'createdAt' | 'updatedAt'>): AdminManagedService;
  setServiceStatus(id: string, status: ManagedServiceStatus): AdminManagedService;
  listCustomerCatalogPreview(filters?: Pick<AdminServiceFilters, 'platform' | 'category'>): CustomerCatalogPreview[];
  listCustomerOrderServices(platform?: string): CustomerOrderService[];
}

const demoSpeeds: ManagedDeliverySpeed[] = ['LOW', 'MEDIUM', 'HIGH'];
let mappingSequence = 0;
function createMapping(
  providerId: string,
  providerName: string,
  providerServiceId: string,
  providerCostPerThousand: number,
  limits: Pick<ProviderServiceMapping, 'minimumOrder' | 'maximumOrder' | 'minimumQuantityPerRun' | 'maximumQuantityPerRun'>,
  primary = false,
  enabled = true,
): ProviderServiceMapping {
  return { id: `MAP-DEMO-${++mappingSequence}`, providerId, providerName, providerServiceId, providerCostPerThousand, enabled, approved: true, primary, nativeDripFeed: 'Unknown', ...limits };
}

const igViewsLimits = { minimumOrder: 100, maximumOrder: 50_000, minimumQuantityPerRun: 25, maximumQuantityPerRun: 3_000 };
const igLikesLimits = { minimumOrder: 100, maximumOrder: 50_000, minimumQuantityPerRun: 20, maximumQuantityPerRun: 2_000 };
const igCommentsLimits = { minimumOrder: 100, maximumOrder: 2_000, minimumQuantityPerRun: 10, maximumQuantityPerRun: 300 };
const igSharesLimits = { minimumOrder: 100, maximumOrder: 50_000, minimumQuantityPerRun: 20, maximumQuantityPerRun: 2_500 };
const igRepostsLimits = { minimumOrder: 100, maximumOrder: 25_000, minimumQuantityPerRun: 20, maximumQuantityPerRun: 1_500 };
const igSavesLimits = { minimumOrder: 100, maximumOrder: 50_000, minimumQuantityPerRun: 20, maximumQuantityPerRun: 2_500 };
const igFollowersLimits = { minimumOrder: 100, maximumOrder: 50_000, minimumQuantityPerRun: 25, maximumQuantityPerRun: 5_000 };

function instagramMappings(code: string, cost: number, limits: typeof igViewsLimits): ProviderServiceMapping[] {
  return [
    createMapping('provider-smmsun-demo', 'SMMSun', `smmsun-demo-${code}`, cost, limits, true),
    createMapping('provider-northstar-demo', 'Northstar Panel', `northstar-demo-${code}`, cost * 1.12, limits, false, true),
  ];
}

function singleMapping(providerId: string, providerName: string, providerServiceId: string, cost: number, minimumOrder: number, maximumOrder: number, minRun: number, maxRun: number): ProviderServiceMapping[] {
  return [createMapping(providerId, providerName, providerServiceId, cost, { minimumOrder, maximumOrder, minimumQuantityPerRun: minRun, maximumQuantityPerRun: maxRun }, true)];
}

const sampleServices: AdminManagedService[] = [
  { id: 'SVC-IG-001', name: 'Instagram Followers · Standard', platform: 'Instagram', category: 'Followers', serviceType: 'Standard', providerName: 'SMMSun', providerServiceId: 'smmsun-demo-followers', providerCostPerThousand: 1.2, providerMappings: instagramMappings('followers', 1.2, igFollowersLimits), customerPricePerThousand: 2.4, minimumQuantity: 100, maximumQuantity: 50_000, status: 'Active', deliveryCapabilities: { speeds: demoSpeeds, supportsScheduledRuns: true, supportsRefill: true, supportsCancellation: true }, createdAt: 'Nov 20, 2026', updatedAt: 'Dec 09, 2026' },
  { id: 'SVC-IG-VIEWS', name: 'Instagram Reel Views · Standard', platform: 'Instagram', category: 'Views', serviceType: 'Standard', providerName: 'SMMSun', providerServiceId: 'smmsun-demo-views', providerCostPerThousand: 0.12, providerMappings: instagramMappings('views', 0.12, igViewsLimits), customerPricePerThousand: 0.24, minimumQuantity: 100, maximumQuantity: 50_000, status: 'Active', deliveryCapabilities: { speeds: demoSpeeds, supportsScheduledRuns: true, supportsRefill: false, supportsCancellation: true }, createdAt: 'Nov 20, 2026', updatedAt: 'Dec 10, 2026' },
  { id: 'SVC-IG-LIKES', name: 'Instagram Reel Likes · Standard', platform: 'Instagram', category: 'Likes', serviceType: 'Standard', providerName: 'SMMSun', providerServiceId: 'smmsun-demo-likes', providerCostPerThousand: 0.92, providerMappings: instagramMappings('likes', 0.92, igLikesLimits), customerPricePerThousand: 1.85, minimumQuantity: 100, maximumQuantity: 50_000, status: 'Active', deliveryCapabilities: { speeds: demoSpeeds, supportsScheduledRuns: true, supportsRefill: true, supportsCancellation: true }, createdAt: 'Nov 20, 2026', updatedAt: 'Dec 10, 2026' },
  { id: 'SVC-IG-021', name: 'Instagram Reel Comments · Custom', platform: 'Instagram', category: 'Comments', serviceType: 'Custom comments', providerName: 'SMMSun', providerServiceId: 'smmsun-demo-comments', providerCostPerThousand: 5.2, providerMappings: [createMapping('provider-smmsun-demo', 'SMMSun', 'smmsun-demo-comments', 5.2, igCommentsLimits, true), createMapping('provider-cloud-demo', 'CloudSocial Demo', 'cloud-demo-cc14', 5.6, igCommentsLimits, false, true)], customerPricePerThousand: 8.4, minimumQuantity: 100, maximumQuantity: 2_000, status: 'Active', deliveryCapabilities: { speeds: ['LOW', 'MEDIUM'], supportsScheduledRuns: true, supportsRefill: false, supportsCancellation: true }, createdAt: 'Nov 28, 2026', updatedAt: 'Dec 10, 2026' },
  { id: 'SVC-IG-SHARES', name: 'Instagram Reel Shares · Standard', platform: 'Instagram', category: 'Shares', serviceType: 'Standard', providerName: 'SMMSun', providerServiceId: 'smmsun-demo-shares', providerCostPerThousand: 1.05, providerMappings: instagramMappings('shares', 1.05, igSharesLimits), customerPricePerThousand: 2.1, minimumQuantity: 100, maximumQuantity: 50_000, status: 'Active', deliveryCapabilities: { speeds: demoSpeeds, supportsScheduledRuns: true, supportsRefill: false, supportsCancellation: true }, createdAt: 'Nov 28, 2026', updatedAt: 'Dec 10, 2026' },
  { id: 'SVC-IG-REPOSTS', name: 'Instagram Reel Reposts · Targeted', platform: 'Instagram', category: 'Reposts', serviceType: 'Targeted', providerName: 'SMMSun', providerServiceId: 'smmsun-demo-reposts', providerCostPerThousand: 2.4, providerMappings: instagramMappings('reposts', 2.4, igRepostsLimits), customerPricePerThousand: 4.8, minimumQuantity: 100, maximumQuantity: 25_000, status: 'Active', deliveryCapabilities: { speeds: demoSpeeds, supportsScheduledRuns: true, supportsRefill: false, supportsCancellation: true }, createdAt: 'Dec 01, 2026', updatedAt: 'Dec 10, 2026' },
  { id: 'SVC-IG-SAVES', name: 'Instagram Reel Saves · Standard', platform: 'Instagram', category: 'Saves', serviceType: 'Standard', providerName: 'SMMSun', providerServiceId: 'smmsun-demo-saves', providerCostPerThousand: 1.35, providerMappings: instagramMappings('saves', 1.35, igSavesLimits), customerPricePerThousand: 2.75, minimumQuantity: 100, maximumQuantity: 50_000, status: 'Active', deliveryCapabilities: { speeds: demoSpeeds, supportsScheduledRuns: true, supportsRefill: true, supportsCancellation: false }, createdAt: 'Dec 03, 2026', updatedAt: 'Dec 10, 2026' },
  { id: 'SVC-TT-004', name: 'TikTok Video Views · Fast', platform: 'TikTok', category: 'Views', serviceType: 'Standard', providerName: 'SMMSun', providerServiceId: 'smmsun-demo-208', providerCostPerThousand: 0.09, providerMappings: singleMapping('provider-smmsun-demo', 'SMMSun', 'smmsun-demo-208', 0.09, 500, 500_000, 100, 25_000), customerPricePerThousand: 0.18, minimumQuantity: 500, maximumQuantity: 500_000, status: 'Active', deliveryCapabilities: { speeds: ['MEDIUM', 'HIGH'], supportsScheduledRuns: true, supportsRefill: false, supportsCancellation: true }, createdAt: 'Nov 21, 2026', updatedAt: 'Dec 08, 2026' },
  { id: 'SVC-YT-009', name: 'YouTube Subscribers · Gradual', platform: 'YouTube', category: 'Subscribers', serviceType: 'Drip-feed', providerName: 'Northstar Panel', providerServiceId: 'northstar-demo-77', providerCostPerThousand: 11.5, providerMappings: singleMapping('provider-northstar-demo', 'Northstar Panel', 'northstar-demo-77', 11.5, 50, 10_000, 10, 1_000), customerPricePerThousand: 18, minimumQuantity: 50, maximumQuantity: 10_000, status: 'Active', deliveryCapabilities: { speeds: ['LOW', 'MEDIUM'], supportsScheduledRuns: true, supportsRefill: true, supportsCancellation: false }, createdAt: 'Nov 25, 2026', updatedAt: 'Dec 06, 2026' },
  { id: 'SVC-X-013', name: 'X Reposts · Targeted', platform: 'X', category: 'Reposts', serviceType: 'Targeted', providerName: 'SMMSun', providerServiceId: 'smmsun-demo-334', providerCostPerThousand: 1.45, providerMappings: singleMapping('provider-smmsun-demo', 'SMMSun', 'smmsun-demo-334', 1.45, 50, 25_000, 25, 2_500), customerPricePerThousand: 2.9, minimumQuantity: 50, maximumQuantity: 25_000, status: 'Active', deliveryCapabilities: { speeds: demoSpeeds, supportsScheduledRuns: true, supportsRefill: false, supportsCancellation: true }, createdAt: 'Dec 01, 2026', updatedAt: 'Dec 10, 2026' },
  { id: 'SVC-FB-008', name: 'Facebook Likes · Standard', platform: 'Facebook', category: 'Likes', serviceType: 'Standard', providerName: 'Northstar Panel', providerServiceId: 'northstar-demo-45', providerCostPerThousand: 0.75, providerMappings: singleMapping('provider-northstar-demo', 'Northstar Panel', 'northstar-demo-45', 0.75, 100, 100_000, 25, 5_000), customerPricePerThousand: 1.5, minimumQuantity: 100, maximumQuantity: 100_000, status: 'Active', deliveryCapabilities: { speeds: ['LOW', 'HIGH'], supportsScheduledRuns: false, supportsRefill: true, supportsCancellation: true }, createdAt: 'Dec 02, 2026', updatedAt: 'Dec 10, 2026' },
];

function cloneMapping(mapping: ProviderServiceMapping): ProviderServiceMapping { return { ...mapping }; }
function clone(service: AdminManagedService): AdminManagedService { return { ...service, providerMappings: service.providerMappings.map(cloneMapping), deliveryCapabilities: { ...service.deliveryCapabilities, speeds: [...service.deliveryCapabilities.speeds] } }; }
function validateMapping(mapping: ProviderServiceMapping): void {
  if (!adminProviderService.getProvider(mapping.providerId)) throw new Error('Select an existing provider for each mapping.');
  if (!mapping.providerServiceId.trim()) throw new Error('Provider service ID is required for each mapping.');
  if (!Number.isFinite(mapping.providerCostPerThousand) || mapping.providerCostPerThousand < 0) throw new Error('Provider cost must be zero or greater.');
  const values = [mapping.minimumOrder, mapping.maximumOrder, mapping.minimumQuantityPerRun, mapping.maximumQuantityPerRun];
  if (values.some(value => !Number.isInteger(value) || value < 1)) throw new Error('Mapping order limits and per-run limits must be positive whole numbers.');
  if (mapping.maximumOrder < mapping.minimumOrder) throw new Error('Mapping maximum order must be at least its minimum order.');
  if (mapping.maximumQuantityPerRun < mapping.minimumQuantityPerRun) throw new Error('Mapping maximum quantity per run must be at least its minimum.');
  if (mapping.minimumOrder < mapping.minimumQuantityPerRun) throw new Error('Mapping minimum order must be at least the minimum quantity per run.');
}
function validate(input: Omit<AdminManagedService, 'id' | 'createdAt' | 'updatedAt'>): void {
  if (!input.name.trim()) throw new Error('Service name is required.');
  if (!Number.isFinite(input.customerPricePerThousand) || input.customerPricePerThousand <= 0) throw new Error('Customer selling price must be greater than zero.');
  if (!Number.isInteger(input.minimumQuantity) || !Number.isInteger(input.maximumQuantity) || input.minimumQuantity < 1 || input.maximumQuantity < input.minimumQuantity) throw new Error('Enter valid service-level minimum and maximum quantities.');
  if (!input.deliveryCapabilities.speeds.length) throw new Error('Select at least one delivery speed.');
  if (!input.providerMappings.length) throw new Error('Add at least one provider service mapping.');
  const mapKeys = new Set<string>();
  input.providerMappings.forEach(mapping => {
    validateMapping(mapping);
    const key = `${mapping.providerId}:${mapping.providerServiceId.trim().toLowerCase()}`;
    if (mapKeys.has(key)) throw new Error('The same provider service ID cannot be assigned twice to one engagement service.');
    mapKeys.add(key);
  });
}

/** Sample-only admin service catalog. Provider IDs/costs are held only in admin records. */
export class DevelopmentAdminServiceManagement implements AdminServiceManagement {
  private records = sampleServices.map(clone);
  listServices(filters: AdminServiceFilters = {}): AdminManagedServicePage {
    const query = filters.query?.trim().toLowerCase() ?? ''; const platform = filters.platform ?? 'All'; const provider = filters.provider ?? 'All'; const category = filters.category ?? 'All'; const status = filters.status ?? 'All'; const pageSize = Math.max(1, filters.pageSize ?? 7);
    const matches = this.records.filter(service => (platform === 'All' || service.platform === platform) && (provider === 'All' || service.providerMappings.some(mapping => mapping.providerName === provider)) && (category === 'All' || service.category === category) && (status === 'All' || service.status === status) && (!query || [service.id, service.name, service.platform, ...service.providerMappings.flatMap(mapping => [mapping.providerName, mapping.providerServiceId])].some(value => value.toLowerCase().includes(query))));
    const pageCount = Math.max(1, Math.ceil(matches.length / pageSize)); const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);
    return { items: matches.slice((page - 1) * pageSize, page * pageSize).map(clone), total: matches.length, page, pageSize, pageCount };
  }
  getService(id: string): AdminManagedService | undefined { const service = this.records.find(item => item.id === id); return service ? clone(service) : undefined; }
  createService(input: Omit<AdminManagedService, 'id' | 'createdAt' | 'updatedAt'>): AdminManagedService {
    validate(input); const id = `SVC-DEMO-${Date.now().toString().slice(-6)}`; const date = this.now();
    const service: AdminManagedService = { ...input, name: input.name.trim(), providerMappings: input.providerMappings.map(cloneMapping), id, createdAt: date, updatedAt: date, deliveryCapabilities: { ...input.deliveryCapabilities, speeds: [...input.deliveryCapabilities.speeds] } };
    this.records.unshift(service); return clone(service);
  }
  updateService(id: string, input: Omit<AdminManagedService, 'id' | 'createdAt' | 'updatedAt'>): AdminManagedService {
    validate(input); const service = this.find(id); Object.assign(service, input, { name: input.name.trim(), providerMappings: input.providerMappings.map(cloneMapping), updatedAt: this.now(), deliveryCapabilities: { ...input.deliveryCapabilities, speeds: [...input.deliveryCapabilities.speeds] } }); return clone(service);
  }
  setServiceStatus(id: string, status: ManagedServiceStatus): AdminManagedService { const service = this.find(id); service.status = status; service.updatedAt = this.now(); return clone(service); }
  listCustomerCatalogPreview(filters: Pick<AdminServiceFilters, 'platform' | 'category'> = {}): CustomerCatalogPreview[] {
    return this.records.filter(service => service.status === 'Active' && (!filters.platform || filters.platform === 'All' || service.platform === filters.platform) && (!filters.category || filters.category === 'All' || service.category === filters.category))
      .map(service => ({ service, mapping: this.getCustomerMapping(service) }))
      .filter((record): record is { service: AdminManagedService; mapping: ProviderServiceMapping } => record.mapping !== null)
      .map(({ service, mapping }) => ({ id: service.id, name: service.name, platform: service.platform, category: service.category, serviceType: service.serviceType, customerPricePerThousand: service.customerPricePerThousand, minimumQuantity: mapping.minimumOrder, maximumQuantity: mapping.maximumOrder, minimumQuantityPerRun: mapping.minimumQuantityPerRun, maximumQuantityPerRun: mapping.maximumQuantityPerRun, refillSupported: service.deliveryCapabilities.supportsRefill, cancellationSupported: service.deliveryCapabilities.supportsCancellation, deliverySpeeds: [...service.deliveryCapabilities.speeds], scheduledRunsSupported: service.deliveryCapabilities.supportsScheduledRuns }));
  }
  listCustomerOrderServices(platform?: string): CustomerOrderService[] {
    return this.records.filter(service => service.status === 'Active' && (!platform || service.platform.toLowerCase() === platform.toLowerCase()))
      .map(service => ({ service, mapping: this.getCustomerMapping(service) }))
      .filter((record): record is { service: AdminManagedService; mapping: ProviderServiceMapping } => record.mapping !== null)
      .map(({ service, mapping }) => ({ id: service.id, name: service.name, platform: service.platform, category: service.category, customerPricePerThousand: service.customerPricePerThousand, minimumOrder: mapping.minimumOrder, maximumOrder: mapping.maximumOrder, minimumQuantityPerRun: mapping.minimumQuantityPerRun, maximumQuantityPerRun: mapping.maximumQuantityPerRun }));
  }
  private getCustomerMapping(service: AdminManagedService): ProviderServiceMapping | null {
    const activeMappings = service.providerMappings.filter(mapping => {
      const provider = adminProviderService.getProvider(mapping.providerId);
      return mapping.approved && mapping.enabled && provider?.enabled === true;
    });
    return activeMappings.find(mapping => mapping.primary) ?? activeMappings[0] ?? null;
  }
  private find(id: string): AdminManagedService { const service = this.records.find(item => item.id === id); if (!service) throw new Error('Sample service was not found.'); return service; }
  private now(): string { return new Date().toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric' }); }
}

export const adminServiceManagement: AdminServiceManagement = new DevelopmentAdminServiceManagement();

export function calculateServiceProfit(providerCostPerThousand: number, customerPricePerThousand: number) {
  const profitPerThousand = customerPricePerThousand - providerCostPerThousand;
  return {
    profitPerThousand,
    marginPercent: customerPricePerThousand > 0 ? (profitPerThousand / customerPricePerThousand) * 100 : 0,
    markupPercent: providerCostPerThousand > 0 ? (profitPerThousand / providerCostPerThousand) * 100 : null,
  };
}
