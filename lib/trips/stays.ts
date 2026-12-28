import type { Itinerary, ItineraryBase, ItineraryDraft, PlannedStay, PlanRequest } from '../../types/itinerary.ts';
import type { TripDetail, TripItemInput } from '../../types/trip.ts';
import { addDays } from './flow.ts';

interface Point { latitude: number; longitude: number }
type MaybePoint = { latitude?: number | null; longitude?: number | null } | null | undefined;

/** Farther than this, hotels of the nearest city are not a base for the itinerary. */
const MAX_CITY_KM = 60;

export function pointOf(value: MaybePoint): Point | null {
  return typeof value?.latitude === 'number' && typeof value.longitude === 'number' && Number.isFinite(value.latitude) && Number.isFinite(value.longitude)
    ? { latitude: value.latitude, longitude: value.longitude } : null;
}

export function distanceKm(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const h = Math.sin((b.latitude - a.latitude) * rad / 2) ** 2
    + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((b.longitude - a.longitude) * rad / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function nearestCity<C extends { latitude?: number | null; longitude?: number | null }>(cities: readonly C[], from: Point): C | null {
  let best: C | null = null;
  let bestKm = MAX_CITY_KM;
  for (const city of cities) {
    const point = pointOf(city);
    const km = point ? distanceKm(from, point) : Infinity;
    if (km <= bestKm) { best = city; bestKm = km; }
  }
  return best;
}

export const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

/** The longest city name inside a free text such as "Đà Lạt, Lâm Đồng". */
export function cityByName<C extends { name: string }>(cities: readonly C[], text: string): C | null {
  const words = ` ${plain(text).replace(/[^a-z0-9]+/g, ' ')} `;
  return cities.filter(city => words.includes(` ${plain(city.name).replace(/[^a-z0-9]+/g, ' ')} `))
    .sort((a, b) => b.name.length - a.name.length)[0] ?? null;
}

export const nightsBetween = (checkIn: string, checkOut: string): number => Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000);

/** A one-day itinerary still gets one night. */
export function stayDates(plan: Pick<Itinerary, 'startDate' | 'endDate'>): { checkIn: string; checkOut: string; nights: number } {
  const checkOut = plan.endDate > plan.startDate ? plan.endDate : addDays(plan.startDate, 1);
  return { checkIn: plan.startDate, checkOut, nights: nightsBetween(plan.startDate, checkOut) };
}

/** Closest to the stops first; hotels without coordinates keep their order at the end. */
export function rankByDistance<H extends { address?: MaybePoint }>(hotels: readonly H[], stops: readonly Point[]): { hotel: H; averageKm: number | null }[] {
  return hotels.map(hotel => {
    const point = pointOf(hotel.address);
    return { hotel, averageKm: point && stops.length > 0 ? stops.reduce((sum, stop) => sum + distanceKm(point, stop), 0) / stops.length : null };
  }).sort((a, b) => (a.averageKm ?? Infinity) === (b.averageKm ?? Infinity) ? 0 : (a.averageKm ?? Infinity) - (b.averageKm ?? Infinity));
}

/** The guest's label stays, because it names the destination and the trip. */
export function startFrom(request: PlanRequest, point: Point): PlanRequest {
  const base: ItineraryBase = { latitude: point.latitude, longitude: point.longitude, label: request.base.label };
  return { ...request, base };
}

/** The chosen stay fits only the dates and the start point it was chosen for. Without it the itinerary starts where it did before. */
export function withStay(draft: ItineraryDraft | null, request: PlanRequest): { request: PlanRequest; stay?: PlannedStay } {
  const stay = draft?.stay;
  if (!draft || !stay || draft.request.base.latitude !== request.base.latitude || draft.request.base.longitude !== request.base.longitude) return { request };
  const dates = stayDates(request);
  return dates.checkIn === stay.checkIn && dates.checkOut === stay.checkOut ? { request, stay } : { request: startFrom(request, stay.previousBase) };
}

export function stayItem(stay: PlannedStay): Extract<TripItemInput, { type: 'HOTEL_STAY' }> {
  return {
    type: 'HOTEL_STAY', required: true,
    selection: { hotelId: stay.hotelId, roomTypeId: stay.roomTypeId, checkInDate: stay.checkIn, checkOutDate: stay.checkOut, quantity: stay.rooms, adults: stay.adults, children: stay.children },
  };
}

/** Saving again after a lost answer returns the same trip, which may already have the stay. */
export function hasStay(trip: TripDetail, stay: PlannedStay): boolean {
  return trip.days.some(day => day.items.some(item => item.type === 'HOTEL_STAY' && item.selection.hotelId === stay.hotelId
    && item.selection.roomTypeId === stay.roomTypeId && item.selection.checkInDate === stay.checkIn));
}
