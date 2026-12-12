export type DeliverySpeed = 'LOW' | 'MEDIUM' | 'HIGH';

export interface RunPlanInput {
  quantity: number;
  speed: DeliverySpeed;
  minPerRun: number;
  variancePercent: number;
  peakHoursBoost: boolean;
  /** Optional explicit run count used by per-service manual scheduling. */
  targetRuns?: number;
  maxPerRun?: number;
  minOrder?: number;
  maxOrder?: number;
}

export type CampaignDeliveryTime = 'auto' | '6h' | '12h' | '24h' | '48h' | 'custom';
export type CampaignRunMode = 'auto' | 'manual';

export interface CampaignRunPlanInput {
  quantity: number;
  minPerRun: number;
  maxPerRun: number;
  minOrder: number;
  maxOrder: number;
  variancePercent: number;
  peakHoursBoost: boolean;
  deliveryTime: CampaignDeliveryTime;
  runMode: CampaignRunMode;
  manualRuns: number;
  customHours?: number;
}

export interface ScheduledRun {
  run: number;
  quantity: number;
  afterMinutes: number;
}

export interface RunPlan {
  runs: ScheduledRun[];
  totalQuantity: number;
  intervalMinutes: number;
  durationMinutes: number;
}

const speedSettings: Record<DeliverySpeed, { targetChunk: number; intervalMinutes: number }> = {
  LOW: { targetChunk: 300, intervalMinutes: 60 },
  MEDIUM: { targetChunk: 600, intervalMinutes: 25 },
  HIGH: { targetChunk: 1_200, intervalMinutes: 8 },
};

function stableWeight(seed: number, index: number, variance: number): number {
  // Stable pseudo-random weights keep previews reproducible across renders.
  const raw = Math.sin((seed + 17) * (index + 1) * 12.9898) * 43758.5453;
  const noise = (raw - Math.floor(raw)) * 2 - 1;
  return Math.max(0.05, 1 + noise * (variance / 100));
}

function allocateBoundedQuantities(quantity: number, runCount: number, minPerRun: number, maxPerRun: number, variancePercent: number): number[] {
  const variance = Number.isFinite(variancePercent) ? Math.max(10, Math.min(50, variancePercent)) : 10;
  const weights = Array.from({ length: runCount }, (_, index) => stableWeight(quantity, index, variance));
  const allocation = Array.from({ length: runCount }, () => minPerRun);
  let remaining = quantity - runCount * minPerRun;
  let active = allocation.map((_, index) => index);

  while (remaining > 0 && active.length > 0) {
    const weightTotal = active.reduce((sum, index) => sum + weights[index], 0);
    const saturated = active.filter(index => (remaining * weights[index]) / weightTotal >= maxPerRun - allocation[index]);
    if (saturated.length > 0) {
      const saturatedSet = new Set(saturated);
      for (const index of saturated) {
        const capacity = maxPerRun - allocation[index];
        allocation[index] += capacity;
        remaining -= capacity;
      }
      active = active.filter(index => !saturatedSet.has(index));
      continue;
    }

    const shares = active.map(index => ({ index, exact: (remaining * weights[index]) / weightTotal }));
    for (const share of shares) {
      const units = Math.floor(share.exact);
      allocation[share.index] += units;
      remaining -= units;
    }
    const remainderOrder = shares
      .map(share => ({ ...share, fraction: share.exact - Math.floor(share.exact) }))
      .sort((left, right) => right.fraction - left.fraction || left.index - right.index);
    for (let i = 0; remaining > 0; i++, remaining--) allocation[remainderOrder[i % remainderOrder.length].index]++;
    break;
  }

  return allocation;
}

function balancedAllocation(quantity: number, runCount: number): number[] {
  const base = Math.floor(quantity / runCount);
  const remainder = quantity % runCount;
  return Array.from({ length: runCount }, (_, index) => base + (index < remainder ? 1 : 0));
}

