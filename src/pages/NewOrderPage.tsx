import { useEffect, useState } from 'react';
import { createCampaignRunPlan, formatDuration, type CampaignDeliveryTime, type CampaignRunMode, type RunPlan } from '../lib/order-scheduling';
import type { CustomerOrderService } from '../lib/admin-service-management';
import { validateInstagramProfileUrl, validateInstagramReelUrl } from '../lib/order-validation';
import { useAuth } from '../lib/auth-context';
import { supabase } from '../lib/supabase';

type CampaignServiceId = 'views' | 'likes' | 'comments' | 'shares' | 'reposts' | 'saves' | 'followers';
type CampaignTarget = 'reel' | 'profile';
type CampaignIcon = 'views' | 'likes' | 'comments' | 'shares' | 'reposts' | 'saves' | 'followers';

interface CampaignServiceDefinition {
  id: CampaignServiceId;
  title: string;
  target: CampaignTarget;
  icon: CampaignIcon;
}

interface CampaignServiceDraft {
  enabled: boolean;
  quantityText: string;
  deliveryTime: CampaignDeliveryTime;
  runMode: CampaignRunMode;
  manualRunsText: string;
  variance: number;
  peakHoursBoost: boolean;
  customHoursText: string;
}

interface ServiceEstimate {
  definition: CampaignServiceDefinition;
  service: CustomerOrderService | null;
  draft: CampaignServiceDraft;
  quantity: number;
  quantityValid: boolean;
  plan: RunPlan | null;
  scheduleError: string | null;
  price: number;
}

const campaignServices: CampaignServiceDefinition[] = [
  { id: 'views', title: 'Views', target: 'reel', icon: 'views' },
  { id: 'likes', title: 'Likes', target: 'reel', icon: 'likes' },
  { id: 'comments', title: 'Comments', target: 'reel', icon: 'comments' },
  { id: 'shares', title: 'Shares', target: 'reel', icon: 'shares' },
  { id: 'reposts', title: 'Reposts', target: 'reel', icon: 'reposts' },
  { id: 'saves', title: 'Saves', target: 'reel', icon: 'saves' },
  { id: 'followers', title: 'Followers', target: 'profile', icon: 'followers' },
];

const deliveryOptions: { value: CampaignDeliveryTime; label: string }[] = [
  { value: 'auto', label: 'Auto' }, { value: '6h', label: '6 hours' },
  { value: '12h', label: '12 hours' }, { value: '24h', label: '24 hours' },
  { value: '48h', label: '48 hours' }, { value: 'custom', label: 'Custom' },
];

function createInitialDrafts(): Record<CampaignServiceId, CampaignServiceDraft> {
  const quantities: Record<CampaignServiceId, number> = {
    views: 1000, likes: 100, comments: 100, shares: 100, reposts: 100, saves: 100, followers: 1000,
  };
  return Object.fromEntries(campaignServices.map(({ id }) => [id, {
    enabled: true,
    quantityText: String(quantities[id]),
    deliveryTime: 'auto' as const,
    runMode: 'auto' as const,
    manualRunsText: '2',
    variance: 25,
    peakHoursBoost: false,
    customHoursText: '24',
  }])) as Record<CampaignServiceId, CampaignServiceDraft>;
}

function ServiceIcon({ name, size = 21 }: { name: CampaignIcon; size?: number }) {
  const shared = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const };
  switch (name) {
    case 'views': return <svg {...shared}><path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.7"/></svg>;
    case 'likes': return <svg {...shared}><path d="M20.4 8.8c0 4.1-8.4 10-8.4 10s-8.4-5.9-8.4-10A4.5 4.5 0 0 1 12 6.1a4.5 4.5 0 0 1 8.4 2.7Z"/></svg>;
    case 'comments': return <svg {...shared}><path d="M20.5 11.5a8.5 8.5 0 0 1-12.1 7.7L3 20l.9-4.6a8.5 8.5 0 1 1 16.6-3.9Z"/></svg>;
    case 'shares': return <svg {...shared}><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4m-7.6 7 7.6 4.4"/></svg>;
    case 'reposts': return <svg {...shared}><path d="M20 7h-3l-2-2H8a4 4 0 0 0-4 4v1m0 7h3l2 2h7a4 4 0 0 0 4-4v-1"/><path d="m17 4 3 3-3 3M7 20l-3-3 3-3"/></svg>;
    case 'saves': return <svg {...shared}><path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4V4.5Z"/></svg>;
    case 'followers': return <svg {...shared}><circle cx="9" cy="8" r="3.5"/><path d="M2.8 20v-1.2A5.8 5.8 0 0 1 8.6 13h.8a5.8 5.8 0 0 1 5.8 5.8V20M19 8v6m-3-3h6"/></svg>;
  }
}

