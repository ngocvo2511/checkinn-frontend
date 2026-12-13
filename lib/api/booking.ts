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

