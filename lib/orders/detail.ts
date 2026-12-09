import type { LegState, OrderDetail, OrderLeg, OrderRefund, OrderState, RefundQuote, RefundReason, RefundState } from '../../types/order.ts';
import { QUOTE_BLOCK_REASONS } from '../../types/order.ts';
import { canCancelBeforePayment, nextPollDelay } from '../trips/flow.ts';

export const ORDER_STATE_TEXT: Record<OrderState, string> = {
  HOLDING: 'Đang giữ chỗ', NEEDS_REPLACEMENT: 'Cần thay dịch vụ', AWAITING_PAYMENT: 'Chờ thanh toán', PAID: 'Đã thanh toán',
  CONFIRMING: 'Đang xác nhận', CONFIRMED: 'Đã xác nhận', PARTIALLY_CONFIRMED: 'Xác nhận một phần', COMPENSATING: 'Đang hủy và hoàn tiền',
  EXPIRED: 'Đã hết hạn', FAILED: 'Không hoàn tất', CANCELLED: 'Đã hủy', REFUNDED: 'Đã hoàn tiền',
};

export const REFUND_STATE_TEXT: Record<RefundState, string> = {
  REQUESTED: 'Đang xử lý', SUCCEEDED: 'Đã hoàn tiền', FAILED: 'Hoàn tiền thất bại', REVIEW_REQUIRED: 'Đang chờ kiểm tra',
};

export const REFUND_REASON_TEXT: Record<RefundReason, string> = {
  GUEST_CANCEL: 'Bạn hủy dịch vụ', PROVIDER_CANCELLED: 'Nhà cung cấp hủy', COMPENSATION: 'Hủy đơn do dịch vụ bắt buộc thất bại',
  CONFIRM_FAILED: 'Dịch vụ không xác nhận được', LATE_PAYMENT: 'Hoàn lại khoản thanh toán sau hạn giữ chỗ hoặc đang kiểm tra',
};

export const QUOTE_BLOCK_TEXT: Record<typeof QUOTE_BLOCK_REASONS[number], string> = {
  SERVICE_STARTED: 'Dịch vụ đã bắt đầu nên không thể hủy.',
  NOT_CANCELLABLE: 'Chính sách của nhà cung cấp không cho phép hủy.',
  NOT_CONFIRMED: 'Dịch vụ chưa được xác nhận.',
};

export const TRANSITION_TEXT: Record<string, string> = {
  CHECKOUT: 'Tạo đơn', ALL_HELD: 'Đã giữ chỗ tất cả dịch vụ', HOLD_FAILED: 'Không giữ được chỗ', HOLD_SUCCEEDED: 'Giữ chỗ thành công',
  REPLACED: 'Đã thay dịch vụ', DROPPED: 'Đã bỏ dịch vụ', EXPIRED: 'Hết hạn giữ chỗ', OWNER_CANCELLED: 'Bạn đã hủy đơn',
  PAYMENT_SUCCEEDED: 'Thanh toán thành công', LATE_PAYMENT: 'Thanh toán sau hạn', CONFIRM_STARTED: 'Bắt đầu xác nhận',
  CONFIRMED: 'Đã xác nhận', CONFIRM_FAILED: 'Không xác nhận được', ALL_CONFIRMED: 'Đã xác nhận tất cả dịch vụ',
  OPTIONAL_CONFIRM_FAILED: 'Dịch vụ không bắt buộc không xác nhận được', REQUIRED_CONFIRM_FAILED: 'Dịch vụ bắt buộc không xác nhận được',
  RELEASED: 'Đã nhả chỗ', GUEST_CANCELLED: 'Bạn đã hủy dịch vụ', COMPENSATION_CANCELLED: 'Hủy do hoàn tiền toàn đơn',
  PROVIDER_CANCELLED: 'Nhà cung cấp đã hủy', REFUNDS_COMPLETED: 'Đã hoàn tất hoàn tiền', ADMIN_REVIEW: 'Đang được hỗ trợ kiểm tra',
  ADMIN_PAYMENT_CONFIRMED: 'Thanh toán đã được xác nhận', ADMIN_PAYMENT_REFUNDED: 'Thanh toán đã được hoàn lại',
  ADMIN_REFUND_REEXECUTED: 'Hoàn tiền đang được xử lý lại', ADMIN_LOYALTY_REDRIVEN: 'Điểm thưởng đang được xử lý lại',
  ADMIN_ATTENTION_ACKNOWLEDGED: 'Hỗ trợ đã ghi nhận',
};

export type Voice = 'GUEST' | 'ADMIN';

