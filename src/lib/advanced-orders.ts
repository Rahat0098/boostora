import type { OrderEntryInput } from './order-validation';
import type { DeliverySpeed } from './order-scheduling';

export interface MassOrderEntry extends OrderEntryInput { id: string; price: number }

export type StartCondition = 'immediate_preview' | 'scheduled';
export type EndCondition = 'repeat_count' | 'end_at';

export interface AutoBoostDraft extends OrderEntryInput {
  quantityPerRun: number;
  repeatCount: number;
  deliveryIntervalMinutes: number;
  startCondition: StartCondition;
  startAt?: string;
  endCondition: EndCondition;
  endAt?: string;
  speed: DeliverySpeed;
  pricePerRun: number;
}

export interface OrderPreviewResult {
  previewId: string;
  itemCount: number;
  totalQuantity: number;
  estimatedCost: number;
  submitted: false;
  note: 'Development preview only; no order was submitted and no wallet was charged.';
}

export interface OrderPreviewService {
  previewMassOrder(entries: MassOrderEntry[]): OrderPreviewResult;
  previewAutoBoost(draft: AutoBoostDraft, effectiveRepeats: number): OrderPreviewResult;
}

/** Preview adapter only; it never persists, submits, or charges. */
export class DevelopmentOrderPreviewAdapter implements OrderPreviewService {
  previewMassOrder(entries: MassOrderEntry[]): OrderPreviewResult {
    return this.result(entries.length, entries.reduce((sum, entry) => sum + entry.quantity, 0), entries.reduce((sum, entry) => sum + entry.price, 0));
  }
  previewAutoBoost(draft: AutoBoostDraft, effectiveRepeats: number): OrderPreviewResult {
    return this.result(effectiveRepeats, draft.quantityPerRun * effectiveRepeats, draft.pricePerRun * effectiveRepeats);
  }
  private result(itemCount: number, totalQuantity: number, estimatedCost: number): OrderPreviewResult {
    return { previewId: `PREVIEW-${Date.now()}`, itemCount, totalQuantity, estimatedCost, submitted: false, note: 'Development preview only; no order was submitted and no wallet was charged.' };
  }
}

export const orderPreviewService: OrderPreviewService = new DevelopmentOrderPreviewAdapter();
