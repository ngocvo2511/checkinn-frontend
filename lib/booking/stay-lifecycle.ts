const HOTEL_ZONE = 'Asia/Ho_Chi_Minh';

export const CANCELLABLE_STATUSES = ['PENDING', 'PENDING_PAYMENT', 'CONFIRMED'];
export const CANCEL_PAST_DEADLINE_MESSAGE = 'Đã quá hạn hủy miễn phí — vui lòng liên hệ hỗ trợ';
export const BEFORE_ARRIVAL_MESSAGE = 'Chưa đến ngày nhận phòng nên chưa thể thực hiện thao tác này.';
export const AFTER_DEPARTURE_MESSAGE = 'Đã quá ngày trả phòng nên không thể thực hiện thao tác này.';

export type HostAction = 'CHECK_IN' | 'CHECK_OUT' | 'NO_SHOW';

/** Calendar date in the hotel's zone, matching the backend's lifecycle rules. */
export function vietnamToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: HOTEL_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function dayOf(value?: string | null): string | null {
  const day = value?.slice(0, 10) ?? '';
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

export function hostActions(
  booking: { status: string; checkInDate: string; checkOutDate: string; onsiteReservationStatus?: string | null },
  now: Date = new Date(),
): HostAction[] {
  const checkIn = dayOf(booking.checkInDate);
  const checkOut = dayOf(booking.checkOutDate);
  if (!checkIn) return [];
  const today = vietnamToday(now);
  if (booking.status === 'CONFIRMED') {
    const actions: HostAction[] = [];
    if (checkOut && checkIn <= today && today < checkOut) actions.push('CHECK_IN');
    if (today >= checkIn) actions.push('NO_SHOW');
    return actions;
  }
  if (booking.status === 'CHECKED_IN' && today >= checkIn) return ['CHECK_OUT'];
  return [];
}

export function canCancelAs(viewer: { userId?: string | number | null; role?: string | null } | null, booking: { userId?: string | null }): boolean {
  if (!viewer) return false;
  if (viewer.role === 'ADMIN') return true;
  return viewer.userId != null && booking.userId != null && String(viewer.userId) === String(booking.userId);
}

export function canGuestCancel(status: string): boolean {
  return CANCELLABLE_STATUSES.includes(status);
}

export const CANCEL_FORBIDDEN_MESSAGE = 'Bạn không có quyền hủy đặt phòng này.';
export const CANCEL_INVALID_STATE_MESSAGE = 'Không thể hủy đơn ở trạng thái hiện tại';

export function cancelErrorMessage(error: unknown, fallback = 'Không thể hủy đặt phòng lúc này. Vui lòng thử lại.'): string {
  if (error !== null && typeof error === 'object' && 'status' in error) {
    if (error.status === 409) return CANCEL_PAST_DEADLINE_MESSAGE;
    if (error.status === 403) return CANCEL_FORBIDDEN_MESSAGE;
    if (error.status === 400) return CANCEL_INVALID_STATE_MESSAGE;
    const passthrough = error.status === 0 || error.status === 401 || (typeof error.status === 'number' && error.status >= 500);
    if (passthrough && 'message' in error && typeof error.message === 'string' && error.message) return error.message;
  }
  return fallback;
}

export function statusChangeErrorMessage(error: unknown, fallback: string): string {
  if (error !== null && typeof error === 'object') {
    if ('code' in error && error.code === 'BEFORE_ARRIVAL') return BEFORE_ARRIVAL_MESSAGE;
    if ('code' in error && error.code === 'AFTER_DEPARTURE') return AFTER_DEPARTURE_MESSAGE;
    if ('message' in error && typeof error.message === 'string' && error.message) return error.message;
  }
  return fallback;
}

/** Unpaid bookings can be cancelled free until check-in, so the paid-booking deadline would mislead. */
export function freeCancellationLabel(until?: string | null, booking?: { status: string; paidAmount?: number | string | null }): string | null {
  if (!until) return null;
  if (booking && booking.status !== 'CONFIRMED' && !(Number(booking.paidAmount) > 0)) return null;
  const date = new Date(until);
  if (Number.isNaN(date.getTime())) return null;
  const text = new Intl.DateTimeFormat('vi-VN', { timeZone: HOTEL_ZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  return `Hủy miễn phí trước ${text}`;
}
