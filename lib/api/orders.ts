import type {
  AdminAttentionAck, AdminAttentionOrder, AdminLoyaltyRedrive, AdminPaymentResolution, AdminPaymentResolutionInput, AdminRefundExecution,
  AdminRefundItem, CancelInput, CheckoutInput, LegReplacement, LegType, ManualRefundState,
  OrderDetail, OrderLeg, OrderState, OrderSummary, RefundQuote, VnPayPaymentStart, VnPayReturnResult,
} from '../../types/order.ts';
import {
  ATTENTION_REASONS, CANCEL_INITIATORS, LEG_FAILURE_CODES, LEG_STATES, LEG_TYPES, LOYALTY_COMMAND_KINDS,
  MANUAL_REFUND_STATES, ORDER_STATES, PAYMENT_RESOLUTIONS, PAYMENT_STATES, PENDING_ACTIONS, POINTS_STATES, QUOTE_BLOCK_REASONS, REFUND_REASONS, REFUND_STATES,
} from '../../types/order.ts';
import type { Page } from '../../types/travel.ts';
import { isCount, isObject, isPage, isText, query, travelRequest } from './travel-request.ts';
import {
  isBusDisplay, isBusSelection, isDate, isHotelDisplay, isHotelSelection, isNullableCount, isNullableText,
  isTourDisplay, isTourSelection, TRIP_MESSAGES,
} from './trips.ts';

export const ORDER_MESSAGES: Record<string, string> = {
  ...TRIP_MESSAGES,
  IDEMPOTENCY_KEY_REQUIRED: 'Không thể tạo đơn lúc này. Vui lòng tải lại trang rồi thử lại.',
  IDEMPOTENCY_CONFLICT: 'Yêu cầu đặt chỗ này đã được gửi với nội dung khác. Hãy tải lại rồi thử lại.',
  NO_SELLABLE_ITEMS: 'Hãy chọn ít nhất một dịch vụ có thể đặt (khách sạn, xe khách hoặc tour).',
  ITEM_IN_ACTIVE_ORDER: 'Một số mục đã nằm trong đơn đang xử lý. Hãy hoàn tất hoặc hủy đơn đó trước.',
  LEG_NOT_REPLACEABLE: 'Chỉ có thể thay dịch vụ chưa giữ chỗ được khi đơn đang chờ thay thế.',
  REPLACEMENT_LIMIT_REACHED: 'Đơn đã dùng hết 2 lần thay thế. Bạn chỉ có thể bỏ dịch vụ không bắt buộc hoặc hủy đơn.',
  LEG_REQUIRED: 'Dịch vụ này là bắt buộc nên không thể bỏ. Hãy chọn dịch vụ thay thế hoặc hủy đơn.',
  LEG_NOT_DROPPABLE: 'Chỉ có thể bỏ dịch vụ chưa giữ chỗ được khi đơn đang chờ thay thế.',
  NO_LEGS_LEFT: 'Đơn phải còn ít nhất một dịch vụ. Hãy hủy đơn nếu không muốn tiếp tục.',
  ORDER_EXPIRED: 'Đơn đã hết thời gian giữ chỗ.',
  ORDER_NOT_AWAITING_PAYMENT: 'Chỉ có thể dùng điểm khi đơn đang chờ thanh toán.',
  PAYMENT_IN_PROGRESS: 'Đơn đang có một khoản thanh toán chưa xử lý xong (đang mở hoặc đang được kiểm tra). Hãy tải lại đơn để xem trạng thái mới nhất.',
  INSUFFICIENT_POINTS: 'Số điểm khả dụng không đủ.',
  POINTS_RECONCILIATION_REQUIRED: 'Tài khoản điểm cần được đối soát trước khi sử dụng. Vui lòng liên hệ hỗ trợ.',
  ORDER_NOT_PAYABLE: 'Đơn chưa sẵn sàng để thanh toán.',
  PAYMENT_PROVIDER_UNAVAILABLE: 'Cổng thanh toán đang tạm gián đoạn. Vui lòng thử lại sau.',
  ORDER_NOT_CANCELLABLE: 'Đơn không thể hủy ở trạng thái hiện tại.',
  LEG_NOT_CANCELLABLE: 'Dịch vụ này không thể hủy nữa.',
  REFUND_QUOTE_CHANGED: 'Số tiền hoàn đã thay đổi. Hãy xem lại số tiền hoàn trước khi hủy.',
  REFUND_ALREADY_DECIDED: 'Yêu cầu đã được xử lý bởi người khác.',
  INVALID_CALLBACK: 'Kết quả thanh toán không hợp lệ.',
  PAYMENT_NOT_FOUND: 'Không tìm thấy lượt thanh toán.',
  PAYMENT_NOT_UNDER_REVIEW: 'Khoản thanh toán này không còn chờ kiểm tra.',
  PAYMENT_ALREADY_RESOLVED: 'Khoản thanh toán đã được xử lý theo cách khác.',
  PAYMENT_NOT_CAPTURED: 'Cổng thanh toán chưa ghi nhận thu tiền nên không thể xác nhận đã thanh toán.',
  PAYMENT_AMOUNT_MISMATCH: 'Số tiền thanh toán không khớp nên chỉ có thể hoàn tiền.',
  REFUND_NOT_FAILED: 'Chỉ có thể thực hiện lại khoản hoàn tiền đã thất bại.',
  REFUND_EXECUTION_CHANGED: 'Khoản hoàn tiền đã thay đổi. Hãy tải lại rồi thử lại.',
  NOTHING_TO_ACKNOWLEDGE: 'Đơn không còn vấn đề nào cần xác nhận đã xem.',
  ATTENTION_ALREADY_ACKNOWLEDGED: 'Đơn đã được xác nhận đã xem với ghi chú khác.',
};

