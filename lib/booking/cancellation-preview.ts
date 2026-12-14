import type { CancellationPreview } from '../api/booking.ts';

const HOTEL_ZONE = 'Asia/Ho_Chi_Minh';
const money = (v: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(v);
const instant = (v: string) => new Intl.DateTimeFormat('vi-VN', { timeZone: HOTEL_ZONE, day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(v));

/** Shown when the preview could not be read: cancelling stays possible, but no amount is claimed. */
export const PREVIEW_UNAVAILABLE_NOTE = 'Chưa xem trước được số tiền hoàn. Bạn vẫn có thể hủy; kết quả và yêu cầu hoàn tiền (nếu có) sẽ hiển thị trong lịch sử đặt phòng.';
export const REFUND_BY_ADMIN_NOTE = 'Hoàn tiền do quản trị viên xử lý sau khi hủy.';

/**
 * Dialog copy for a booking-service cancellation preview. Only the CANCELLABLE_* outcomes are confirmable; every
 * amount comes from the preview itself (never computed or defaulted here).
 */
export function cancellationPreviewSummary(preview: CancellationPreview): { lines: string[]; confirmable: boolean } {
  const deadline = preview.freeCancellationUntil ? `Hạn hủy miễn phí: trước ${instant(preview.freeCancellationUntil)}.` : null;
  switch (preview.outcome) {
    case 'CANCELLABLE_NO_CHARGE':
      return { confirmable: true, lines: ['Đơn chưa thanh toán: hủy không mất phí và không phát sinh hoàn tiền.', ...(deadline ? [deadline] : [])] };
    case 'CANCELLABLE_FULL_REFUND_REQUEST':
      return { confirmable: true, lines: [`Hủy sẽ tạo yêu cầu hoàn ${money(preview.refundAmount as number)}.`, REFUND_BY_ADMIN_NOTE,
        ...(preview.pointsReversal ? ['Điểm thưởng của đơn sẽ được hoàn tác.'] : []), ...(deadline ? [deadline] : [])] };
    case 'REVIEW_REQUIRED':
      return { confirmable: false, lines: ['Đã quá hạn hủy miễn phí. Đơn cần được xem xét; vui lòng liên hệ hỗ trợ.'] };
    case 'NOT_CANCELLABLE':
      return { confirmable: false, lines: ['Đơn ở trạng thái hiện tại không thể hủy.'] };
    case 'ALREADY_CANCELLED':
      return { confirmable: false, lines: ['Đơn này đã được hủy trước đó.'] };
    case 'RECONCILIATION_REQUIRED':
      return { confirmable: false, lines: ['Thanh toán hoặc giữ phòng của đơn cần được đối soát trước khi hủy. Vui lòng liên hệ hỗ trợ.'] };
    case 'ORDER_BACKED':
      return { confirmable: false, lines: ['Đơn thuộc một chuyến đi; hãy hủy trong trang chuyến đi.'] };
  }
}