const ADMIN_TRANSITION_TEXT: Record<string, string> = {
  OWNER_CANCELLED: 'Khách đã hủy đơn', GUEST_CANCELLED: 'Khách đã hủy dịch vụ', ADMIN_REVIEW: 'Đang chờ kiểm tra',
  LATE_PAYMENT: 'Thanh toán sau hạn hoặc hoàn tiền sau kiểm tra', ADMIN_PAYMENT_CONFIRMED: 'Quản trị viên xác nhận thanh toán',
  ADMIN_PAYMENT_REFUNDED: 'Quản trị viên hoàn tiền thanh toán', ADMIN_REFUND_REEXECUTED: 'Quản trị viên chạy lại hoàn tiền',
  ADMIN_LOYALTY_REDRIVEN: 'Quản trị viên chạy lại điểm thưởng', ADMIN_ATTENTION_ACKNOWLEDGED: 'Quản trị viên đã ghi nhận',
};

const ADMIN_REFUND_REASON_TEXT: Partial<Record<RefundReason, string>> = {
  GUEST_CANCEL: 'Khách hủy dịch vụ', LATE_PAYMENT: 'Thanh toán sau hạn hoặc hoàn tiền sau kiểm tra',
};

export const transitionText = (reason: string, voice: Voice = 'GUEST'): string =>
  (voice === 'ADMIN' ? ADMIN_TRANSITION_TEXT[reason] : undefined) ?? TRANSITION_TEXT[reason] ?? 'Cập nhật trạng thái';

export const refundReasonText = (reason: RefundReason, voice: Voice = 'GUEST'): string =>
  (voice === 'ADMIN' ? ADMIN_REFUND_REASON_TEXT[reason] : undefined) ?? REFUND_REASON_TEXT[reason];

export const hasOpenRefund = (order: Pick<OrderDetail, 'refunds'>): boolean => order.refunds.some(r => r.state === 'REQUESTED');

const REFUND_POLL_MS = 5000;

/** Manual refunds can wait on an admin for a long time, so refund-only polling is slower than saga polling. */
export function nextDetailPollDelay(order: Pick<OrderDetail, 'state' | 'legs' | 'expiresAt' | 'refunds'>, now: number, intervalMs = 2000): number | null {
  const saga = nextPollDelay(order, now, intervalMs);
  if (saga !== null) return saga;
  return hasOpenRefund(order) ? REFUND_POLL_MS : null;
}

/** Orders that have not been paid yet are managed on the checkout page. */
export const orderHref = (order: Pick<OrderDetail, 'id' | 'state'>): string =>
  `/orders/${encodeURIComponent(order.id)}${canCancelBeforePayment(order.state) ? '/checkout' : ''}`;

export const orderHrefFor = (id: string, state: OrderState): string => orderHref({ id, state });

export const isSettledOrder = (state: OrderState): boolean => state === 'CONFIRMED' || state === 'PARTIALLY_CONFIRMED';

/** Whether to offer the cancel action; the refund quote and the server still decide the outcome. */
export function canOfferLegCancel(order: Pick<OrderDetail, 'state'>, leg: Pick<OrderLeg, 'state' | 'pendingAction'>): boolean {
  return isSettledOrder(order.state) && leg.state === 'CONFIRMED' && leg.pendingAction === null;
}

export function canOfferOrderCancel(order: Pick<OrderDetail, 'state' | 'legs'>): boolean {
  return isSettledOrder(order.state) && order.legs.some(l => canOfferLegCancel(order, l));
}

export interface QuoteView {
  total: number;
  points: number;
  cancellable: boolean;
  blocked: Array<{ legId: string; text: string }>;
}

export function describeQuote(quote: RefundQuote): QuoteView {
  const blocked = quote.legs.filter(l => !l.cancellable)
    .map(l => ({ legId: l.legId, text: QUOTE_BLOCK_TEXT[l.reason as keyof typeof QUOTE_BLOCK_TEXT] ?? 'Dịch vụ này không thể hủy.' }));
  const open = quote.legs.filter(l => l.cancellable);
  return {
    total: quote.totalRefundable,
    points: open.reduce((sum, l) => sum + l.pointsToReturn, 0),
    cancellable: open.length > 0,
    blocked,
  };
}

export const refundsForLeg = (order: Pick<OrderDetail, 'refunds'>, legId: string): OrderRefund[] => order.refunds.filter(r => r.legId === legId);

export const legStateIsFinal = (state: LegState): boolean => ['DROPPED', 'RELEASED', 'CONFIRM_FAILED', 'CANCELLED'].includes(state);
