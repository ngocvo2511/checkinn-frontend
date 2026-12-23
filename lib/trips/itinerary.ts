import { isItineraryDraft } from '../api/itineraries.ts';
import type { Itinerary, ItineraryDay, ItineraryDraft, MealType, OrderedDay, OrderedStop, Pace, PlanRequest, Theme } from '../../types/itinerary.ts';
import type { TripFromItineraryInput } from '../../types/trip.ts';

export const MAX_PLAN_DAYS = 5;
export const MAX_LOCKED = 30;
export const MAX_MUST_VISIT = 10;
const MAX_EXCLUDED = 100;
export const MAX_STOPS = 40;

export const THEME_LABELS: Record<Theme, string> = {
  NATURE: 'Thiên nhiên', BEACH: 'Biển', HISTORICAL: 'Di tích', MUSEUM: 'Bảo tàng', RELIGIOUS: 'Chùa, nhà thờ', VIEWPOINT: 'Ngắm cảnh',
  PARK: 'Công viên', LANDMARK: 'Biểu tượng', MARKET: 'Chợ', ENTERTAINMENT: 'Vui chơi', ATTRACTION: 'Điểm tham quan khác',
};
export const PACE_LABELS: Record<Pace, string> = { RELAXED: 'Thong thả (3 điểm/ngày)', BALANCED: 'Vừa phải (4 điểm/ngày)', PACKED: 'Dày đặc (6 điểm/ngày)' };
export const MEAL_LABELS: Record<MealType, string> = { LUNCH: 'Bữa trưa', DINNER: 'Bữa tối' };
export const VIOLATION_LABELS = {
  CLOSED: 'Địa điểm đóng cửa vào giờ này', WAIT_TOO_LONG: 'Phải chờ hơn 60 phút mới mở cửa',
  DAY_END_EXCEEDED: 'Ngày này kết thúc muộn hơn giờ bạn chọn', PACE_EXCEEDED: 'Nhiều điểm hơn nhịp độ đã chọn',
} as const;
export const REASON_LABELS = {
  CLOSED_ON_TRIP_DATES: 'đóng cửa trong những ngày bạn đi', NOT_ENOUGH_TIME: 'không đủ thời gian', TOO_FAR: 'quá xa điểm xuất phát',
} as const;

export function orderOf(plan: Itinerary): OrderedDay[] {
  return plan.days.map(day => ({ date: day.date, stops: day.stops.map(({ placeId, kind, mealType }) => ({ placeId, kind, ...(mealType ? { mealType } : {}) })) }));
}

/** The server labels a moved meal again, because lunch moved to the evening is no longer lunch. */
const relabelled = ({ placeId, kind }: OrderedStop): OrderedStop => ({ placeId, kind });

export function moveStop(days: OrderedDay[], placeId: string, delta: -1 | 1): OrderedDay[] {
  return days.map(day => {
    const from = day.stops.findIndex(stop => stop.placeId === placeId);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= day.stops.length) return day;
    const stops = [...day.stops];
    [stops[from], stops[to]] = [stops[to], relabelled(stops[from])];
    return { ...day, stops };
  });
}

/** Appends the stop to the target day; unknown places and dates change nothing. */
export function moveToDay(days: OrderedDay[], placeId: string, date: string): OrderedDay[] {
  const stop = days.flatMap(day => day.stops).find(s => s.placeId === placeId);
  if (!stop || !days.some(day => day.date === date)) return days;
  return days.map(day => {
    const rest = day.stops.filter(s => s.placeId !== placeId);
    return { ...day, stops: day.date === date ? [...rest, relabelled(stop)] : rest };
  });
}

/** Puts the stop at `index`, counted without the stop itself. An unchanged order returns the same array. */
export function placeStop(days: OrderedDay[], placeId: string, date: string, index: number): OrderedDay[] {
  const from = days.find(day => day.stops.some(stop => stop.placeId === placeId));
  if (!from || !days.some(day => day.date === date)) return days;
  const position = from.stops.findIndex(stop => stop.placeId === placeId);
  if (from.date === date && position === index) return days;
  return days.map(day => {
    if (day.date !== date && day !== from) return day;
    const rest = day.stops.filter(stop => stop.placeId !== placeId);
    return { ...day, stops: day.date === date ? [...rest.slice(0, index), relabelled(from.stops[position]), ...rest.slice(index)] : rest };
  });
}

/** The days in a new order before the server has timed it: the stops move, their times are still the old ones. */
export function previewDays(plan: Itinerary, order: OrderedDay[]): ItineraryDay[] {
  const stops = new Map(plan.days.flatMap(day => day.stops).map(stop => [stop.placeId, stop]));
  return plan.days.map(day => ({
    ...day, stops: (order.find(o => o.date === day.date)?.stops ?? []).flatMap(({ placeId }) => stops.get(placeId) ?? []),
  }));
}

export function removeStop(days: OrderedDay[], placeId: string): OrderedDay[] {
  return days.map(day => ({ ...day, stops: day.stops.filter(stop => stop.placeId !== placeId) }));
}

export const isDiningCategory = (category: string): boolean => category === 'RESTAURANT' || category === 'CAFE';