const orders = travelRequest('/api/orders', ORDER_MESSAGES);
const admin = travelRequest('/api/admin/orders', ORDER_MESSAGES);

const oneOf = <T extends string>(values: readonly T[]) => (v: unknown): v is T => values.includes(v as T);
const nullableOneOf = <T extends string>(values: readonly T[]) => (v: unknown) => v === null || values.includes(v as T);
const isOrderState = oneOf<OrderState>(ORDER_STATES);
const isMoney = isCount;
const isExecutionNo = (v: unknown) => isCount(v) && (v as number) >= 1;
const isOptionalExecutionNo = (v: unknown) => v === undefined || isExecutionNo(v);
const isNullableObject = (check: (v: unknown) => boolean) => (v: unknown) => v === null || check(v);
const listOfAll = (check: (v: unknown) => boolean) => (v: unknown) => Array.isArray(v) && v.every(check);

const LEG_SHAPES: Record<LegType, { selection: (v: unknown) => boolean; display: (v: unknown) => boolean }> = {
  HOTEL: { selection: isHotelSelection, display: isHotelDisplay },
  BUS: { selection: isBusSelection, display: isBusDisplay },
  TOUR: { selection: isTourSelection, display: isTourDisplay },
};

const isAllocation = (v: unknown) => isObject(v) && isMoney(v.grossAmount) && isMoney(v.discountAmount)
  && isMoney(v.netAmount) && isMoney(v.refundedAmount) && isCount(v.pointsAllocated)
  && v.netAmount === (v.grossAmount as number) - (v.discountAmount as number)
  && (v.refundedAmount as number) <= (v.netAmount as number);

export const isOrderLeg = (v: unknown): v is OrderLeg => {
  if (!isObject(v) || !oneOf(LEG_TYPES)(v.type)) return false;
  const shape = LEG_SHAPES[v.type as LegType];
  return isText(v.id) && oneOf(LEG_STATES)(v.state) && typeof v.required === 'boolean'
    && isNullableText(v.tripItemId) && isNullableText(v.replacesLegId) && isNullableText(v.replacedByLegId)
    && shape.selection(v.selection) && shape.display(v.display)
    && isNullableCount(v.unitPrice) && isNullableCount(v.totalPrice) && isNullableText(v.holdExpiresAt)
    && isNullableText(v.policyCode) && isNullableCount(v.policyVersion)
    && nullableOneOf(LEG_FAILURE_CODES)(v.failureCode) && nullableOneOf(CANCEL_INITIATORS)(v.cancelInitiator)
    && isNullableText(v.cancelReason) && isNullableObject(isAllocation)(v.allocation)
    && nullableOneOf(PENDING_ACTIONS)(v.pendingAction)
    && isNullableText(v.serviceStartsAt) && isNullableText(v.serviceEndsAt) && isNullableText(v.completedAt);
};

const isPoints = (v: unknown) => isObject(v) && isCount(v.points) && isMoney(v.discountAmount) && oneOf(POINTS_STATES)(v.state);

