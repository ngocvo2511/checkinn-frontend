import { getAccessToken } from '../auth/token-store.ts';
import {ApiRequestError,bookingFetch,responseError,transportError} from './request-error.ts';
const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080';
const BOOKING_API_BASE = API_BASE_URL;
const USER_API_BASE = API_BASE_URL;

export type PaymentMethod = 'HOTEL' | 'VNPAY';

export interface BookingItemPayload {
  roomTypeId: string;
  roomTypeName: string;
  ratePlanId?: string;
  checkInDate: string;
  checkOutDate: string;
  quantity: number;
  unitPrice: number | string;
  nights: number;
  guestName?: string;
  cancellationPolicy?: string;
}

export interface CreateBookingPayload {
  idempotencyKey?: string;
  userId?: string;
  hotelId: string;
  hotelName: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  specialRequests?: string;
  voucherCode?: string;
  pointsToUse?: number;
  items: BookingItemPayload[];
  acceptedCancellationPolicyVersion?: string;
}

export interface CancellationPolicyDetails {
  version: string;
  checkInTime: string;
  timeZone: string;
  freeCancellationHours: number;
}

export interface BookingResponse {
  paidReservationStatus?: "V1_PENDING" | "V1_CONFIRMED" | "V1_REVIEW_REQUIRED" | "V1_RELEASED" | "V1_REFUND_PENDING" | null;
  onsiteReservationStatus?: "V1_PENDING" | "V1_CONFIRMED" | "V1_RELEASED" | "V1_REVIEW_REQUIRED" | null;
  id: string;
  userId?: string;
  bookingMode?: 'STANDALONE' | 'ORDER_BACKED' | null;
  orderId?: string | null;
  loyaltyStatus?: 'PENDING' | 'SETTLED' | 'REVERSED' | 'REVIEW_REQUIRED' | null;
  hotelId: string;
  hotelName: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  status: string;
  totalAmount: number;
  paidAmount: number;
  paymentMethod?: string; // HOTEL, VNPAY
  voucherCode?: string;
  voucherDiscount?: number;
  usedPoints?: number;
  pointsDiscountAmount?: number;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  specialRequests?: string;
  holdId?: string;
  holdExpiresAt?: string;
  cancellationPolicyVersion?: string;
  checkInAt?: string;
  freeCancellationUntil?: string;
  items: Array<{
    id: string;
    roomTypeId: string;
    roomTypeName: string;
    ratePlanId?: string;
    checkInDate: string;
    checkOutDate: string;
    quantity: number;
    unitPrice: number;
    nights: number;
    subtotal: number;
    taxFee?: number;
    cancellationPolicy?: string;
    guestName?: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface VnPayInitResponse {
  redirectUrl: string;
  orderId: string;
}

export interface PaymentResponse {
  id: string;
  bookingId: string;
  amount: number;
  method: PaymentMethod;
  status: string;
  transactionId?: string;
  vnpayOrderId?: string;
  vnpayResponseCode?: string;
  vnpayTransactionNo?: string;
  paidAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return getAccessToken();
}

async function handleJsonResponse<T>(res: Response): Promise<T> {
  if (!res.ok) throw await responseError(res);
  try { return await res.json(); }
  catch(error) {
    if(error instanceof Error && ['AbortError','TimeoutError'].includes(error.name))throw transportError(error);
    throw new ApiRequestError(res.status,'INVALID_RESPONSE','Dữ liệu trả về không hợp lệ. Hãy kiểm tra trạng thái trước khi thử lại.');
  }
}

function authHeaders(): HeadersInit {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** Phase 8: booking-service decision for DELETE, evaluated now (read-only; same rules as the cancel itself). */
export const CANCELLATION_OUTCOMES = ['CANCELLABLE_NO_CHARGE','CANCELLABLE_FULL_REFUND_REQUEST','REVIEW_REQUIRED','NOT_CANCELLABLE',
  'ALREADY_CANCELLED','RECONCILIATION_REQUIRED','ORDER_BACKED'] as const;
export type CancellationOutcome = typeof CANCELLATION_OUTCOMES[number];
export interface CancellationPreview {
  bookingId: string; outcome: CancellationOutcome; reasonCode: string | null;
  /** Amount of the refund request created on cancel (ADMIN processes it later); null when no refund applies. */
  refundAmount: number | null; currency: string | null; freeCancellationUntil: string | null; checkInAt: string | null;
  policyVersion: string | null; pointsReversal: boolean; evaluatedAt: string;
}
const instantOrNull = (v: unknown) => v == null || (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)));
/** Strict shape check: anything else is INVALID_RESPONSE, never a guessed refund. */
export function parseCancellationPreview(value: unknown, bookingId: string): CancellationPreview {
  const invalid = () => { throw new ApiRequestError(0,'INVALID_RESPONSE','Không đọc được dữ liệu xem trước hủy.'); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  const v = value as Record<string, unknown>;
  if (v.bookingId !== bookingId || typeof v.outcome !== 'string' || !(CANCELLATION_OUTCOMES as readonly string[]).includes(v.outcome)
    || !(v.reasonCode == null || (typeof v.reasonCode === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(v.reasonCode)))
    || !(v.refundAmount == null || (typeof v.refundAmount === 'number' && Number.isFinite(v.refundAmount) && v.refundAmount >= 0))
    || !(v.currency == null || v.currency === 'VND') || !instantOrNull(v.freeCancellationUntil) || !instantOrNull(v.checkInAt)
    || !(v.policyVersion == null || (typeof v.policyVersion === 'string' && v.policyVersion.length <= 64))
    || typeof v.pointsReversal !== 'boolean' || typeof v.evaluatedAt !== 'string' || Number.isNaN(Date.parse(v.evaluatedAt))) return invalid();
  // A refund amount belongs to the full-refund outcome only (and needs its currency).
  if ((v.outcome === 'CANCELLABLE_FULL_REFUND_REQUEST') !== (v.refundAmount != null) || (v.refundAmount != null && v.currency !== 'VND')) return invalid();
  return { bookingId, outcome: v.outcome as CancellationOutcome, reasonCode: (v.reasonCode as string) ?? null,
    refundAmount: (v.refundAmount as number) ?? null, currency: (v.currency as string) ?? null,
    freeCancellationUntil: (v.freeCancellationUntil as string) ?? null, checkInAt: (v.checkInAt as string) ?? null,
    policyVersion: (v.policyVersion as string) ?? null, pointsReversal: v.pointsReversal, evaluatedAt: v.evaluatedAt };
}

export const bookingApi = {
  async getCancellationPolicy(): Promise<CancellationPolicyDetails> {
    return handleJsonResponse<CancellationPolicyDetails>(await bookingFetch(`${BOOKING_API_BASE}/api/bookings/cancellation-policy`));
  },
  async createBooking(payload: CreateBookingPayload): Promise<BookingResponse> {
    const res = await bookingFetch(`${BOOKING_API_BASE}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(payload),
    });
    return handleJsonResponse<BookingResponse>(res);
  },

  async getBooking(id: string): Promise<BookingResponse> {
    const res = await bookingFetch(`${BOOKING_API_BASE}/api/bookings/${id}`, { headers: { ...authHeaders() } });
    return handleJsonResponse<BookingResponse>(res);
  },

  async getUserBookings(userId: string): Promise<BookingResponse[]> {
    const res = await bookingFetch(`${BOOKING_API_BASE}/api/bookings/user/${encodeURIComponent(userId)}`, { headers: { ...authHeaders() } });
    return handleJsonResponse<BookingResponse[]>(res);
  },

  async getHotelBookings(hotelId: string): Promise<BookingResponse[]> {
    const res = await bookingFetch(`${BOOKING_API_BASE}/api/bookings/hotel/${encodeURIComponent(hotelId)}`, { headers: { ...authHeaders() } });
    return handleJsonResponse<BookingResponse[]>(res);
  },

  async createPayment(bookingId: string, amount: number, method: PaymentMethod) {
    const res = await bookingFetch(`${BOOKING_API_BASE}/api/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ bookingId, amount, method }),
    });
    return handleJsonResponse(res);
  },

  async initVnPay(bookingId: string): Promise<VnPayInitResponse> {
    const res = await bookingFetch(`${BOOKING_API_BASE}/api/payments/vnpay/create?bookingId=${encodeURIComponent(bookingId)}`, {
      method: 'POST',
      headers: { ...authHeaders() },
    });
    return handleJsonResponse<VnPayInitResponse>(res);
  },

  async processVnPayReturn(queryString: string) {
    const res = await bookingFetch(`${BOOKING_API_BASE}/api/payments/vnpay/return?${queryString}`, { headers: { ...authHeaders() } });
    return handleJsonResponse<PaymentResponse>(res);
  },

  async getBookingPayment(bookingId: string): Promise<PaymentResponse> {
    const res = await bookingFetch(`${BOOKING_API_BASE}/api/payments/booking/${encodeURIComponent(bookingId)}`, { headers: { ...authHeaders() } });
    return handleJsonResponse<PaymentResponse>(res);
  },

  async confirmPayment(bookingId: string): Promise<PaymentResponse> {
    const res = await bookingFetch(`${BOOKING_API_BASE}/api/payments/${encodeURIComponent(bookingId)}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
    });
    return handleJsonResponse<PaymentResponse>(res);
  },

  /** GET only (no retry); 8s deadline including the body. */
  async getCancellationPreview(bookingId: string): Promise<CancellationPreview> {
    const res = await bookingFetch(`${BOOKING_API_BASE}/api/bookings/${encodeURIComponent(bookingId)}/cancellation-preview`,
      { headers: { ...authHeaders() }, cache: 'no-store' }, 8000);
    if (!res.ok) throw await responseError(res);
    let value: unknown;
    try { value = await res.json(); } catch (error) {
      if (error instanceof Error && ['AbortError','TimeoutError'].includes(error.name)) throw transportError(error);
      throw new ApiRequestError(res.status,'INVALID_RESPONSE','Không đọc được dữ liệu xem trước hủy.');
    }
    return parseCancellationPreview(value, bookingId);
  },

  async cancelBooking(bookingId: string): Promise<void> {
    const res = await bookingFetch(`${BOOKING_API_BASE}/api/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'DELETE',
      headers: { ...authHeaders() },
    });
    if (!res.ok) throw await responseError(res);
  },

  async updateBookingStatus(bookingId: string, status: string): Promise<BookingResponse> {
    const res = await bookingFetch(`${BOOKING_API_BASE}/api/bookings/${encodeURIComponent(bookingId)}/status?status=${encodeURIComponent(status)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
    });
    return handleJsonResponse<BookingResponse>(res);
  },
};

export interface LoyaltyPointsResponse {
  totalPoints: number;
  usedPoints: number;
  availablePoints: number;
  reservedPoints?: number;
}

export const loyaltyApi = {
  async getUserPoints(userId: string): Promise<LoyaltyPointsResponse> {
    const res = await bookingFetch(`${USER_API_BASE}/api/loyalty-points/${encodeURIComponent(userId)}`, {
      headers: { ...authHeaders() },
    });
    return handleJsonResponse<LoyaltyPointsResponse>(res);
  },
};

