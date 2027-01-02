import type { HotelOfferPage, HotelOfferPageParams } from '../api/hotels.ts';
import { ReadApiError } from '../api/read-request.ts';

/** Build-time switch. Next.js inlines the value, so changing it requires a rebuild. */
export const TEXT_SEARCH_ENABLED = process.env.NEXT_PUBLIC_TEXT_SEARCH_ENABLED === 'true';
export const MIN_TEXT_QUERY = 2;
export const MAX_TEXT_QUERY = 300;
const ANY_CITY = 'anyCity';

export class TextSearchUnavailableError extends Error {
  constructor() {
    super('Tìm theo mô tả đang tạm gián đoạn. Hãy chọn điểm đến để tìm theo cách thông thường.');
    this.name = 'TextSearchUnavailableError';
  }
}

export const normalizeTextQuery = (text: string): string => text.trim().replace(/\s+/g, ' ');

export function parseTextQuery(params: URLSearchParams, enabled = TEXT_SEARCH_ENABLED): string {
  return enabled ? normalizeTextQuery(params.get('q') ?? '') : '';
}

/** A description sets the order itself, so an earlier sort choice must not come back with it. */
export function patchTextQuery(params: URLSearchParams, text: string): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of ['q', 'page', 'sort', ANY_CITY]) next.delete(key);
  const query = normalizeTextQuery(text);
  if (query) next.set('q', query);
  return next;
}

/** The guest declined the city that was read from the description. A new description is read afresh. */
export const declinesNamedCity = (params: URLSearchParams): boolean => params.get(ANY_CITY) === '1';

export function patchDeclineNamedCity(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete('page');
  next.set(ANY_CITY, '1');
  return next;
}

/** When text search is unavailable the destination still gives useful results; without one there is nothing to show. */
export async function searchOffersByText(
  search: (params: HotelOfferPageParams) => Promise<HotelOfferPage>,
  params: HotelOfferPageParams, text: string, hasDestination: boolean, anyCity = false,
): Promise<{ page: HotelOfferPage; textApplied: boolean }> {
  if (!text) return { page: await search(params), textApplied: true };
  try {
    return { page: await search({ ...params, q: text, ...(anyCity ? { detectDestination: false } : {}) }), textApplied: true };
  } catch (error) {
    if (!(error instanceof ReadApiError) || error.status !== 503) throw error;
    if (!hasDestination) throw new TextSearchUnavailableError();
    return { page: await search(params), textApplied: false };
  }
}