const isPayment = (v: unknown) => isObject(v) && isText(v.id) && oneOf(PAYMENT_STATES)(v.state) && isMoney(v.amount)
  && isText(v.expiresAt) && isNullableText(v.paidAt) && typeof v.late === 'boolean' && isText(v.createdAt);

const isRefund = (v: unknown) => isObject(v) && isText(v.id) && isNullableText(v.legId) && isMoney(v.amount)
  && isCount(v.pointsReturned) && oneOf(REFUND_REASONS)(v.reason) && oneOf(REFUND_STATES)(v.state)
  && isNullableText(v.externalRef) && isOptionalExecutionNo(v.executionNo) && isText(v.createdAt)
  && isNullableText(v.completedAt);

const isTransition = (v: unknown) => isObject(v) && (v.entity === 'ORDER' || v.entity === 'LEG')
  && (v.entity === 'LEG' ? isText(v.legId) : v.legId === null)
  && isNullableText(v.fromState) && isText(v.toState) && isText(v.reason) && isText(v.occurredAt);

const isContact = (v: unknown) => isObject(v) && isText(v.fullName) && isText(v.email) && isText(v.phone);

export const isOrderSummary = (v: unknown): v is OrderSummary => isObject(v) && isText(v.id) && isNullableText(v.tripId)
  && isText(v.title) && isOrderState(v.state) && v.currency === 'VND' && isMoney(v.netAmount) && isMoney(v.refundedAmount)
  && isCount(v.legCount) && listOfAll(oneOf(LEG_TYPES))(v.legTypes)
  && (v.firstServiceDate === null || isDate(v.firstServiceDate)) && isNullableText(v.expiresAt)
  && isText(v.createdAt) && isText(v.updatedAt);

export const isOrderDetail = (v: unknown): v is OrderDetail => isObject(v) && isText(v.id) && isNullableText(v.tripId)
  && isText(v.title) && isOrderState(v.state) && v.currency === 'VND'
  && isMoney(v.grossAmount) && isMoney(v.discountAmount) && isMoney(v.netAmount) && isMoney(v.refundedAmount)
  && v.netAmount === (v.grossAmount as number) - (v.discountAmount as number)
  && isNullableObject(isPoints)(v.points) && isNullableText(v.expiresAt)
  && isCount(v.replacementsUsed) && isCount(v.replacementsRemaining) && typeof v.needsReview === 'boolean'
  && isContact(v.contact) && isNullableText(v.paidAt) && isText(v.createdAt) && isText(v.updatedAt)
  && listOfAll(isOrderLeg)(v.legs) && listOfAll(isPayment)(v.payments) && listOfAll(isRefund)(v.refunds)
  && listOfAll(isTransition)(v.transitions);

const isPaymentStart = (v: unknown): v is VnPayPaymentStart => isObject(v) && isText(v.paymentId)
  && isText(v.paymentUrl) && /^https:\/\//.test(v.paymentUrl as string) && isMoney(v.amount) && isText(v.expiresAt);

const isReturnResult = (v: unknown): v is VnPayReturnResult => isObject(v) && isText(v.orderId) && isText(v.paymentId)
  && oneOf(['SUCCEEDED', 'FAILED', 'REVIEW_REQUIRED'] as const)(v.outcome) && isOrderState(v.orderState);

const isQuoteLeg = (v: unknown) => isObject(v) && isText(v.legId) && oneOf(LEG_TYPES)(v.type)
  && isMoney(v.netAmount) && isMoney(v.alreadyRefunded) && isMoney(v.providerRefundable) && isMoney(v.refundableAmount)
  && (v.refundableAmount as number) <= (v.netAmount as number) - (v.alreadyRefunded as number)
  && isCount(v.pointsToReturn) && isNullableText(v.policyCode) && isNullableCount(v.policyVersion)
  && typeof v.cancellable === 'boolean' && (v.cancellable ? v.reason === null : oneOf(QUOTE_BLOCK_REASONS)(v.reason));

export const isRefundQuote = (v: unknown): v is RefundQuote => isObject(v) && isText(v.orderId) && v.currency === 'VND'
  && isText(v.quotedAt) && isMoney(v.totalRefundable) && listOfAll(isQuoteLeg)(v.legs);

