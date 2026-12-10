import { TravelApiError } from '../api/travel-request.ts';

// Transport and tour services use different server codes for the same cases, so only the HTTP status is trusted.
export function reviewErrorText(error: unknown): string {
  if (error instanceof TravelApiError) {
    if (error.code === 'CONFLICT') return 'Bạn đã đánh giá dịch vụ này rồi. Hãy tải lại trang để xem đánh giá.';
    if (error.code === 'FORBIDDEN') return 'Hiện chưa thể đánh giá dịch vụ này.';
    if (error.code === 'VALIDATION') return 'Nội dung đánh giá chưa hợp lệ. Vui lòng kiểm tra lại.';
    return error.message;
  }
  return 'Không thể xử lý yêu cầu lúc này.';
}

export const averageText = (average: number | null): string => (average === null ? '–' : average.toFixed(1));

export const reviewableLeg = (leg: { type: string; state: string }): boolean =>
  (leg.type === 'BUS' || leg.type === 'TOUR') && leg.state === 'CONFIRMED';
