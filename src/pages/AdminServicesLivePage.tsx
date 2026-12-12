import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

type Category = 'Views' | 'Likes' | 'Comments' | 'Shares' | 'Reposts' | 'Saves' | 'Followers';
type Platform = 'instagram' | 'tiktok' | 'youtube' | 'facebook' | 'x';
type Capability = 'confirmed' | 'unsupported' | 'unknown';
interface Provider { id: string; connection_name: string; is_enabled: boolean; last_connection_state: string }
interface MappingDraft {
  id?: string; provider_connection_id: string; external_service_id: string; provider_service_name: string;
  provider_rate_per_1000: number; minimum_order: number; maximum_order: number;
  minimum_per_run: number; maximum_per_run: number; native_drip_feed: Capability;
  supports_refill: Capability; supports_cancellation: Capability;
  is_approved: boolean; is_enabled: boolean; is_primary: boolean; priority: number;
}
interface ServiceRow { id: string; name: string; platform: Platform; is_active: boolean; sell_price_per_1000_minor: number; currency: string; service_type: string; provider_service_mappings: MappingDraft[] }
interface ImportedRow { provider_connection_id: string; external_service_id: string; provider_name: string; provider_type: string; provider_category: string; provider_rate: number; provider_minimum: number; provider_maximum: number; refill_support: Capability; cancellation_support: Capability }
const categories: Category[] = ['Views', 'Likes', 'Comments', 'Shares', 'Reposts', 'Saves', 'Followers'];
const platforms: { value: Platform; label: string }[] = [{ value: 'instagram', label: 'Instagram' }, { value: 'tiktok', label: 'TikTok' }, { value: 'youtube', label: 'YouTube' }, { value: 'facebook', label: 'Facebook' }, { value: 'x', label: 'X' }];
const blankMapping = (providerId = ''): MappingDraft => ({ provider_connection_id: providerId, external_service_id: '', provider_service_name: '', provider_rate_per_1000: 0, minimum_order: 0, maximum_order: 0, minimum_per_run: 0, maximum_per_run: 0, native_drip_feed: 'unknown', supports_refill: 'unknown', supports_cancellation: 'unknown', is_approved: false, is_enabled: false, is_primary: true, priority: 100 });