export const isAdminRefundItem = (v: unknown): v is AdminRefundItem => isObject(v) && isText(v.requestId)
  && isText(v.refundId) && isText(v.orderId) && isNullableText(v.legId) && isText(v.ownerUserId) && isMoney(v.amount)
  && v.currency === 'VND' && oneOf(REFUND_REASONS)(v.reason) && oneOf(MANUAL_REFUND_STATES)(v.state)
  && oneOf(REFUND_STATES)(v.refundState) && isNullableText(v.externalRef) && isNullableText(v.failureReason)
  && isObject(v.payment) && isText(v.payment.paymentId) && isNullableText(v.payment.paidAt) && isMoney(v.payment.amount)
  && isNullableText(v.payment.providerTransactionNo) && isOptionalExecutionNo(v.executionNo)
  && isText(v.createdAt) && isNullableText(v.decidedAt) && isNullableText(v.decidedBy);

export const isAdminAttentionOrder = (v: unknown): v is AdminAttentionOrder => isObject(v) && isText(v.orderId)
  && isText(v.ownerUserId) && isText(v.title) && isOrderState(v.state)
  && Array.isArray(v.reasons) && v.reasons.length > 0 && v.reasons.every(oneOf(ATTENTION_REASONS))
  && isNullableText(v.reviewReason) && isMoney(v.netAmount) && isMoney(v.refundedAmount) && isMoney(v.openRefundAmount)
  && isText(v.updatedAt);

export const isAdminPaymentResolution = (v: unknown): v is AdminPaymentResolution => isObject(v) && isText(v.orderId)
  && isText(v.paymentId) && oneOf(PAYMENT_RESOLUTIONS)(v.resolution) && isText(v.note) && isNullableText(v.refundId)
  && isText(v.resolvedAt) && isText(v.resolvedBy) && oneOf(PAYMENT_STATES)(v.paymentState)
  && typeof v.late === 'boolean' && isOrderState(v.orderState) && typeof v.reviewCleared === 'boolean';

export const isAdminRefundExecution = (v: unknown): v is AdminRefundExecution => isObject(v) && isText(v.refundId)
  && isText(v.orderId) && isNullableText(v.legId) && isMoney(v.amount) && v.currency === 'VND'
  && oneOf(REFUND_REASONS)(v.reason) && oneOf(REFUND_STATES)(v.state) && isExecutionNo(v.executionNo)
  && isNullableText(v.previousFailure) && isText(v.reexecutedAt) && isText(v.reexecutedBy)
  && typeof v.reviewCleared === 'boolean';

const isLoyaltyCommand = (v: unknown) => isObject(v) && isText(v.commandId) && oneOf(LOYALTY_COMMAND_KINDS)(v.kind)
  && isNullableText(v.legId) && isNullableText(v.refundId) && isCount(v.points) && isCount(v.attempts)
  && isNullableText(v.lastError);

export const isAdminLoyaltyRedrive = (v: unknown): v is AdminLoyaltyRedrive => isObject(v) && isText(v.orderId)
  && listOfAll(isLoyaltyCommand)(v.commands) && typeof v.reviewCleared === 'boolean';

const ACKNOWLEDGEABLE_REASONS = ['PROVIDER_CANCELLED_WHILE_CONFIRMING', 'GUEST_CANCEL_STUCK'] as const;

export const isAdminAttentionAck = (v: unknown): v is AdminAttentionAck => isObject(v) && isText(v.orderId)
  && Array.isArray(v.acknowledged) && v.acknowledged.length > 0 && v.acknowledged.every(oneOf(ACKNOWLEDGEABLE_REASONS))
  && listOfAll(isText)(v.legIds) && isText(v.note) && isText(v.acknowledgedAt) && isText(v.acknowledgedBy)
  && typeof v.reviewCleared === 'boolean';

/** One key per checkout attempt: keep it while retrying the same submission so the server returns the same order. */
export function newIdempotencyKey(): string {
  return globalThis.crypto.randomUUID();
}

const id = (value: string) => `/${encodeURIComponent(value)}`;
const leg = (orderId: string, legId: string) => `${id(orderId)}/legs${id(legId)}`;

