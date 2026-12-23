import {
  PACES, THEMES, type Itinerary, type ItineraryDay, type ItineraryDraft, type ItineraryStop, type OrderedDay, type PlannedStay, type PlanRequest,
} from '../../types/itinerary.ts';
import { isCount, isObject, isText, travelRequest } from './travel-request.ts';

const MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: 'Thông tin lập lịch chưa hợp lệ. Vui lòng kiểm tra lại.',
  NO_CANDIDATES: 'Chưa có điểm tham quan nào quanh khu vực này. Hãy chọn điểm đến khác.',
  PLANNER_BUSY: 'Hệ thống đang lập nhiều lịch trình cùng lúc. Vui lòng thử lại sau ít giây.',
  PLACES_UNAVAILABLE: 'Chưa đọc được dữ liệu địa điểm. Vui lòng thử lại sau.',
  DEPENDENCY_UNAVAILABLE: 'Dịch vụ lập lịch đang tạm gián đoạn. Vui lòng thử lại sau.',
};

const api = travelRequest('/api/agent/itineraries', MESSAGES);

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const oneOf = (v: unknown, values: readonly string[]) => typeof v === 'string' && values.includes(v);
const isTime = (v: unknown) => typeof v === 'string' && TIME.test(v);
const isDate = (v: unknown) => typeof v === 'string' && DATE.test(v);
const isNumber = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const nullable = (v: unknown, valid: (v: unknown) => boolean) => v === null || valid(v);
const every = (v: unknown, valid: (v: unknown) => boolean) => Array.isArray(v) && v.every(valid);
const isPoint = (v: unknown) => isObject(v) && isNumber(v.latitude) && isNumber(v.longitude);
const isBase = (v: unknown) => isPoint(v) && ((v as { label?: unknown }).label == null || typeof (v as { label?: unknown }).label === 'string');

const isStop = (v: unknown): v is ItineraryStop => isObject(v) && isPoint(v) && isText(v.placeId) && isText(v.name) && isText(v.category)
  && oneOf(v.kind, ['SIGHT', 'MEAL']) && nullable(v.mealType, m => oneOf(m, ['LUNCH', 'DINNER'])) && nullable(v.theme, t => oneOf(t, THEMES))
  && nullable(v.coverImageUrl, isText) && nullable(v.descriptionUrl, isText)
  && isTime(v.arrival) && isTime(v.start) && isTime(v.end) && isNumber(v.travelKm)
  && [v.travelMinutes, v.waitMinutes, v.freeMinutes].every(isCount) && oneOf(v.hoursSource, ['RECORDED', 'ASSUMED'])
  && typeof v.travelEstimated === 'boolean' && every(v.violations, x => oneOf(x, ['CLOSED', 'WAIT_TOO_LONG']));

const isDay = (v: unknown): v is ItineraryDay => isObject(v) && isDate(v.date) && isTime(v.startTime) && isTime(v.endTime)
  && [v.travelMinutes, v.waitMinutes, v.returnTravelMinutes].every(isCount) && typeof v.returnTravelEstimated === 'boolean'
  && every(v.violations, x => oneOf(x, ['DAY_END_EXCEEDED', 'PACE_EXCEEDED'])) && every(v.stops, isStop);

export const isItinerary = (v: unknown): v is Itinerary => isObject(v) && isBase(v.base) && isDate(v.startDate) && isDate(v.endDate)
  && oneOf(v.pace, PACES) && every(v.days, isDay) && (v.days as unknown[]).length > 0 && (v.days as unknown[]).length <= 5
  && isObject(v.totals) && [v.totals.sights, v.totals.travelMinutes, v.totals.waitMinutes].every(isCount)
  && every(v.unscheduled, u => isObject(u) && isText(u.placeId) && isText(u.name) && oneOf(u.reason, ['CLOSED_ON_TRIP_DATES', 'NOT_ENOUGH_TIME', 'TOO_FAR']))
  && every(v.warnings, w => isObject(w) && oneOf(w.code, ['FEW_CANDIDATES', 'LUNCH_NOT_PLANNED', 'DINNER_NOT_PLANNED']) && nullable(w.date, isDate))
  && typeof v.timeLimited === 'boolean';

const optional = (v: unknown, valid: (v: unknown) => boolean) => v === undefined || valid(v);

export const isPlanRequest = (v: unknown): v is PlanRequest => isObject(v) && isBase(v.base) && isDate(v.startDate) && isDate(v.endDate)
  && [v.dayStart, v.dayEnd, v.firstDayStart, v.lastDayEnd].every(t => optional(t, isTime)) && optional(v.pace, p => oneOf(p, PACES))
  && optional(v.interests, i => every(i, t => oneOf(t, THEMES)))
  && [v.mustVisitPlaceIds, v.excludedPlaceIds, v.lockedPlaceIds].every(ids => optional(ids, i => every(i, isText)))
  && optional(v.meals, m => typeof m === 'boolean') && optional(v.radiusKm, isNumber);

const isPlannedStay = (v: unknown): v is PlannedStay => isObject(v) && [v.hotelId, v.hotelName, v.roomTypeId].every(isText) && nullable(v.roomTypeName, isText)
  && isDate(v.checkIn) && isDate(v.checkOut) && (v.checkOut as string) > (v.checkIn as string)
  && [v.rooms, v.adults, v.children].every(isCount) && isNumber(v.totalPerNight) && isBase(v.previousBase);

export const isItineraryDraft = (v: unknown): v is ItineraryDraft => isObject(v) && isPlanRequest(v.request) && isItinerary(v.plan)
  && optional(v.stay, isPlannedStay);

export const itineraryApi = {
  plan: (token: string, request: PlanRequest) =>
    api.call<Itinerary>('/plan', { token, method: 'POST', json: request }, isItinerary),
  /** Times the given order and reports what it breaks; the order itself never changes. */
  evaluate: (token: string, request: PlanRequest, days: OrderedDay[]) =>
    api.call<Itinerary>('/evaluate', { token, method: 'POST', json: { ...request, days } }, isItinerary),
};
