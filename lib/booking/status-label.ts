const LABELS: Record<string, string> = {
  PENDING: 'Chờ xác nhận',
  PENDING_PAYMENT: 'Chờ thanh toán',
  CONFIRMED: 'Đã xác nhận',
  CHECKED_IN: 'Đã nhận phòng',
  CHECKED_OUT: 'Đã trả phòng',
  CANCELLED: 'Đã hủy',
  NO_SHOW: 'Không đến',
};

/** An unknown status is shown as it is, never as another state. */
export function bookingStatusLabel(status: string): string {
  return Object.hasOwn(LABELS, status) ? LABELS[status] : status;
}