export function addPlace(days: OrderedDay[], date: string, place: { id: string; category: string }): OrderedDay[] {
  const stops = days.flatMap(day => day.stops);
  if (stops.length >= MAX_STOPS || stops.some(stop => stop.placeId === place.id)) return days;
  return days.map(day => day.date === date
    ? { ...day, stops: [...day.stops, { placeId: place.id, kind: isDiningCategory(place.category) ? 'MEAL' : 'SIGHT' }] } : day);
}

const without = (ids: string[] | undefined, id: string): string[] => (ids ?? []).filter(other => other !== id);

/** Locked places stay when the guest plans again. */
export function toggleLock(request: PlanRequest, placeId: string): PlanRequest {
  const others = without(request.lockedPlaceIds, placeId);
  if (others.length < (request.lockedPlaceIds ?? []).length) return { ...request, lockedPlaceIds: others };
  return others.length >= MAX_LOCKED ? request : { ...request, lockedPlaceIds: [...others, placeId] };
}

/** A place the guest removed must not come back when they plan again. */
export function exclude(request: PlanRequest, placeId: string): PlanRequest {
  return {
    ...request,
    mustVisitPlaceIds: without(request.mustVisitPlaceIds, placeId),
    lockedPlaceIds: without(request.lockedPlaceIds, placeId),
    excludedPlaceIds: [...without(request.excludedPlaceIds, placeId), placeId].slice(-MAX_EXCLUDED),
  };
}

/** A sight the guest added by hand is locked, otherwise planning again could drop it. */
export function include(request: PlanRequest, place: { id: string; category: string }): PlanRequest {
  const next = { ...request, excludedPlaceIds: without(request.excludedPlaceIds, place.id) };
  return isDiningCategory(place.category) || (next.lockedPlaceIds ?? []).includes(place.id) ? next : toggleLock(next, place.id);
}

/** Names the must-visit places of a draft; each one is either scheduled or listed as unscheduled. */
export function mustVisitOf({ request, plan }: ItineraryDraft): { id: string; name: string }[] {
  const names = new Map([...plan.days.flatMap(day => day.stops), ...plan.unscheduled].map(place => [place.placeId, place.name]));
  return (request.mustVisitPlaceIds ?? []).flatMap(id => names.has(id) ? [{ id, name: names.get(id)! }] : []);
}

export const hasViolations = (plan: Itinerary): boolean =>
  plan.days.some(day => day.violations.length > 0 || day.stops.some(stop => stop.violations.length > 0));

export function tripInput(plan: Itinerary, title: string, destination: string): Omit<TripFromItineraryInput, 'requestId'> {
  return {
    title, destination, startDate: plan.startDate, endDate: plan.endDate,
    days: plan.days.map(day => ({
      date: day.date,
      // A stop pushed to midnight by an edit has no usable time range; the place is still saved.
      items: day.stops.map(stop => stop.end > stop.start ? { placeId: stop.placeId, plannedStart: stop.start, plannedEnd: stop.end } : { placeId: stop.placeId }),
    })),
  };
}

/** The same content keeps its request id, so a double click or a retry after a lost answer saves one trip. */
export function createSaveAttempt(newId: () => string) {
  let signature: string | null = null;
  let id = '';
  return (input: Omit<TripFromItineraryInput, 'requestId'>): TripFromItineraryInput => {
    const next = JSON.stringify(input);
    if (next !== signature) { signature = next; id = newId(); }
    return { requestId: id, ...input };
  };
}

type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const DRAFT_KEY = 'checkinn-itinerary-draft';
/** Tells an already open plan page that the chat has replaced its draft. */
export const DRAFT_OPENED_EVENT = 'checkinn:itinerary-draft-opened';

/** One draft per tab, readable only by the account that stored it. */
export function storeDraft(storage: DraftStorage | null, userId: string, draft: ItineraryDraft): boolean {
  try {
    if (!storage) return false;
    storage.setItem(DRAFT_KEY, JSON.stringify({ userId, draft }));
    return true;
  } catch { return false; }
}

export function loadDraft(storage: DraftStorage | null, userId: string): ItineraryDraft | null {
  try {
    const stored = JSON.parse(storage?.getItem(DRAFT_KEY) ?? 'null') as { userId?: unknown; draft?: unknown } | null;
    if (!stored) return null;
    if (stored.userId === userId && isItineraryDraft(stored.draft)) return stored.draft;
    storage?.removeItem(DRAFT_KEY);
    return null;
  } catch { return null; }
}

export function clearDraft(storage: DraftStorage | null): void {
  try { storage?.removeItem(DRAFT_KEY); } catch { /* Storage can be blocked by the browser. */ }
}

/** The Commons page that names the author and licence of a photo, or null for a photo we cannot credit. */
export function photoCreditUrl(imageUrl: string | null): string | null {
  const match = imageUrl?.match(/^https:\/\/[a-z]+\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/);
  return match ? `https://commons.wikimedia.org/wiki/File:${match[1]}` : null;
}

export function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} phút`;
  return minutes % 60 === 0 ? `${minutes / 60} giờ` : `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`;
}