function InstagramMark() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.6 6.5h.01"/></svg>;
}

function getEstimate(definition: CampaignServiceDefinition, draft: CampaignServiceDraft, service: CustomerOrderService | undefined): ServiceEstimate {
  const quantity = Number(draft.quantityText);
  const quantityValid = Boolean(service) && Number.isInteger(quantity)
    && quantity >= (service?.minimumOrder ?? 1)
    && quantity <= (service?.maximumOrder ?? 0);
  let plan: RunPlan | null = null;
  let scheduleError: string | null = null;
  if (quantityValid && service) {
    try {
      plan = createCampaignRunPlan({
        quantity,
        minOrder: service.minimumOrder,
        maxOrder: service.maximumOrder,
        minPerRun: service.minimumQuantityPerRun,
        maxPerRun: service.maximumQuantityPerRun,
        variancePercent: draft.variance,
        peakHoursBoost: draft.peakHoursBoost,
        deliveryTime: draft.deliveryTime,
        runMode: draft.runMode,
        manualRuns: Number(draft.manualRunsText),
        customHours: Number(draft.customHoursText),
      });
    } catch (error) {
      scheduleError = error instanceof Error ? error.message : 'Unable to build this schedule.';
    }
  }
  return {
    definition, service: service ?? null, draft, quantity, quantityValid, plan, scheduleError,
    price: quantityValid && service ? (quantity / 1000) * service.customerPricePerThousand : 0,
  };
}

