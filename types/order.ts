/* Mirrors openspec/changes/trip-order-saga/api-contract.md sections 1, 4 and 5. Money is whole VND. */
import type {
  BusDepartureDisplay, BusDepartureSelection, HotelStayDisplay, HotelStaySelection, TourDepartureDisplay,
  TourDepartureSelection,
} from './trip.ts';

export const ORDER_STATES = [
  'HOLDING', 'NEEDS_REPLACEMENT', 'AWAITING_PAYMENT', 'PAID', 'CONFIRMING', 'CONFIRMED',
  'PARTIALLY_CONFIRMED', 'COMPENSATING', 'EXPIRED', 'FAILED', 'CANCELLED', 'REFUNDED',
] as const;
export type OrderState = typeof ORDER_STATES[number];

/** No further guest action; the order's items may be checked out again. */
export const FINAL_ORDER_STATES: readonly OrderState[] = ['EXPIRED', 'FAILED', 'CANCELLED', 'REFUNDED'];

export const LEG_STATES = [
  'PENDING', 'HELD', 'HOLD_FAILED', 'DROPPED', 'RELEASED', 'CONFIRMED', 'CONFIRM_FAILED', 'CANCELLED',
] as const;
export type LegState = typeof LEG_STATES[number];

export const LEG_TYPES = ['HOTEL', 'BUS', 'TOUR'] as const;
export type LegType = typeof LEG_TYPES[number];

export const PENDING_ACTIONS = ['QUOTE', 'HOLD', 'CONFIRM', 'RELEASE', 'CANCEL'] as const;
export type PendingAction = typeof PENDING_ACTIONS[number];

export const CANCEL_INITIATORS = ['GUEST', 'COMPENSATION', 'PROVIDER'] as const;
export type CancelInitiator = typeof CANCEL_INITIATORS[number];

export const LEG_FAILURE_CODES = ['CONFLICT', 'NOT_SELLABLE', 'PRICE_CHANGED', 'HOLD_EXPIRED', 'PROVIDER_ERROR'] as const;
export type LegFailureCode = typeof LEG_FAILURE_CODES[number];

export const PAYMENT_STATES = ['OPEN', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'REVIEW_REQUIRED'] as const;
export type PaymentState = typeof PAYMENT_STATES[number];

export const REFUND_STATES = ['REQUESTED', 'SUCCEEDED', 'FAILED', 'REVIEW_REQUIRED'] as const;
export type RefundState = typeof REFUND_STATES[number];

export const REFUND_REASONS = ['GUEST_CANCEL', 'PROVIDER_CANCELLED', 'COMPENSATION', 'CONFIRM_FAILED', 'LATE_PAYMENT'] as const;
export type RefundReason = typeof REFUND_REASONS[number];

export const MANUAL_REFUND_STATES = ['PENDING', 'SUCCEEDED', 'FAILED'] as const;
export type ManualRefundState = typeof MANUAL_REFUND_STATES[number];

export const POINTS_STATES = ['HELD', 'COMMITTED', 'RELEASED'] as const;
export type PointsState = typeof POINTS_STATES[number];

export const ATTENTION_REASONS = [
  'COMPENSATION_STUCK', 'CONFIRM_STUCK', 'REFUND_FAILED', 'REFUND_REVIEW_REQUIRED', 'PAYMENT_REVIEW_REQUIRED',
  'GUEST_CANCEL_STUCK', 'PROVIDER_CANCELLED_WHILE_CONFIRMING', 'LOYALTY_REVIEW_REQUIRED',
] as const;
export type AttentionReason = typeof ATTENTION_REASONS[number];

export const PAYMENT_RESOLUTIONS = ['CONFIRM_PAID', 'REFUND'] as const;
export type PaymentResolution = typeof PAYMENT_RESOLUTIONS[number];

export const LOYALTY_COMMAND_KINDS = ['RESERVE', 'COMMIT', 'RELEASE', 'EARN', 'RETURN'] as const;
export type LoyaltyCommandKind = typeof LOYALTY_COMMAND_KINDS[number];

export const QUOTE_BLOCK_REASONS = ['SERVICE_STARTED', 'NOT_CANCELLABLE', 'NOT_CONFIRMED'] as const;
export type QuoteBlockReason = typeof QUOTE_BLOCK_REASONS[number];

export interface OrderContact {
  fullName: string;
  email: string;
  phone: string;
}

export interface LegAllocation {
  grossAmount: number;
  discountAmount: number;
  netAmount: number;
  refundedAmount: number;
  pointsAllocated: number;
}

export interface LegSelectionByType {
  HOTEL: HotelStaySelection;
  BUS: BusDepartureSelection;
  TOUR: TourDepartureSelection;
}

export interface LegDisplayByType {
  HOTEL: HotelStayDisplay;
  BUS: BusDepartureDisplay;
  TOUR: TourDepartureDisplay;
}

interface OrderLegBase {
  id: string;
  state: LegState;
  required: boolean;
  tripItemId: string | null;
  replacesLegId: string | null;
  replacedByLegId: string | null;
  unitPrice: number | null;
  totalPrice: number | null;
  holdExpiresAt: string | null;
  policyCode: string | null;
  policyVersion: number | null;
  failureCode: LegFailureCode | null;
  cancelInitiator: CancelInitiator | null;
  cancelReason: string | null;
  allocation: LegAllocation | null;
  pendingAction: PendingAction | null;
  serviceStartsAt: string | null;
  serviceEndsAt: string | null;
  completedAt: string | null;
}

