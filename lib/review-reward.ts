export const reviewRewardHint = (points: number): string | null =>
  Number.isSafeInteger(points) && points > 0 ? `Đánh giá này nhận được ${points} điểm` : null;

export async function loadReviewRewardHint(
  getReward: () => Promise<{ points: number }>,
): Promise<string | null> {
  try {
    return reviewRewardHint((await getReward()).points);
  } catch {
    return null;
  }
}

export interface PointsDisplay {
  debt: boolean;
  label: string;
  amount: number;
}

export const pointsDisplay = (availablePoints: number | undefined): PointsDisplay => {
  const value = Number.isFinite(availablePoints) ? Number(availablePoints) : 0;
  return value < 0
    ? { debt: true, label: 'Điểm đang nợ', amount: -value }
    : { debt: false, label: 'Điểm tích luỹ', amount: value };
};

export const POINTS_DEBT_EXPLANATION =
  'Điểm thưởng từ đánh giá đã xoá đã được sử dụng trước đó nên bị thu hồi và để lại số điểm nợ này. ' +
  'Điểm kiếm được sau này sẽ được trừ vào khoản nợ trước, và bạn chưa thể dùng điểm cho đến khi số dư lớn hơn 0.';
