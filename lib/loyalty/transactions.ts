export const TRANSACTION_TEXT: Record<string, string> = {
  EARN: 'Tích điểm từ đặt phòng', USE: 'Dùng điểm khi đặt phòng', CANCEL: 'Hoàn điểm khi hủy đặt phòng',
  ORDER_USE: 'Dùng điểm cho đơn chuyến đi', ORDER_EARN: 'Tích điểm từ đơn chuyến đi', ORDER_RETURN: 'Hoàn điểm từ đơn chuyến đi',
  REVIEW_REWARD: 'Thưởng điểm đánh giá', REVIEW_REVOKE: 'Thu hồi điểm thưởng đánh giá',
};

export const transactionText = (type: string): string => TRANSACTION_TEXT[type] ?? 'Điều chỉnh điểm';

const GAINS: readonly string[] = ['ORDER_EARN', 'ORDER_RETURN', 'REVIEW_REWARD'];
const LOSSES: readonly string[] = ['ORDER_USE', 'REVIEW_REVOKE'];

/**
 * Effect on the spendable balance. The ledger stores ORDER_USE as +points and ORDER_RETURN as -points
 * (they adjust usedPoints), so the sign shown to the guest is derived from the type, not copied from the row.
 */
export function balanceDelta(type: string, points: number): number {
  const magnitude = Math.abs(points);
  if (GAINS.includes(type)) return magnitude;
  if (LOSSES.includes(type)) return -magnitude;
  return points;
}
