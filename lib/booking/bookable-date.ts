import { vietnamToday } from './stay-lifecycle.ts';

export const PAST_DATE_MESSAGE = 'Ngày bạn chọn đã qua. Vui lòng chọn từ hôm nay trở đi.';

/** Dates are YYYY-MM-DD in the service's zone, so a browser in another time zone sees the same limit. An empty date is not past. */
export function isPastDay(day: string | null | undefined, today: string = vietnamToday()): boolean {
  return !!day && day < today;
}

/** The given day, or today when it is missing or already past. */
export function fromToday(day: string | null | undefined, today: string = vietnamToday()): string {
  return !day || isPastDay(day, today) ? today : day;
}