function ServiceCard({
  estimate,
  onPatch,
  profileUrl,
  onProfileUrlChange,
  profileUrlError,
  showTargetError,
}: {
  estimate: ServiceEstimate;
  onPatch: (patch: Partial<CampaignServiceDraft>) => void;
  profileUrl: string;
  onProfileUrlChange: (value: string) => void;
  profileUrlError?: string;
  showTargetError: boolean;
}) {
  const { definition, draft, quantity, quantityValid, plan, scheduleError, price } = estimate;
  const service = estimate.service;
  const minRuns = quantityValid && service ? Math.ceil(quantity / service.maximumQuantityPerRun) : 0;
  const maxRuns = quantityValid && service ? Math.floor(quantity / service.minimumQuantityPerRun) : 0;
  const maxRunQuantity = plan ? Math.max(...plan.runs.map(run => run.quantity)) : 1;
  const adjustQuantity = (amount: number) => {
    const minimum = service?.minimumOrder ?? 1;
    const maximum = service?.maximumOrder ?? 1;
    const base = quantityValid ? quantity : minimum;
    const next = Math.max(minimum, Math.min(maximum, base + amount));
    onPatch({ quantityText: String(next) });
  };

  return <article className={`campaign-service-card ${draft.enabled ? 'is-enabled' : 'is-disabled'}`}>
    <header className="campaign-service-header">
      <span className={`campaign-service-icon campaign-icon-${definition.id}`}><ServiceIcon name={definition.icon} /></span>
      <div className="campaign-service-title"><h3>{definition.title}</h3><small>{definition.target === 'reel' ? 'Uses the Reel URL above' : 'Uses an Instagram profile URL'}</small></div>
      <button type="button" role="switch" aria-checked={draft.enabled} aria-label={`Enable ${definition.title}`} className={`campaign-toggle ${draft.enabled ? 'on' : ''}`} onClick={() => onPatch({ enabled: !draft.enabled })}><i /></button>
    </header>

    {definition.target === 'profile' && <div className="campaign-profile-target"><label htmlFor="instagram-profile-url">Instagram Profile URL</label><input id="instagram-profile-url" type="url" value={profileUrl} onChange={event => onProfileUrlChange(event.target.value)} placeholder="https://www.instagram.com/username/" />{showTargetError && profileUrlError && <small className="campaign-field-error">{profileUrlError}</small>}<small>Profile URL is separate from the Reel target.</small></div>}

    <div className="campaign-quantity-row">
      <div className="campaign-quantity-control"><button type="button" aria-label={`Decrease ${definition.title}`} disabled={!draft.enabled || !service || (quantityValid && quantity <= service.minimumOrder)} onClick={() => adjustQuantity(-100)}>−</button><input aria-label={`${definition.title} quantity`} type="number" min={service?.minimumOrder ?? 1} max={service?.maximumOrder ?? 1} step="1" disabled={!draft.enabled || !service} value={draft.quantityText} onChange={event => onPatch({ quantityText: event.target.value })} /><button type="button" aria-label={`Increase ${definition.title}`} disabled={!draft.enabled || !service || (quantityValid && quantity >= service.maximumOrder)} onClick={() => adjustQuantity(100)}>＋</button></div>
      <div className="campaign-service-price"><small>Estimated price</small><strong>{draft.enabled && quantityValid ? `$${price.toFixed(2)}` : '$0.00'}</strong></div>
    </div>
    <div className="campaign-service-limits">{service ? <>Order {service.minimumOrder.toLocaleString()}–{service.maximumOrder.toLocaleString()} <span>·</span> Per run {service.minimumQuantityPerRun.toLocaleString()}–{service.maximumQuantityPerRun.toLocaleString()}</> : 'No active provider mapping is available for this service.'}</div>
    {draft.enabled && service && !quantityValid && <div className="campaign-field-error">Enter a whole quantity between {service.minimumOrder.toLocaleString()} and {service.maximumOrder.toLocaleString()}.</div>}
    {draft.enabled && !service && <div className="campaign-field-error">This service is unavailable because it has no enabled, connected provider mapping.</div>}
    {draft.enabled && quantityValid && minRuns > 0 && <div className={`campaign-run-range ${minRuns > maxRuns ? 'invalid' : ''}`}>{minRuns > maxRuns ? `No valid run count: provider limits require at least ${minRuns} runs, but at most ${maxRuns} are possible.` : `Allowed run count: ${minRuns}–${maxRuns}`}</div>}

    <details className="campaign-settings">
      <summary><span>⚙</span> Individual Settings <i>⌄</i></summary>
      <div className="campaign-settings-content">
        <label className="campaign-setting-field"><span>Delivery time</span><select value={draft.deliveryTime} onChange={event => onPatch({ deliveryTime: event.target.value as CampaignDeliveryTime })}>{deliveryOptions.map(option => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
        {draft.deliveryTime === 'custom' && <label className="campaign-setting-field"><span>Custom duration (hours)</span><input type="number" min="1" max="168" value={draft.customHoursText} onChange={event => onPatch({ customHoursText: event.target.value })} /></label>}
        <label className="campaign-setting-field"><span>Number of runs</span><select value={draft.runMode} onChange={event => onPatch({ runMode: event.target.value as CampaignRunMode, ...(event.target.value === 'manual' && minRuns > 0 ? { manualRunsText: String(minRuns) } : {}) })}><option value="auto">Auto</option><option value="manual">Manual</option></select></label>
        {draft.runMode === 'manual' && <label className="campaign-setting-field"><span>Manual run count</span><input type="number" min={minRuns || 1} max={maxRuns || 1} value={draft.manualRunsText} onChange={event => onPatch({ manualRunsText: event.target.value })} /><small>{minRuns > 0 && minRuns <= maxRuns ? `Allowed ${minRuns}–${maxRuns} runs for this quantity.` : 'No valid run count for the current provider limits.'}</small></label>}
        <label className="campaign-setting-field campaign-variance-field"><span>Random variance <b>±{draft.variance}%</b></span><input type="range" min="10" max="50" step="5" value={draft.variance} onChange={event => onPatch({ variance: Number(event.target.value) })} /><small>Adjusts run allocation within provider limits while keeping the exact total.</small></label>
        <label className={`campaign-peak-setting ${draft.peakHoursBoost ? 'selected' : ''}`}><input type="checkbox" checked={draft.peakHoursBoost} onChange={event => onPatch({ peakHoursBoost: event.target.checked })} /><span><b>Peak Hours Boost</b><small>Scheduling preference for a shorter estimate.</small></span></label>
      </div>
    </details>

    {draft.enabled && <div className="campaign-schedule-preview">
      <div className="campaign-schedule-heading"><span>Schedule preview</span><b>DEMO ESTIMATE</b></div>
      {plan ? <><div className="campaign-schedule-stats"><span><small>Runs</small><strong>{plan.runs.length}</strong></span><span><small>Interval</small><strong>{plan.intervalMinutes} min</strong></span><span><small>Completion</small><strong>{formatDuration(plan.durationMinutes)}</strong></span></div><div className="campaign-schedule-total">Allocated {plan.totalQuantity.toLocaleString()} / {quantity.toLocaleString()} · valid<strong>{plan.runs.length} runs</strong></div><details className="campaign-run-breakdown"><summary>View run-by-run quantities <span>{plan.runs.length}</span></summary><div className="campaign-run-list">{plan.runs.map(run => <div key={run.run}><span>Run {run.run}<small>{run.afterMinutes === 0 ? 'At start' : `After ${formatDuration(run.afterMinutes)}`}</small></span><div><i style={{ width: `${Math.max(8, (run.quantity / maxRunQuantity) * 100)}%` }} /></div><strong>{run.quantity.toLocaleString()}</strong></div>)}</div></details></> : <div className="campaign-schedule-error">{scheduleError ?? (service ? 'Schedule appears when the quantity is valid.' : 'No active provider mapping is available.')}</div>}
    </div>}
  </article>;
}

export default function NewOrderPage() {
  const { previewMode } = useAuth();
  const [drafts, setDrafts] = useState<Record<CampaignServiceId, CampaignServiceDraft>>(createInitialDrafts);
  const [reelUrl, setReelUrl] = useState('');
  const [profileUrl, setProfileUrl] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [previewConfirmed, setPreviewConfirmed] = useState(false);
  const [showTargetErrors, setShowTargetErrors] = useState(false);
  const [customerServices, setCustomerServices] = useState<CustomerOrderService[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [campaignError, setCampaignError] = useState('');
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [campaignIdempotencyKey, setCampaignIdempotencyKey] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    if (import.meta.env.DEV && previewMode) {
      void import('../lib/admin-service-management').then(({ adminServiceManagement }) => {
        if (alive) setCustomerServices(adminServiceManagement.listCustomerOrderServices('Instagram'));
      }).catch(error => { if (alive) setCatalogError(error instanceof Error ? error.message : 'Unable to load development preview catalog.'); });
      setCatalogError('');
      return () => { alive = false; };
    }
    if (!supabase) {
      setCustomerServices([]);
      setCatalogError('Supabase is not configured. Sign in to a configured Boostora backend to load approved services.');
      return () => { alive = false; };
    }
    setCatalogLoading(true);
    setCatalogError('');
    void (async () => {
      try {
        const { data, error } = await supabase.from('customer_services')
          .select('id,name,engagement_category,platform,min_quantity,max_quantity,sell_price_per_1000_minor,minimum_per_run,maximum_per_run')
          .eq('platform', 'instagram');
        if (!alive) return;
        if (error) { setCatalogError(error.message); setCustomerServices([]); return; }
        const mapped: CustomerOrderService[] = (data ?? []).flatMap(row => {
          const category = String(row.engagement_category ?? '').toLowerCase();
          if (!campaignServices.some(definition => definition.id === category)) return [];
          return [{
            id: row.id,
            name: row.name,
            platform: 'Instagram',
            category: category as CustomerOrderService['category'],
            customerPricePerThousand: Number(row.sell_price_per_1000_minor) / 100,
            minimumOrder: Number(row.min_quantity),
            maximumOrder: Number(row.max_quantity),
            minimumQuantityPerRun: Number(row.minimum_per_run),
            maximumQuantityPerRun: Number(row.maximum_per_run),
          }];
        });
        setCustomerServices(mapped);
      } catch (error) {
        if (alive) setCatalogError(error instanceof Error ? error.message : 'Unable to load the approved service catalog.');
      } finally { if (alive) setCatalogLoading(false); }
    })();
    return () => { alive = false; };
  }, [previewMode]);

  const availableDefinitions = previewMode
    ? campaignServices
    : campaignServices.filter(definition => customerServices.some(service => service.category.toLowerCase() === definition.id));
  const estimates = availableDefinitions.map(definition => getEstimate(definition, drafts[definition.id], customerServices.find(service => service.category.toLowerCase() === definition.id)));
  const selected = estimates.filter(item => item.draft.enabled);
  const selectedReel = selected.filter(item => item.definition.target === 'reel');
  const selectedFollowers = selected.filter(item => item.definition.target === 'profile');
  const reelUrlError = validateInstagramReelUrl(reelUrl);
  const profileUrlError = validateInstagramProfileUrl(profileUrl);
  const totalPrice = selected.reduce((sum, item) => sum + (item.quantityValid ? item.price : 0), 0);
  const totalEngagements = selected.reduce((sum, item) => sum + (item.quantityValid ? item.quantity : 0), 0);
  const totalRuns = selected.reduce((sum, item) => sum + (item.plan?.runs.length ?? 0), 0);
  const estimatedDuration = Math.max(0, ...selected.map(item => item.plan?.durationMinutes ?? 0));
  const servicesValid = selected.length > 0 && selected.every(item => item.quantityValid && item.plan !== null);
  const canReview = servicesValid
    && (selectedReel.length === 0 || !reelUrlError)
    && (selectedFollowers.length === 0 || !profileUrlError);

  const patchDraft = (id: CampaignServiceId, patch: Partial<CampaignServiceDraft>) => {
    setPreviewConfirmed(false);
    setCampaignId(null);
    setCampaignIdempotencyKey(null);
    setDrafts(current => ({ ...current, [id]: { ...current[id], ...patch } }));
  };

  const reviewCampaign = () => {
    setShowTargetErrors(true);
    if (!canReview) return;
    setPreviewConfirmed(false);
    setCampaignError('');
    setCampaignId(null);
    setCampaignIdempotencyKey(crypto.randomUUID());
    setModalOpen(true);
  };

  const confirmCampaign = async () => {
    if (previewMode) { setPreviewConfirmed(true); return; }
    if (!supabase) { setCampaignError('Supabase is not configured. No campaign was submitted.'); return; }
    setSubmitting(true);
    setCampaignError('');
    const items = selected.map(item => ({
      service_id: item.service!.id,
      quantity: item.quantity,
      runs: item.plan!.runs.map(run => ({ quantity: run.quantity, after_minutes: run.afterMinutes })),
    }));
    try {
      const { data, error } = await supabase.rpc('create_instagram_campaign', {
        p_idempotency_key: campaignIdempotencyKey ?? crypto.randomUUID(),
        p_reel_url: selectedReel.length ? reelUrl.trim() : null,
        p_profile_url: selectedFollowers.length ? profileUrl.trim() : null,
        p_items: items,
      });
      if (error) throw new Error(error.message);
      if (typeof data !== 'string') throw new Error('The server did not return a campaign identifier. Check campaign history before retrying.');
      setCampaignId(data);
      setCampaignIdempotencyKey(null);
    } catch (error) {
      setCampaignError(error instanceof Error ? error.message : 'Campaign submission failed. Check order history before retrying.');
    } finally { setSubmitting(false); }
  };

  const updateReelUrl = (value: string) => { setReelUrl(value); setPreviewConfirmed(false); };
  const updateProfileUrl = (value: string) => { setProfileUrl(value); setPreviewConfirmed(false); };

  return <div className="campaign-builder">
    <div className="campaign-page-heading"><div><div className="eyebrow">INSTAGRAM CAMPAIGN BUILDER</div><h1>New Order</h1><p>Build one Reel campaign with independently configured engagement services.</p></div><div className="campaign-platform-banner"><span><InstagramMark /></span><div><strong>Instagram engagement</strong><small>{previewMode ? 'Preview catalog · no real order or charge' : 'Approved server catalog · server-validated pricing'}</small></div></div></div>

    {catalogLoading && <div className="campaign-disclaimer" role="status"><span>◌</span><p>Loading approved provider-mapped services…</p></div>}
    {catalogError && <div className="campaign-disclaimer" role="alert"><span>ⓘ</span><p>{catalogError}</p></div>}

    <div className="campaign-layout">
      <main className="campaign-main">
        <section className="campaign-target-panel">
          <div className="campaign-panel-title"><span className="campaign-panel-icon"><InstagramMark /></span><div><h2>Target Reel URL</h2><p>All Reel engagement services share this destination.</p></div></div>
          <label className="campaign-target-input"><span aria-hidden="true">↗</span><input type="url" value={reelUrl} onChange={event => updateReelUrl(event.target.value)} placeholder="https://www.instagram.com/reel/XXXXXXXX/" aria-label="Instagram Reel URL" aria-invalid={Boolean(showTargetErrors && selectedReel.length && reelUrlError)} />{reelUrl && !reelUrlError && <b aria-label="Valid URL">✓</b>}</label>
          {showTargetErrors && selectedReel.length > 0 && reelUrlError && <div className="campaign-field-error">{reelUrlError}</div>}
          <small className="campaign-target-hint">Enter an HTTPS Instagram Reel URL. This same URL applies to Views, Likes, Comments, Shares, Reposts, and Saves.</small>
        </section>

        <section className="campaign-breakdown-section">
          <div className="campaign-breakdown-heading"><span className="campaign-panel-icon">▱</span><div><h2>Engagement Breakdown</h2><p>{previewMode ? 'Development catalog estimates.' : 'Only approved services with an active provider mapping are shown.'}</p></div><span className="campaign-count-pill">{selected.length} selected</span></div>
          {estimates.length ? <div className="campaign-services-grid">{estimates.map(estimate => <ServiceCard key={estimate.definition.id} estimate={estimate} onPatch={patch => patchDraft(estimate.definition.id, patch)} profileUrl={profileUrl} onProfileUrlChange={updateProfileUrl} profileUrlError={profileUrlError} showTargetError={showTargetErrors && selectedFollowers.length > 0} />)}</div> : !catalogLoading && <div className="campaign-empty">No approved Instagram service mappings are available yet.</div>}
        </section>

        <div className="campaign-disclaimer"><span>ⓘ</span><p>{previewMode ? 'Development-only sample services, prices, and schedules. No order is submitted or wallet balance changed.' : 'Prices and limits are server-owned catalog values. The server validates the campaign and charges the wallet atomically. Provider delivery is asynchronous and is not guaranteed by submission.'} Scheduling settings are estimates only and make no claim about organic delivery, platform detection, or platform endorsement.</p></div>
      </main>

      <aside className="campaign-summary-column">
        <section className="campaign-summary-card">
          <div className="campaign-summary-heading"><span>ORDER SUMMARY</span><span className="campaign-summary-demo">{previewMode ? 'DEMO' : 'SERVER PRICED'}</span></div>
          <div className="campaign-target-summary"><span className="campaign-target-thumb"><InstagramMark /></span><div><strong>Campaign targets</strong>{selectedReel.length > 0 && <small>Reel · {reelUrl || 'URL required'}</small>}{selectedFollowers.length > 0 && <small>Profile · {profileUrl || 'URL required'}</small>}{selected.length === 0 && <small>Select at least one service</small>}</div></div>
          <div className="campaign-summary-services"><h3>Selected Services</h3>{selected.map(item => <div className="campaign-summary-service" key={item.definition.id}><span className="campaign-summary-service-icon"><ServiceIcon name={item.definition.icon} size={18} /></span><span className="campaign-summary-service-name">{item.definition.title}<small>{item.quantityValid ? `$${item.price.toFixed(2)}` : 'Quantity needed'}</small></span><strong>{item.quantityValid ? item.quantity.toLocaleString() : '—'}</strong></div>)}{selected.length === 0 && <div className="campaign-summary-empty">Turn on a service to include it.</div>}</div>
          <div className="campaign-summary-metrics"><div><span>Total engagements</span><strong>{totalEngagements.toLocaleString()}</strong></div><div><span>Total runs</span><strong>{totalRuns || '—'}</strong></div><div><span>Estimated delivery</span><strong>{selected.length && selected.every(item => item.plan) ? formatDuration(estimatedDuration) : '—'}</strong></div></div>
          <div className="campaign-grand-total"><span>Grand total <small>{previewMode ? 'Development estimate' : 'Server catalog estimate'}</small></span><strong>${totalPrice.toFixed(2)}</strong></div>
          <button type="button" className="campaign-create-button" disabled={!servicesValid} onClick={reviewCampaign}>Create Campaign <span>→</span></button>
          {!canReview && <small className="campaign-summary-note">Select a service, enter valid quantities and provide the required target URL(s).</small>}
          <div className="campaign-no-charge">{previewMode ? 'Preview and confirmation only · No funds charged' : 'Final server validation · Wallet charged only if the atomic campaign RPC succeeds'}</div>
        </section>
      </aside>
    </div>

    {modalOpen && <div className="modal-backdrop order-modal-backdrop" onMouseDown={() => setModalOpen(false)}><section className="modal campaign-review-modal" role="dialog" aria-modal="true" aria-labelledby="campaign-review-title" onMouseDown={event => event.stopPropagation()}>
      <button type="button" className="icon-button modal-close" onClick={() => setModalOpen(false)} aria-label="Close">×</button>
      <div className="eyebrow">{previewMode ? 'DEVELOPMENT PREVIEW' : 'FINAL REVIEW'} · CAMPAIGN</div><h2 id="campaign-review-title">Review Instagram campaign</h2><p>{previewMode ? 'This confirms only the demo preview. It does not create a real order or change your wallet.' : 'The server revalidates targets, service mappings, limits, price, idempotency, and wallet balance before creating any campaign records.'}</p>
      <div className="campaign-review-target"><strong>Reel target</strong><span>{selectedReel.length ? reelUrl : 'No Reel services selected'}</span>{selectedFollowers.length > 0 && <><strong>Profile target</strong><span>{profileUrl}</span></>}</div>
      <div className="campaign-review-list">{selected.map(item => <div key={item.definition.id}><span><ServiceIcon name={item.definition.icon} size={17} />{item.definition.title}<small>{item.quantity.toLocaleString()} · {item.plan?.runs.length} runs · {item.plan ? formatDuration(item.plan.durationMinutes) : 'Schedule unavailable'}</small></span><strong>${item.price.toFixed(2)}</strong></div>)}</div>
      <div className="campaign-review-total"><span>{totalEngagements.toLocaleString()} total units · {totalRuns} total runs</span><strong>${totalPrice.toFixed(2)}</strong></div>
      {previewConfirmed && <div className="campaign-confirmed-note" role="status">Demo campaign preview confirmed. No order was submitted and no wallet was changed.</div>}
      {campaignId && <div className="campaign-confirmed-note" role="status">Campaign {campaignId} was accepted and queued by the server. Provider delivery is not yet confirmed.</div>}
      {campaignError && <div className="campaign-field-error" role="alert">{campaignError}</div>}
      <div className="confirm-actions"><button type="button" className="button button-secondary" onClick={() => setModalOpen(false)}>Back to edit</button>{previewConfirmed || campaignId ? <button type="button" className="button button-primary" onClick={() => setModalOpen(false)}>Done</button> : <button type="button" className="button button-primary" disabled={submitting} onClick={() => void confirmCampaign()}>{submitting ? 'Submitting…' : previewMode ? 'Confirm demo preview' : 'Create campaign'}</button>}</div>
    </section></div>}
  </div>;
}
