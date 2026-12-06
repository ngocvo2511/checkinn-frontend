import { FINAL_ORDER_STATES, type LegState, type OrderDetail, type OrderLeg, type OrderState } from '../../types/order.ts';
import type { SellableTripItemType, TripDay, TripItem } from '../../types/trip.ts';

export const defaultRequired = (type: SellableTripItemType): boolean => type !== 'TOUR_DEPARTURE';

export const isSellableItem = (item: TripItem): item is Extract<TripItem, { type: SellableTripItemType }> =>
  item.type === 'HOTEL_STAY' || item.type === 'BUS_DEPARTURE' || item.type === 'TOUR_DEPARTURE';

/** Items already in a live order cannot be checked out again until that order is final. */
export const isCheckoutEligible = (item: TripItem): boolean => isSellableItem(item) && item.activeOrderId === null;

export function checkoutItemIds(days: TripDay[], selected: ReadonlySet<string>): string[] {
  return days.flatMap(day => day.items).filter(item => selected.has(item.id) && isCheckoutEligible(item)).map(item => item.id);
}

/** Dates are YYYY-MM-DD, so lexical order is chronological. */
export function datesBetween(start: string, end: string): string[] {
  const dates: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`).getTime();
  while (cursor.getTime() <= last && dates.length < 31) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function moveId(ids: readonly string[], id: string, delta: -1 | 1): string[] {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return [...ids];
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/**
 * One Idempotency-Key per checkout attempt: the same input keeps its key across retries so the server
 * replays the same order; a different input gets a new key because the server rejects a reused key with new input.
 */
export function createCheckoutAttempt(newKey: () => string) {
  let signature: string | null = null;
  let key: string | null = null;
  return {
    keyFor(input: { tripId: string; itemIds: readonly string[]; contact: { fullName: string; email: string; phone: string } }): string {
      const next = JSON.stringify([input.tripId, [...input.itemIds].sort(), input.contact.fullName, input.contact.email, input.contact.phone]);
      if (key === null || next !== signature) { signature = next; key = newKey(); }
      return key;
    },
    reset() { signature = null; key = null; },
  };
}

const ACTIVE_POLL_STATES: readonly OrderState[] = ['HOLDING', 'PAID', 'CONFIRMING', 'COMPENSATING'];

export function shouldPollOrder(order: Pick<OrderDetail, 'state' | 'legs'>): boolean {
  return ACTIVE_POLL_STATES.includes(order.state) || order.legs.some(leg => leg.pendingAction !== null);
}

export const isFinalOrder = (state: OrderState): boolean => FINAL_ORDER_STATES.includes(state);

export const canCancelBeforePayment = (state: OrderState): boolean =>
  state === 'HOLDING' || state === 'NEEDS_REPLACEMENT' || state === 'AWAITING_PAYMENT';

/** A captured payment parked for support: the backend refuses further payment, points and cancel calls with 409 PAYMENT_IN_PROGRESS. */
export const isPaymentUnderReview = (order: Pick<OrderDetail, 'state' | 'payments'>): boolean =>
  canCancelBeforePayment(order.state) && order.payments.some(p => p.state === 'REVIEW_REQUIRED');

export const PAYMENT_REVIEW_NOTICE = {
  title: 'Đã nhận thanh toán, đang được kiểm tra',
  detail: 'Chúng tôi đã nhận được thanh toán của bạn và đội hỗ trợ đang kiểm tra. Bạn không cần thanh toán thêm; vui lòng liên hệ hỗ trợ nếu cần.',
} as const;

export function remainingMs(expiresAt: string | null, now: number): number | null {
  if (!expiresAt) return null;
  const at = Date.parse(expiresAt);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${two(minutes)}:${two(seconds)}`;
}

/** Legs replaced by a newer leg stay in the audit history but are not shown as current items. */
export const currentLegs = (order: Pick<OrderDetail, 'legs'>): OrderLeg[] => order.legs.filter(leg => leg.replacedByLegId === null);

const LIVE_LEG_STATES: readonly LegState[] = ['PENDING', 'HELD', 'HOLD_FAILED'];

export type DropBlock = 'NOT_FAILED' | 'REQUIRED' | 'NO_LEGS_LEFT';

/** Mirrors the server's drop rules so the UI explains a refusal before asking; the server still decides. */
export function dropBlock(order: Pick<OrderDetail, 'state' | 'legs'>, leg: OrderLeg): DropBlock | null {
  if (leg.state !== 'HOLD_FAILED' || order.state !== 'NEEDS_REPLACEMENT') return 'NOT_FAILED';
  if (leg.required) return 'REQUIRED';
  const others = currentLegs(order).filter(other => other.id !== leg.id && LIVE_LEG_STATES.includes(other.state));
  return others.length === 0 ? 'NO_LEGS_LEFT' : null;
}

export const canReplace = (order: Pick<OrderDetail, 'state' | 'replacementsRemaining'>, leg: OrderLeg): boolean =>
  leg.state === 'HOLD_FAILED' && order.state === 'NEEDS_REPLACEMENT' && order.replacementsRemaining > 0;

export const FAILURE_TEXT: Record<string, string> = {
  CONFLICT: 'Dịch vụ này vừa hết chỗ.',
  NOT_SELLABLE: 'Dịch vụ này không còn được mở bán.',
  PRICE_CHANGED: 'Giá dịch vụ đã thay đổi.',
  HOLD_EXPIRED: 'Thời gian giữ chỗ đã hết.',
  PROVIDER_ERROR: 'Nhà cung cấp chưa phản hồi được.',
};

export const DROP_BLOCK_TEXT: Record<DropBlock, string> = {
  NOT_FAILED: 'Chỉ có thể bỏ dịch vụ giữ chỗ không thành công.',
  REQUIRED: 'Dịch vụ này là bắt buộc nên không thể bỏ. Hãy chọn dịch vụ thay thế hoặc hủy đơn.',
  NO_LEGS_LEFT: 'Đơn phải còn ít nhất một dịch vụ. Hãy thay thế dịch vụ hoặc hủy đơn.',
};

/** After the deadline passes the server expires the order on its own schedule; keep polling until it says so. */
export function awaitingServerExpiry(order: Pick<OrderDetail, 'state' | 'expiresAt'>, now: number): boolean {
  return canCancelBeforePayment(order.state) && remainingMs(order.expiresAt, now) === 0;
}

/** The payment URL comes from the API, but only an https URL may be navigated to. */
export function safePaymentUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch { return null; }
}

export const vietnamDate = (iso: string): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(iso));

/** Delay before the next order read, or null when nothing more is expected to change without user action. */
export function nextPollDelay(order: Pick<OrderDetail, 'state' | 'legs' | 'expiresAt'>, now: number, intervalMs = 2000): number | null {
  if (shouldPollOrder(order) || awaitingServerExpiry(order, now)) return intervalMs;
  const left = canCancelBeforePayment(order.state) ? remainingMs(order.expiresAt, now) : null;
  return left !== null && left > 0 ? left + 1000 : null;
}

export type PollFailure = 'LOGIN' | 'RETRY' | 'STOP';

export function pollFailure(code: string): PollFailure {
  if (code === 'UNAUTHORIZED' || code === 'FORBIDDEN') return 'LOGIN';
  if (code === 'NETWORK' || code === 'TIMEOUT' || code === 'UNAVAILABLE') return 'RETRY';
  return 'STOP';
}

export const isLatePayment = (outcome: string, orderState: string): boolean =>
  outcome === 'SUCCEEDED' && ['EXPIRED', 'CANCELLED', 'REFUNDED'].includes(orderState);
