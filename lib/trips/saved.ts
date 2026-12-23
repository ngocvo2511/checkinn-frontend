import type { Itinerary, ItineraryBase, OrderedDay, PlanRequest } from '../../types/itinerary.ts';
import type { PlaceSummary } from '../../types/place.ts';
import type { TripDay, TripDetail, TripItem, TripItemOf, TripItemUpdate } from '../../types/trip.ts';
import { VIOLATION_LABELS } from './itinerary.ts';

export const isPlace = (item: TripItem): item is TripItemOf<'PLACE'> => item.type === 'PLACE';
export const isStay = (item: TripItem): item is TripItemOf<'HOTEL_STAY'> => item.type === 'HOTEL_STAY';
export const staysOf = (trip: TripDetail) => trip.days.flatMap(day => day.items).filter(isStay);
export const isTimed = (day: TripDay): boolean => day.items.some(item => isPlace(item) && !!item.plannedStart);

export function itemName(item: TripItem): string {
  switch (item.type) {
    case 'PLACE': return item.title ?? item.display.name;
    case 'NOTE': return item.title ?? 'Ghi chú';
    case 'HOTEL_STAY': return item.display.hotelName;
    case 'BUS_DEPARTURE': return `${item.display.originCityName} → ${item.display.destinationCityName}`;
    case 'TOUR_DEPARTURE': return item.display.tourTitle;
  }
}

/** Puts the item at `index` of a day, counted without the item itself. An unchanged order returns the same array. */
export function placeItem(days: TripDay[], itemId: string, dayId: string, index: number): TripDay[] {
  const from = days.find(day => day.items.some(item => item.id === itemId));
  if (!from || !days.some(day => day.id === dayId)) return days;
  const position = from.items.findIndex(item => item.id === itemId);
  if (from.id === dayId && position === index) return days;
  return days.map(day => {
    if (day.id !== dayId && day !== from) return day;
    const rest = day.items.filter(item => item.id !== itemId);
    return { ...day, items: day.id === dayId ? [...rest.slice(0, index), from.items[position], ...rest.slice(index)] : rest };
  });
}

const MEAL_CATEGORIES = ['RESTAURANT', 'CAFE'];

/** One day of a saved trip as a request to time its places; null when none of them is known any more. */
export function timingRequest(day: TripDay, base: ItineraryBase, places: ReadonlyMap<string, PlaceSummary>): { request: PlanRequest; days: OrderedDay[] } | null {
  const stops = [...new Set(day.items.filter(isPlace).map(item => item.selection.placeId))].flatMap(placeId => {
    const place = places.get(placeId);
    return place ? [{ placeId, kind: MEAL_CATEGORIES.includes(place.category) ? 'MEAL' as const : 'SIGHT' as const }] : [];
  });
  return stops.length === 0 ? null : { request: { base, startDate: day.date, endDate: day.date }, days: [{ date: day.date, stops }] };
}

/** The changed times to store, and what is wrong with them. A stop past midnight has no time range to store. */
export function timingResult(day: TripDay, plan: Itinerary): { updates: { itemId: string; update: TripItemUpdate }[]; problems: string[] } {
  const stops = new Map(plan.days.flatMap(d => d.stops).map(stop => [stop.placeId, stop]));
  const updates = day.items.filter(isPlace).flatMap(item => {
    const stop = stops.get(item.selection.placeId);
    if (!stop || stop.end <= stop.start || (item.plannedStart === stop.start && item.plannedEnd === stop.end)) return [];
    return [{ itemId: item.id, update: { version: item.version, plannedStart: stop.start, plannedEnd: stop.end } }];
  });
  const problems = plan.days.flatMap(d => [
    ...d.stops.flatMap(stop => stop.violations.map(violation => `${stop.name}: ${VIOLATION_LABELS[violation]}`)),
    ...d.violations.map(violation => VIOLATION_LABELS[violation]),
  ]);
  return { updates, problems };
}

/** Times typed by hand can run into the next place. */
export function timeOverlaps(day: TripDay): string[] {
  const timed = day.items.filter(isPlace).filter(item => item.plannedStart && item.plannedEnd);
  return timed.slice(1).flatMap((item, i) => item.plannedStart! < timed[i].plannedEnd! ? [`${itemName(item)} bắt đầu trước khi ${itemName(timed[i])} kết thúc`] : []);
}

export function centerOf(points: readonly { latitude: number; longitude: number }[]): { latitude: number; longitude: number } | null {
  if (points.length === 0) return null;
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  return { latitude: mean(points.map(p => p.latitude)), longitude: mean(points.map(p => p.longitude)) };
}

/** The dates to look for rooms: those of the only stay, otherwise the whole trip. A one-day trip still gets one night. */
export function searchedNights(trip: TripDetail, oneDayCheckOut: string): { checkIn: string; checkOut: string } {
  const stays = staysOf(trip);
  if (stays.length === 1) return { checkIn: stays[0].selection.checkInDate, checkOut: stays[0].selection.checkOutDate };
  return { checkIn: trip.startDate, checkOut: trip.endDate > trip.startDate ? trip.endDate : oneDayCheckOut };
}