export default function AdminServicesLivePage() {
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [imports, setImports] = useState<ImportedRow[]>([]);
  const [editing, setEditing] = useState<ServiceRow | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState<Platform>('instagram');
  const [category, setCategory] = useState<Category>('Views');
  const [serviceType, setServiceType] = useState('Standard');
  const [price, setPrice] = useState('');
  const [mappings, setMappings] = useState<MappingDraft[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const client = supabase;
  const load = useCallback(async () => {
    if (!client) { setError('Supabase is not configured.'); setLoading(false); return; }
    setLoading(true); setError('');
    const [serviceResult, providerResult, importResult] = await Promise.all([
      client.from('services').select('id,name,platform,is_active,sell_price_per_1000_minor,currency,service_type').order('created_at', { ascending: false }),
      client.from('provider_connections').select('id,connection_name,is_enabled,last_connection_state').order('connection_name'),
      client.from('provider_catalog_entries').select('provider_connection_id,external_service_id,provider_name,provider_type,provider_category,provider_rate,provider_minimum,provider_maximum,refill_support,cancellation_support').order('provider_name'),
    ]);
    if (serviceResult.error) { setError(serviceResult.error.message); setLoading(false); return; }
    if (providerResult.error) { setError(providerResult.error.message); setLoading(false); return; }
    if (importResult.error && !importResult.error.message.toLowerCase().includes('permission')) setError(importResult.error.message);
    const [mappingResult] = await Promise.all([client.from('provider_service_mappings').select('*').order('priority')]);
    if (mappingResult.error) { setError(mappingResult.error.message); setLoading(false); return; }
    const mappingRows = (mappingResult.data ?? []) as MappingDraft[] & { service_id?: string }[];
    setProviders((providerResult.data ?? []) as Provider[]);
    setImports((importResult.data ?? []) as ImportedRow[]);
    setServices(((serviceResult.data ?? []) as Omit<ServiceRow, 'provider_service_mappings'>[]).map(row => ({
      ...row,
      platform: row.platform as Platform,
      provider_service_mappings: mappingRows.filter(mapping => (mapping as MappingDraft & { service_id?: string }).service_id === row.id),
    })));
    setLoading(false);
  }, [client]);
  useEffect(() => { void load(); }, [load]);

  const openNew = () => { setEditing(null); setName(''); setPlatform('instagram'); setCategory('Views'); setServiceType('Standard'); setPrice(''); setMappings([blankMapping(providers[0]?.id)]); setFormOpen(true); setError(''); };
  const openEdit = (service: ServiceRow) => {
    setEditing(service); setName(service.name); setPlatform(service.platform); setServiceType(service.service_type);
    setPrice(String(Number(service.sell_price_per_1000_minor) / 100));
    const activeMapping = service.provider_service_mappings.find(mapping => mapping.is_primary) ?? service.provider_service_mappings[0];
    setCategory(categories.find(item => item.toLowerCase() === (activeMapping as (MappingDraft & { engagement_category?: string }) | undefined)?.engagement_category?.toLowerCase()) ?? 'Views');
    setMappings(service.provider_service_mappings.length ? service.provider_service_mappings.map(mapping => ({ ...mapping })) : [blankMapping(providers[0]?.id)]);
    setFormOpen(true); setError('');
  };
  const patchMapping = (index: number, patch: Partial<MappingDraft>) => setMappings(current => current.map((mapping, i) => ({ ...mapping, ...(i === index ? patch : patch.is_primary ? { is_primary: false } : {}) })));
  const chooseImport = (index: number, row: ImportedRow) => patchMapping(index, { provider_connection_id: row.provider_connection_id, external_service_id: row.external_service_id, provider_service_name: row.provider_name, provider_rate_per_1000: Number(row.provider_rate), minimum_order: row.provider_minimum, maximum_order: row.provider_maximum, supports_refill: row.refill_support, supports_cancellation: row.cancellation_support });

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!client) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (!name.trim() || (!mappings.length && !editing)) throw new Error('Provide a service name and at least one provider mapping.');
      const primary = mappings.find(mapping => mapping.is_primary) ?? mappings[0];
      if (primary && (!primary.provider_connection_id || !primary.external_service_id.trim())) throw new Error('The primary mapping requires a provider and external service ID.');
      const amount = Number(price);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Customer price must be greater than zero.');
      for (const mapping of mappings) {
        if (!mapping.provider_connection_id || !mapping.external_service_id.trim()) throw new Error('Every mapping requires a provider and provider service ID.');
        if (!Number.isInteger(mapping.minimum_order) || !Number.isInteger(mapping.maximum_order) || mapping.minimum_order < 1 || mapping.maximum_order < mapping.minimum_order) throw new Error('Provider order limits are invalid.');
        if (!Number.isInteger(mapping.minimum_per_run) || !Number.isInteger(mapping.maximum_per_run) || mapping.minimum_per_run < 1 || mapping.maximum_per_run < mapping.minimum_per_run) throw new Error('Provider per-run limits are invalid.');
        if (mapping.minimum_per_run > mapping.minimum_order) throw new Error('Minimum per-run quantity cannot exceed the provider minimum order.');
      }
      const duplicate = mappings.some((mapping, index) => mappings.some((other, otherIndex) => index !== otherIndex && mapping.provider_connection_id === other.provider_connection_id && mapping.external_service_id === other.external_service_id));
      if (duplicate) throw new Error('Duplicate provider service mappings are not allowed.');
      const values: Record<string, unknown> = {
        name: name.trim(), platform, service_type: serviceType,
        sell_price_per_1000_minor: amount * 100, currency: 'USD',
        is_active: primary ? (editing?.is_active ?? false) : false,
      };
      if (primary) Object.assign(values, {
        min_quantity: primary.minimum_order, max_quantity: primary.maximum_order,
        provider_connection_id: primary.provider_connection_id, external_service_id: primary.external_service_id,
        provider_cost_per_1000_minor: primary.provider_rate_per_1000,
        supports_refill: primary.supports_refill === 'confirmed',
        supports_cancellation: primary.supports_cancellation === 'confirmed',
      });
      let serviceId = editing?.id;
      if (serviceId) {
        const { error: updateError } = await client.from('services').update(values).eq('id', serviceId);
        if (updateError) throw updateError;
      } else {
        const { data, error: insertError } = await client.from('services').insert(values).select('id').single();
        if (insertError) throw insertError;
        serviceId = data.id;
      }
      const existingIds = editing?.provider_service_mappings.map(mapping => mapping.id).filter((id): id is string => Boolean(id)) ?? [];
      if (existingIds.length) {
        const { error: disableError } = await client.from('provider_service_mappings').update({ is_primary: false }).in('id', existingIds);
        if (disableError) throw disableError;
      }
      const submittedIds = mappings.map(mapping => mapping.id).filter((id): id is string => Boolean(id));
      const removedIds = existingIds.filter(id => !submittedIds.includes(id));
      if (removedIds.length) { const { error: removeError } = await client.from('provider_service_mappings').delete().in('id', removedIds); if (removeError) throw removeError; }
      for (const mapping of mappings) {
        const mappingValues = {
          service_id: serviceId,
          provider_connection_id: mapping.provider_connection_id,
          external_service_id: mapping.external_service_id.trim(),
          provider_service_name: mapping.provider_service_name || mapping.external_service_id.trim(),
          platform, engagement_category: category,
          provider_rate_per_1000: mapping.provider_rate_per_1000,
          customer_price_per_1000_minor: amount * 100,
          minimum_order: mapping.minimum_order, maximum_order: mapping.maximum_order,
          minimum_per_run: mapping.minimum_per_run, maximum_per_run: mapping.maximum_per_run,
          native_drip_feed: mapping.native_drip_feed,
          supports_refill: mapping.supports_refill, supports_cancellation: mapping.supports_cancellation,
          is_approved: mapping.is_approved, is_enabled: mapping.is_enabled,
          is_primary: mapping.is_primary, priority: mapping.priority,
        };
        const result = mapping.id
          ? await client.from('provider_service_mappings').update(mappingValues).eq('id', mapping.id)
          : await client.from('provider_service_mappings').insert(mappingValues);
        if (result.error) throw result.error;
      }
      setFormOpen(false); setNotice('Service and provider mappings saved. Only approved, enabled mappings for enabled providers appear in the customer catalog.');
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Service mapping could not be saved.'); }
    finally { setBusy(false); }
  };

  const toggleService = async (service: ServiceRow) => {
    if (!client || !window.confirm(`${service.is_active ? 'Disable' : 'Enable'} ${service.name}?`)) return;
    setBusy(true);
    const { error: updateError } = await client.from('services').update({ is_active: !service.is_active }).eq('id', service.id);
    if (updateError) setError(updateError.message); else await load();
    setBusy(false);
  };

  const filtered = services.filter(service => (statusFilter === 'all' || service.is_active === (statusFilter === 'active')) && (!query || `${service.name} ${service.platform} ${service.id}`.toLowerCase().includes(query.toLowerCase())));
  return <div className="admin-services-page"><div className="page-heading admin-services-heading"><div><div className="eyebrow">CATALOG OPERATIONS</div><h1>Service management</h1><p>Approved customer services and their provider routing.</p></div><button className="button button-primary" onClick={openNew}>＋ Add service</button></div>
    <div className="admin-services-banner"><span>🔐</span><div><strong>Live admin catalog</strong><small>Provider IDs and costs are available only to administrators. Customers receive the safe customer_services projection.</small></div><b>DATABASE</b></div>
    {error && <div className="provider-page-error" role="alert">{error}<button onClick={() => setError('')}>Dismiss</button></div>}{notice && <div className="provider-result-note" role="status">{notice}</div>}
    <section className="admin-service-directory"><div className="admin-service-directory-head"><div><h2>Service directory</h2><p>{services.length} configured services</p></div><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search services…" /><select value={statusFilter} onChange={event => setStatusFilter(event.target.value as typeof statusFilter)}><option value="all">All</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
      {loading ? <div className="admin-service-empty">Loading services…</div> : filtered.length ? <div className="admin-services-table-scroll"><table className="admin-services-table"><thead><tr><th>SERVICE</th><th>PLATFORM / CATEGORY</th><th>PROVIDER MAPPINGS</th><th>SELL PRICE / 1K</th><th>APPROVED / ENABLED</th><th>STATUS</th><th></th></tr></thead><tbody>{filtered.map(service => <tr key={service.id}><td><strong>{service.name}</strong><small>{service.id} · {service.service_type}</small></td><td>{service.platform}<small>{service.provider_service_mappings[0] ? (service.provider_service_mappings[0] as MappingDraft & { engagement_category?: string }).engagement_category : 'Uncategorized'}</small></td><td>{service.provider_service_mappings.length}</td><td>{(Number(service.sell_price_per_1000_minor) / 100).toFixed(4)} {service.currency}</td><td>{service.provider_service_mappings.filter(mapping => mapping.is_approved && mapping.is_enabled).length}</td><td>{service.is_active ? 'Active' : 'Inactive'}</td><td><button className="admin-service-view" disabled={busy} onClick={() => openEdit(service)}>Edit →</button><button className="admin-service-view" disabled={busy} onClick={() => void toggleService(service)}>{service.is_active ? 'Disable' : 'Enable'}</button></td></tr>)}</tbody></table></div> : <div className="admin-service-empty"><strong>No matching services</strong><small>Import provider catalog rows from Provider Management, then create a mapping.</small></div>}
    </section>
    {formOpen && <div className="admin-service-overlay" onMouseDown={() => setFormOpen(false)}><section className="admin-service-form-dialog" role="dialog" aria-modal="true" onMouseDown={event => event.stopPropagation()}><button className="admin-service-close" onClick={() => setFormOpen(false)} aria-label="Close">×</button><div className="eyebrow">ADMIN SERVICE MAPPING</div><h2>{editing ? 'Edit service' : 'Create service mapping'}</h2><p>Imported provider catalog rows are not customer-visible until mapping approval and service activation.</p><form className="admin-service-form" onSubmit={event => void save(event)}>
      <div className="admin-service-form-grid"><label>Service name<input required value={name} onChange={event => setName(event.target.value)} /></label><label>Platform<select value={platform} onChange={event => setPlatform(event.target.value as Platform)}>{platforms.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label>Engagement category<select value={category} onChange={event => setCategory(event.target.value as Category)}>{categories.map(item => <option key={item}>{item}</option>)}</select></label><label>Service type<input value={serviceType} onChange={event => setServiceType(event.target.value)} /></label><label>Customer selling price / 1,000<input type="number" min="0.0001" step="0.0001" required value={price} onChange={event => setPrice(event.target.value)} /></label></div>
      {mappings.map((mapping, index) => <article className="provider-mapping-form-card" key={mapping.id ?? `new-${index}`}><div className="provider-mapping-form-title"><strong>Mapping {index + 1}</strong><button type="button" onClick={() => setMappings(rows => rows.filter((_, i) => i !== index))}>Remove</button></div><div className="provider-mapping-form-grid"><label>Provider<select required value={mapping.provider_connection_id} onChange={event => patchMapping(index, { provider_connection_id: event.target.value })}><option value="">Select provider</option>{providers.map(provider => <option key={provider.id} value={provider.id}>{provider.connection_name} · {provider.is_enabled ? 'enabled' : 'disabled'}</option>)}</select></label><label>Imported service ID<select value="" onChange={event => { const selected = imports.find(row => `${row.provider_connection_id}:${row.external_service_id}` === event.target.value); if (selected) chooseImport(index, selected); }}><option value="">Choose imported service…</option>{imports.map(row => <option key={`${row.provider_connection_id}:${row.external_service_id}`} value={`${row.provider_connection_id}:${row.external_service_id}`}>{row.provider_name} · {row.external_service_id} · {row.provider_category}</option>)}</select></label><label>External provider service ID<input required value={mapping.external_service_id} onChange={event => patchMapping(index, { external_service_id: event.target.value })} /></label><label>Provider service name<input required value={mapping.provider_service_name} onChange={event => patchMapping(index, { provider_service_name: event.target.value })} /></label><label>Provider cost / 1,000<input type="number" min="0" step="0.000001" value={mapping.provider_rate_per_1000} onChange={event => patchMapping(index, { provider_rate_per_1000: Number(event.target.value) })} /></label><label>Minimum order<input aria-label="Minimum order" type="number" min="1" value={mapping.minimum_order} onChange={event => patchMapping(index, { minimum_order: Number(event.target.value) })} /><input aria-label="Maximum order" type="number" min="1" value={mapping.maximum_order} onChange={event => patchMapping(index, { maximum_order: Number(event.target.value) })} /></label><label>Minimum per run<input aria-label="Minimum quantity per run" type="number" min="1" value={mapping.minimum_per_run} onChange={event => patchMapping(index, { minimum_per_run: Number(event.target.value) })} /><input aria-label="Maximum quantity per run" type="number" min="1" value={mapping.maximum_per_run} onChange={event => patchMapping(index, { maximum_per_run: Number(event.target.value) })} /></label><label>Fallback priority<input type="number" min="0" step="1" value={mapping.priority} onChange={event => patchMapping(index, { priority: Number(event.target.value) })} /></label><label>Native drip-feed<select value={mapping.native_drip_feed} onChange={event => patchMapping(index, { native_drip_feed: event.target.value as Capability })}><option value="unknown">Unknown</option><option value="confirmed">Confirmed</option><option value="unsupported">Unsupported</option></select></label><label>Refill / cancellation<select value={mapping.supports_refill} onChange={event => patchMapping(index, { supports_refill: event.target.value as Capability })}><option value="unknown">Refill unknown</option><option value="confirmed">Refill confirmed</option><option value="unsupported">Refill unsupported</option></select><select value={mapping.supports_cancellation} onChange={event => patchMapping(index, { supports_cancellation: event.target.value as Capability })}><option value="unknown">Cancel unknown</option><option value="confirmed">Cancel confirmed</option><option value="unsupported">Cancel unsupported</option></select></label></div><div className="provider-mapping-form-flags"><label><input type="checkbox" checked={mapping.is_approved} onChange={event => patchMapping(index, { is_approved: event.target.checked })} />Approved</label><label><input type="checkbox" checked={mapping.is_enabled} onChange={event => patchMapping(index, { is_enabled: event.target.checked })} />Enabled</label><label><input type="radio" name="live-primary-mapping" checked={mapping.is_primary} onChange={() => patchMapping(index, { is_primary: true })} />Primary / fallback priority</label></div></article>)}
      <button type="button" className="provider-secondary" onClick={() => setMappings(rows => [...rows, { ...blankMapping(providers[0]?.id), is_primary: false, priority: (rows.length + 1) * 100 }])}>＋ Add provider fallback</button>
      {error && <div className="admin-service-form-error" role="alert">{error}</div>}<div className="admin-service-form-actions"><button type="button" className="admin-service-secondary" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="admin-service-primary" disabled={busy}>{busy ? 'Saving…' : 'Save service and mappings'}</button></div>
    </form></section></div>}
  </div>;
}