/** Distributes an integer quantity across runs without dropping or inventing units. */
export function createRunPlan(input: RunPlanInput): RunPlan {
  const { quantity, speed, minPerRun, variancePercent, peakHoursBoost } = input;
  if (!Number.isInteger(quantity) || quantity < 1) throw new RangeError('Quantity must be a positive integer.');
  if (!Number.isInteger(minPerRun) || minPerRun < 1) throw new RangeError('Minimum per run must be a positive integer.');
  const maxPerRun = input.maxPerRun ?? quantity;
  const minOrder = input.minOrder ?? 1;
  const maxOrder = input.maxOrder ?? Number.MAX_SAFE_INTEGER;
  if (!Number.isInteger(maxPerRun) || maxPerRun < minPerRun) throw new RangeError('Provider maximum per run must be at least its minimum per run.');
  if (!Number.isInteger(minOrder) || minOrder < 1 || !Number.isInteger(maxOrder) || maxOrder < minOrder) throw new RangeError('Provider order limits are invalid.');
  if (quantity < minOrder || quantity > maxOrder) throw new RangeError(`Order quantity must be from ${minOrder.toLocaleString()} to ${maxOrder.toLocaleString()}.`);

  const setting = speedSettings[speed];
  const minRuns = Math.ceil(quantity / maxPerRun);
  const maxRuns = Math.floor(quantity / minPerRun);
  if (minRuns > maxRuns) {
    throw new RangeError(`This quantity cannot be split into runs between ${minPerRun.toLocaleString()} and ${maxPerRun.toLocaleString()} units. Choose different provider limits or quantity.`);
  }
  if (input.targetRuns !== undefined && (!Number.isInteger(input.targetRuns) || input.targetRuns < minRuns || input.targetRuns > maxRuns)) {
    throw new RangeError(`Manual run count must be from ${minRuns} to ${maxRuns} for ${quantity.toLocaleString()} units with provider run limits of ${minPerRun.toLocaleString()}–${maxPerRun.toLocaleString()}.`);
  }
  const desiredRuns = input.targetRuns ?? Math.max(minRuns, Math.ceil(quantity / setting.targetChunk));
  const runCount = Math.max(minRuns, Math.min(desiredRuns, maxRuns));
  let allocations = allocateBoundedQuantities(quantity, runCount, minPerRun, maxPerRun, variancePercent);
  if (allocations.reduce((sum, value) => sum + value, 0) !== quantity
      || allocations.some(value => !Number.isInteger(value) || value < minPerRun || value > maxPerRun)) {
    allocations = balancedAllocation(quantity, runCount);
  }
  if (allocations.reduce((sum, value) => sum + value, 0) !== quantity
      || allocations.some(value => !Number.isInteger(value) || value < minPerRun || value > maxPerRun)) {
    throw new Error('No valid allocation satisfies the provider run limits.');
  }

  const intervalMinutes = Math.max(1, Math.round(setting.intervalMinutes * (peakHoursBoost ? 0.75 : 1)));
  const runs = allocations.map((runQuantity, index) => ({ run: index + 1, quantity: runQuantity, afterMinutes: index * intervalMinutes }));
  const totalQuantity = runs.reduce((sum, run) => sum + run.quantity, 0);
  if (totalQuantity !== quantity || runs.some(run => run.quantity < minPerRun || run.quantity > maxPerRun)) throw new Error('Run plan invariant failed.');
  return { runs, totalQuantity, intervalMinutes, durationMinutes: (runCount - 1) * intervalMinutes };
}

/** Builds a stable per-service campaign schedule while keeping allocation invariants. */
export function createCampaignRunPlan(input: CampaignRunPlanInput): RunPlan {
  const manual = input.runMode === 'manual';
  const plan = createRunPlan({
    quantity: input.quantity,
    speed: 'MEDIUM',
    minPerRun: input.minPerRun,
    maxPerRun: input.maxPerRun,
    minOrder: input.minOrder,
    maxOrder: input.maxOrder,
    variancePercent: input.variancePercent,
    peakHoursBoost: false,
    ...(manual ? { targetRuns: input.manualRuns } : {}),
  });
  if (input.deliveryTime === 'auto') {
    const intervalMinutes = Math.max(1, Math.round(plan.intervalMinutes * (input.peakHoursBoost ? 0.75 : 1)));
    const runs = plan.runs.map((run, index) => ({ ...run, afterMinutes: index * intervalMinutes }));
    return { ...plan, runs, intervalMinutes, durationMinutes: Math.max(0, (runs.length - 1) * intervalMinutes) };
  }

  const requestedHours = input.deliveryTime === 'custom'
    ? (typeof input.customHours === 'number' ? input.customHours : Number.NaN)
    : Number(input.deliveryTime.slice(0, -1));
  if (!Number.isFinite(requestedHours) || requestedHours < 1 || requestedHours > 168) {
    throw new RangeError('Custom delivery time must be between 1 and 168 hours.');
  }
  const requestedMinutes = Math.round(requestedHours * 60 * (input.peakHoursBoost ? 0.75 : 1));
  const intervalMinutes = Math.max(1, Math.ceil(requestedMinutes / plan.runs.length));
  const runs = plan.runs.map((run, index) => ({ ...run, afterMinutes: (index + 1) * intervalMinutes }));
  return { ...plan, runs, intervalMinutes, durationMinutes: runs.length * intervalMinutes };
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours} hr ${remainder} min` : `${hours} hr`;
}