export type OrderLegOf<T extends LegType> = OrderLegBase & {
  type: T;
  selection: LegSelectionByType[T];
  display: LegDisplayByType[T];
};

export type OrderLeg = { [T in LegType]: OrderLegOf<T> }[LegType];

export interface OrderPoints {
  points: number;
  discountAmount: number;
  state: PointsState;
}

export interface OrderPayment {
  id: string;
  state: PaymentState;
  amount: number;
  expiresAt: string;
  paidAt: string | null;
  late: boolean;
  createdAt: string;
}

export interface OrderRefund {
  id: string;
  legId: string | null;
  amount: number;
  pointsReturned: number;
  reason: RefundReason;
  state: RefundState;
  externalRef: string | null;
  /** Missing from servers older than A7. */
  executionNo?: number;
  createdAt: string;
  completedAt: string | null;
}

export interface OrderTransition {
  entity: 'ORDER' | 'LEG';
  legId: string | null;
  fromState: string | null;
  toState: string;
  reason: string;
  occurredAt: string;
}

export interface OrderSummary {
  id: string;
  tripId: string | null;
  title: string;
  state: OrderState;
  currency: 'VND';
  netAmount: number;
  refundedAmount: number;
  legCount: number;
  legTypes: LegType[];
  firstServiceDate: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDetail {
  id: string;
  tripId: string | null;
  title: string;
  state: OrderState;
  currency: 'VND';
  grossAmount: number;
  discountAmount: number;
  netAmount: number;
  refundedAmount: number;
  points: OrderPoints | null;
  expiresAt: string | null;
  replacementsUsed: number;
  replacementsRemaining: number;
  needsReview: boolean;
  contact: OrderContact;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
  legs: OrderLeg[];
  payments: OrderPayment[];
  refunds: OrderRefund[];
  transitions: OrderTransition[];
}

export interface CheckoutInput {
  tripId: string;
  itemIds: string[];
  contact: OrderContact;
}

export type LegReplacement = { [T in LegType]: { selection: LegSelectionByType[T] } }[LegType];

export interface CancelInput {
  /** When given, the server refuses with REFUND_QUOTE_CHANGED instead of refunding a different amount. */
  expectedRefundAmount?: number;
}

export interface VnPayPaymentStart {
  paymentId: string;
  paymentUrl: string;
  amount: number;
  expiresAt: string;
}

export type PaymentReturnOutcome = 'SUCCEEDED' | 'FAILED' | 'REVIEW_REQUIRED';

export interface VnPayReturnResult {
  orderId: string;
  paymentId: string;
  outcome: PaymentReturnOutcome;
  orderState: OrderState;
}

export interface RefundQuoteLeg {
  legId: string;
  type: LegType;
  netAmount: number;
  alreadyRefunded: number;
  providerRefundable: number;
  refundableAmount: number;
  pointsToReturn: number;
  policyCode: string | null;
  policyVersion: number | null;
  cancellable: boolean;
  reason: QuoteBlockReason | null;
}

export interface RefundQuote {
  orderId: string;
  currency: 'VND';
  quotedAt: string;
  totalRefundable: number;
  legs: RefundQuoteLeg[];
}

export interface AdminRefundPayment {
  paymentId: string;
  paidAt: string | null;
  amount: number;
  providerTransactionNo: string | null;
}

export interface AdminRefundItem {
  requestId: string;
  refundId: string;
  orderId: string;
  legId: string | null;
  ownerUserId: string;
  amount: number;
  currency: 'VND';
  reason: RefundReason;
  state: ManualRefundState;
  refundState: RefundState;
  externalRef: string | null;
  failureReason: string | null;
  payment: AdminRefundPayment;
  /** Missing from servers older than A7. */
  executionNo?: number;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
}

export interface AdminAttentionOrder {
  orderId: string;
  ownerUserId: string;
  title: string;
  state: OrderState;
  reasons: AttentionReason[];
  reviewReason: string | null;
  netAmount: number;
  refundedAmount: number;
  openRefundAmount: number;
  updatedAt: string;
}

export interface AdminPaymentResolutionInput {
  resolution: PaymentResolution;
  note: string;
}

export interface AdminPaymentResolution {
  orderId: string;
  paymentId: string;
  resolution: PaymentResolution;
  note: string;
  refundId: string | null;
  resolvedAt: string;
  resolvedBy: string;
  paymentState: PaymentState;
  late: boolean;
  orderState: OrderState;
  reviewCleared: boolean;
}

export interface AdminRefundExecution {
  refundId: string;
  orderId: string;
  legId: string | null;
  amount: number;
  currency: 'VND';
  reason: RefundReason;
  state: RefundState;
  executionNo: number;
  previousFailure: string | null;
  reexecutedAt: string;
  reexecutedBy: string;
  reviewCleared: boolean;
}

export interface AdminLoyaltyCommand {
  commandId: string;
  kind: LoyaltyCommandKind;
  legId: string | null;
  refundId: string | null;
  points: number;
  attempts: number;
  lastError: string | null;
}

export interface AdminAttentionAck {
  orderId: string;
  /** Only PROVIDER_CANCELLED_WHILE_CONFIRMING and GUEST_CANCEL_STUCK are acknowledgeable. */
  acknowledged: AttentionReason[];
  legIds: string[];
  note: string;
  acknowledgedAt: string;
  acknowledgedBy: string;
  reviewCleared: boolean;
}

export interface AdminLoyaltyRedrive {
  orderId: string;
  commands: AdminLoyaltyCommand[];
  reviewCleared: boolean;
}