export const orderApi = {
  checkout: (token: string, input: CheckoutInput, idempotencyKey: string) =>
    orders.call<OrderDetail>('', { token, method: 'POST', json: input, headers: { 'Idempotency-Key': idempotencyKey } }, isOrderDetail),
  list: (token: string, params: { states?: OrderState[]; page?: number; size?: number } = {}) =>
    orders.call<Page<OrderSummary>>(query({ state: params.states?.join(','), page: params.page ?? 0, size: params.size ?? 20 }),
      { token }, isPage<OrderSummary>(isOrderSummary)),
  get: (token: string, orderId: string) => orders.call<OrderDetail>(id(orderId), { token }, isOrderDetail),

  replaceLeg: (token: string, orderId: string, legId: string, replacement: LegReplacement) =>
    orders.call<OrderDetail>(`${leg(orderId, legId)}/replace`, { token, method: 'POST', json: replacement }, isOrderDetail),
  dropLeg: (token: string, orderId: string, legId: string) =>
    orders.call<OrderDetail>(`${leg(orderId, legId)}/drop`, { token, method: 'POST' }, isOrderDetail),

  applyPoints: (token: string, orderId: string, points: number) =>
    orders.call<OrderDetail>(`${id(orderId)}/points`, { token, method: 'PUT', json: { points } }, isOrderDetail),
  removePoints: (token: string, orderId: string) =>
    orders.call<OrderDetail>(`${id(orderId)}/points`, { token, method: 'DELETE' }, isOrderDetail),

  startVnPay: (token: string, orderId: string) =>
    orders.call<VnPayPaymentStart>(`${id(orderId)}/payments/vnpay`, { token, method: 'POST' }, isPaymentStart),
  /** Forwards VNPay's return query unchanged; the server verifies the signature, so no token is sent. */
  vnpayReturn: (vnpQuery: string) =>
    orders.read<VnPayReturnResult>(`/payments/vnpay/return${vnpQuery.startsWith('?') ? vnpQuery : `?${vnpQuery}`}`, isReturnResult),

  refundQuote: (token: string, orderId: string) =>
    orders.call<RefundQuote>(`${id(orderId)}/refund-quote`, { token }, isRefundQuote),
  legRefundQuote: (token: string, orderId: string, legId: string) =>
    orders.call<RefundQuote>(`${leg(orderId, legId)}/refund-quote`, { token }, isRefundQuote),
  cancel: (token: string, orderId: string, input: CancelInput = {}) =>
    orders.call<OrderDetail>(`${id(orderId)}/cancel`, { token, method: 'POST', json: input }, isOrderDetail),
  cancelLeg: (token: string, orderId: string, legId: string, input: CancelInput = {}) =>
    orders.call<OrderDetail>(`${leg(orderId, legId)}/cancel`, { token, method: 'POST', json: input }, isOrderDetail),

  admin: {
    refunds: (token: string, state: ManualRefundState = 'PENDING', page = 0, size = 20) =>
      admin.call<Page<AdminRefundItem>>(`/refunds${query({ state, page, size })}`, { token }, isPage<AdminRefundItem>(isAdminRefundItem)),
    markRefundSucceeded: (token: string, requestId: string, externalRef: string) =>
      admin.call<AdminRefundItem>(`/refunds${id(requestId)}/succeed`, { token, method: 'POST', json: { externalRef } }, isAdminRefundItem),
    markRefundFailed: (token: string, requestId: string, reason: string) =>
      admin.call<AdminRefundItem>(`/refunds${id(requestId)}/fail`, { token, method: 'POST', json: { reason } }, isAdminRefundItem),
    attention: (token: string, page = 0, size = 20) =>
      admin.call<Page<AdminAttentionOrder>>(`/attention${query({ page, size })}`, { token }, isPage<AdminAttentionOrder>(isAdminAttentionOrder)),
    resolvePayment: (token: string, orderId: string, paymentId: string, input: AdminPaymentResolutionInput) =>
      admin.call<AdminPaymentResolution>(`${id(orderId)}/payments${id(paymentId)}/resolve`, { token, method: 'POST', json: input },
        isAdminPaymentResolution),
    reexecuteRefund: (token: string, orderId: string, refundId: string, executionNo: number) =>
      admin.call<AdminRefundExecution>(`${id(orderId)}/refunds${id(refundId)}/re-execute`,
        { token, method: 'POST', json: { executionNo } }, isAdminRefundExecution),
    redriveLoyalty: (token: string, orderId: string) =>
      admin.call<AdminLoyaltyRedrive>(`${id(orderId)}/loyalty/redrive`, { token, method: 'POST' }, isAdminLoyaltyRedrive),
    acknowledgeAttention: (token: string, orderId: string, note: string) =>
      admin.call<AdminAttentionAck>(`${id(orderId)}/attention/acknowledge`, { token, method: 'POST', json: { note } },
        isAdminAttentionAck),
  },
};
