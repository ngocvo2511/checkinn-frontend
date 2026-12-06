import type { AttentionReason, ManualRefundState, OrderDetail, PaymentResolution } from '../../types/order.ts';

export const ATTENTION_TEXT: Record<AttentionReason, string> = {
  COMPENSATION_STUCK: 'Hủy đơn và hoàn tiền bị kẹt',
  CONFIRM_STUCK: 'Xác nhận dịch vụ bị kẹt',
  REFUND_FAILED: 'Hoàn tiền thất bại',
  REFUND_REVIEW_REQUIRED: 'Hoàn tiền cần kiểm tra',
  PAYMENT_REVIEW_REQUIRED: 'Thanh toán cần kiểm tra',
  GUEST_CANCEL_STUCK: 'Khách hủy dịch vụ nhưng chưa hủy được',
  PROVIDER_CANCELLED_WHILE_CONFIRMING: 'Nhà cung cấp hủy khi đang xác nhận',
  LOYALTY_REVIEW_REQUIRED: 'Lệnh điểm thưởng cần kiểm tra',
};

export const MANUAL_REFUND_TEXT: Record<ManualRefundState, string> = { PENDING: 'Chờ xử lý', SUCCEEDED: 'Đã hoàn', FAILED: 'Thất bại' };

export type RefundDecision = { ok: true; value: string } | { ok: false; message: string };

const clean = (input: string) => input.trim();

export function validateExternalRef(input: string): RefundDecision {
  const value = clean(input);
  if (!value) return { ok: false, message: 'Nhập mã tham chiếu giao dịch hoàn tiền.' };
  if (value.length > 200) return { ok: false, message: 'Mã tham chiếu tối đa 200 ký tự.' };
  return { ok: true, value };
}

export function validateFailureReason(input: string): RefundDecision {
  const value = clean(input);
  if (!value) return { ok: false, message: 'Nhập lý do hoàn tiền thất bại.' };
  if (value.length > 500) return { ok: false, message: 'Lý do tối đa 500 ký tự.' };
  return { ok: true, value };
}

export const adminOrderHref = (orderId: string): string => `/admin/orders/${encodeURIComponent(orderId)}`;

export const PAYMENT_RESOLUTION_TEXT: Record<PaymentResolution, string> = {
  CONFIRM_PAID: 'Xác nhận đã thanh toán',
  REFUND: 'Hoàn tiền cho khách',
};

export function validateAdminNote(input: string): RefundDecision {
  const value = clean(input);
  if (!value) return { ok: false, message: 'Nhập ghi chú xử lý.' };
  if (value.length > 500) return { ok: false, message: 'Ghi chú tối đa 500 ký tự.' };
  return { ok: true, value };
}

const ACKNOWLEDGEABLE_TRANSITIONS = ['GUEST_CANCEL_REFUSED', 'PROVIDER_CANCELLED_WHILE_CONFIRMING'];

export interface AdminActionTargets {
  reviewPaymentIds: string[];
  failedRefunds: { id: string; executionNo: number }[];
  canRedriveLoyalty: boolean;
  canAcknowledge: boolean;
}

/** The detail DTO does not say which loyalty command or attention cause is open, so those actions follow needsReview and the server answers 409/no-op otherwise. */
export function adminActionTargets(order: Pick<OrderDetail, 'payments' | 'refunds' | 'needsReview' | 'transitions'>): AdminActionTargets {
  return {
    reviewPaymentIds: order.payments.filter(p => p.state === 'REVIEW_REQUIRED').map(p => p.id),
    failedRefunds: order.refunds.filter(r => r.state === 'FAILED').map(r => ({ id: r.id, executionNo: r.executionNo ?? 1 })),
    canRedriveLoyalty: order.needsReview,
    // A guest cancel refused by the provider leaves the order unflagged, so needsReview alone would hide A9.
    canAcknowledge: order.needsReview || order.transitions.some(t => ACKNOWLEDGEABLE_TRANSITIONS.includes(t.reason)),
  };
}
