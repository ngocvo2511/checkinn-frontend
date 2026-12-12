/** Unknown or timezone-less timestamps never establish a payment deadline. */
export function holdSecondsRemaining(deadline: string | null | undefined, now = Date.now()): number | null {
  if (!deadline || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(deadline)) return null;
  const timestamp = Date.parse(deadline);
  const day = Date.parse(`${deadline.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(timestamp) || !Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== deadline.slice(0, 10)) return null;
  return Math.max(0, Math.floor((timestamp - now) / 1000));
}

export const MIN_VNPAY_HOLD_SECONDS = 180;
export const HOLD_TOO_SHORT_MESSAGE = 'Không đủ thời gian thanh toán, vui lòng đặt lại';
export const REFUND_PENDING_MESSAGE = 'Thanh toán đã được ghi nhận nhưng đơn không thể xác nhận. Yêu cầu hoàn tiền đã được tạo.';

export function holdAllowsVnPay(secondsRemaining: number | null): boolean {
  return secondsRemaining !== null && secondsRemaining >= MIN_VNPAY_HOLD_SECONDS;
}

export function vnPayInitMessage(error: unknown, fallback: string): string {
  if (error !== null && typeof error === 'object' && 'code' in error && error.code === 'HOLD_TOO_SHORT') return HOLD_TOO_SHORT_MESSAGE;
  return error !== null && typeof error === 'object' && 'message' in error && typeof error.message === 'string' && error.message ? error.message : fallback;
}

export function canStartPayment(booking: { status: string; paidAmount?: number | string | null; onsiteReservationStatus?: string | null; paidReservationStatus?: string | null } | null): boolean {
  if (!booking || booking.paidAmount == null || booking.onsiteReservationStatus != null || booking.paidReservationStatus != null) return false;
  const paid = Number(booking.paidAmount);
  return ['PENDING', 'PENDING_PAYMENT'].includes(booking.status) && Number.isFinite(paid) && paid === 0;
}

export function paymentOutcome(paymentStatus: string, bookingStatus?: string, paidReservationStatus?: string | null): {
  status: 'pending' | 'success' | 'failed'; message: string;
} {
  if (paymentStatus === 'COMPLETED') {
    if (paidReservationStatus === 'V1_REFUND_PENDING') return {status:'pending',message:REFUND_PENDING_MESSAGE};
    if (paidReservationStatus === 'V1_REVIEW_REQUIRED') return {status:'pending',message:'Đã ghi nhận thanh toán. Đơn cần được đối soát; vui lòng không thanh toán lại.'};
    if (paidReservationStatus === 'V1_PENDING' && bookingStatus !== 'CANCELLED') return {status:'pending',message:'Đã ghi nhận thanh toán. Đang kiểm tra xác nhận phòng; vui lòng không thanh toán lại.'};
    if (['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT'].includes(bookingStatus ?? '')) {
      return { status: 'success', message: 'Thanh toán VNPay thành công. Đơn đặt phòng đã được xác nhận.' };
    }
    return { status: 'pending', message: bookingStatus === 'CANCELLED'
      ? 'Đã ghi nhận thanh toán cho booking đã hủy. Vui lòng theo dõi yêu cầu hoàn tiền hoặc liên hệ hỗ trợ.'
      : 'Đã ghi nhận thanh toán nhưng đặt phòng chưa được xác nhận. Vui lòng chờ đối soát hoặc liên hệ hỗ trợ; không thanh toán lại.' };
  }
  if (paymentStatus === 'FAILED' || paymentStatus === 'CANCELLED') {
    return { status: 'failed', message: 'Giao dịch không thành công hoặc đã bị hủy.' };
  }
  return { status: 'pending', message: 'Chưa có kết quả xác nhận thanh toán cuối cùng. Vui lòng kiểm tra trạng thái booking.' };
}

export function canRecordOnsiteReceipt(booking: {status:string; paymentMethod?:string; paidAmount?:number|string|null; onsiteReservationStatus?:string|null}): boolean {
  if (booking.paymentMethod?.toUpperCase() !== 'HOTEL' || booking.paidAmount == null || Number(booking.paidAmount) !== 0) return false;
  return booking.onsiteReservationStatus != null
    ? booking.onsiteReservationStatus === 'V1_CONFIRMED' && ['CONFIRMED','CHECKED_IN','CHECKED_OUT'].includes(booking.status)
    : ['PENDING','PENDING_PAYMENT'].includes(booking.status);
}
export function onsiteReservationMessage(booking: {status:string; onsiteReservationStatus?:string|null} | null): string {
  if (!booking) return 'Đang tải trạng thái đặt phòng…';
  if (booking.status === 'CANCELLED' || booking.status === 'NO_SHOW') return 'Đặt phòng đã hủy hoặc được ghi nhận không đến. Vui lòng xem chi tiết đơn.';
  if (booking.onsiteReservationStatus === 'V1_CONFIRMED' && ['CONFIRMED','CHECKED_IN','CHECKED_OUT'].includes(booking.status))
    return 'Đặt phòng đã được xác nhận. Thanh toán được ghi nhận riêng khi khách sạn thực thu tiền.';
  if (booking.onsiteReservationStatus === 'V1_REVIEW_REQUIRED') return 'Chưa thể xác nhận phòng. Đơn cần được đối soát; vui lòng không tạo thanh toán mới.';
  return 'Đang xác nhận tồn phòng. Chưa thể thông báo đặt phòng thành công; vui lòng cập nhật trạng thái.';
}

export function paidReservationMessage(booking: {status:string;paidReservationStatus?:string|null}): string {
  if (booking.paidReservationStatus==='V1_REFUND_PENDING') return REFUND_PENDING_MESSAGE;
  if (booking.status==='CANCELLED') return 'Đã ghi nhận thanh toán cho đơn đã hủy. Việc hoàn tiền cần được xử lý riêng; không thanh toán lại.';
  if (booking.paidReservationStatus==='V1_REVIEW_REQUIRED') return 'Đã ghi nhận thanh toán. Đơn cần được đối soát; vui lòng không thanh toán lại.';
  if (booking.paidReservationStatus==='V1_CONFIRMED' && ['CONFIRMED','CHECKED_IN','CHECKED_OUT'].includes(booking.status)) return 'Đã ghi nhận thanh toán và xác nhận phòng.';
  if (booking.status==='NO_SHOW') return 'Đơn đã được ghi nhận khách không đến. Thanh toán được xử lý theo chính sách của đơn.';
  return 'Đã ghi nhận thanh toán. Đang kiểm tra xác nhận phòng; vui lòng không thanh toán lại.';
}
