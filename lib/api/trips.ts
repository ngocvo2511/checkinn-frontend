import type {
  TripDay, TripDetail, TripFromItineraryInput, TripInput, TripItem, TripItemInput, TripItemType, TripItemUpdate, TripSummary, TripUpdate,
} from '../../types/trip.ts';
import type { Page } from '../../types/travel.ts';
import { isCount, isObject, isPage, isText, query, travelRequest } from './travel-request.ts';

export const TRIP_MESSAGES: Record<string, string> = {
  TRIP_TOO_LONG: 'Chuyến đi chỉ được kéo dài tối đa 30 ngày.',
  TRIP_DAYS_NOT_EMPTY: 'Không thể bỏ những ngày đang có mục trong lịch trình. Hãy xóa hoặc chuyển các mục trước.',
  ITEM_OUTSIDE_TRIP_DATES: 'Mục này nằm ngoài khoảng ngày của chuyến đi.',
  ITEM_TYPE_IMMUTABLE: 'Không thể đổi loại của mục đã thêm.',
  LISTING_NOT_FOUND: 'Dịch vụ này không còn được mở bán hoặc chưa được công bố.',
  STALE_VERSION: 'Lịch trình vừa được thay đổi ở nơi khác. Hãy tải lại rồi thử lại.',
  REQUEST_ID_CONFLICT: 'Lịch trình này đã được lưu với nội dung khác. Hãy tải lại trang rồi thử lại.',
  DEPENDENCY_UNAVAILABLE: 'Chưa thể kiểm tra dịch vụ lúc này. Vui lòng thử lại sau.',
};

const api = travelRequest('/api/trips', TRIP_MESSAGES);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isDate = (v: unknown): v is string => typeof v === 'string' && DATE.test(v);
export const isNullableCount = (v: unknown) => v === null || isCount(v);
export const isNullableText = (v: unknown) => v === null || typeof v === 'string';
const isPositive = (v: unknown) => Number.isInteger(v) && (v as number) > 0;

export const SELLABLE_ITEM_TYPES: readonly TripItemType[] = ['HOTEL_STAY', 'BUS_DEPARTURE', 'TOUR_DEPARTURE'];
const ITEM_TYPES: readonly TripItemType[] = ['PLACE', 'NOTE', ...SELLABLE_ITEM_TYPES];

export const isHotelSelection = (v: unknown) => isObject(v) && isText(v.hotelId) && isText(v.roomTypeId)
  && isDate(v.checkInDate) && isDate(v.checkOutDate) && v.checkOutDate > v.checkInDate
  && isPositive(v.quantity) && isPositive(v.adults) && isCount(v.children);
export const isBusSelection = (v: unknown) => isObject(v) && isText(v.departureId) && Array.isArray(v.seatCodes)
  && v.seatCodes.length > 0 && v.seatCodes.every(isText);
export const isTourSelection = (v: unknown) => isObject(v) && isText(v.departureId) && isPositive(v.slots);
const isPlaceSelection = (v: unknown) => isObject(v) && isText(v.placeId);

export const isHotelDisplay = (v: unknown) => isObject(v) && isText(v.hotelName) && isText(v.roomTypeName)
  && isNullableText(v.cityName) && isNullableText(v.imageUrl);
export const isBusDisplay = (v: unknown) => isObject(v) && isNullableText(v.operatorName) && isText(v.originCityName)
  && isText(v.destinationCityName) && isText(v.departureAt) && isText(v.arrivalAt) && isCount(v.seatPrice);
export const isTourDisplay = (v: unknown) => isObject(v) && isText(v.tourTitle) && isNullableText(v.operatorName)
  && isDate(v.startDate) && isPositive(v.durationDays) && isCount(v.unitPrice) && isNullableText(v.imageUrl);
const isPlaceDisplay = (v: unknown) => isObject(v) && isText(v.name) && isNullableText(v.address) && isNullableText(v.imageUrl);

const ITEM_SHAPES: Record<TripItemType, { selection: (v: unknown) => boolean; display: (v: unknown) => boolean }> = {
  PLACE: { selection: isPlaceSelection, display: isPlaceDisplay },
  NOTE: { selection: isObject, display: isObject },
  HOTEL_STAY: { selection: isHotelSelection, display: isHotelDisplay },
  BUS_DEPARTURE: { selection: isBusSelection, display: isBusDisplay },
  TOUR_DEPARTURE: { selection: isTourSelection, display: isTourDisplay },
};

export const isTripItem = (v: unknown): v is TripItem => {
  if (!isObject(v) || !ITEM_TYPES.includes(v.type as TripItemType)) return false;
  const type = v.type as TripItemType;
  const sellable = SELLABLE_ITEM_TYPES.includes(type);
  return isText(v.id) && isText(v.dayId) && isCount(v.sortOrder) && isNullableText(v.title) && isNullableText(v.note)
    && (sellable ? typeof v.required === 'boolean' : v.required === null)
    && ITEM_SHAPES[type].selection(v.selection) && ITEM_SHAPES[type].display(v.display)
    && [v.plannedStart, v.plannedEnd].every(time => time === undefined || isNullableText(time))
    && isNullableText(v.activeOrderId) && isCount(v.version) && isText(v.createdAt) && isText(v.updatedAt);
};

export const isTripDay = (v: unknown): v is TripDay => isObject(v) && isText(v.id) && isCount(v.dayIndex) && isDate(v.date)
  && Array.isArray(v.items) && v.items.every(isTripItem);

export const isTripSummary = (v: unknown): v is TripSummary => isObject(v) && isText(v.id) && isText(v.title)
  && isText(v.destination) && isDate(v.startDate) && isDate(v.endDate) && v.endDate >= v.startDate
  && isPositive(v.dayCount) && isCount(v.itemCount) && isCount(v.sellableItemCount)
  && isText(v.createdAt) && isText(v.updatedAt);

export const isTripDetail = (v: unknown): v is TripDetail => isTripSummary(v) && isObject(v) && isCount(v.version)
  && Array.isArray(v.days) && v.days.every(isTripDay);

const path = (id: string) => `/${encodeURIComponent(id)}`;

export const tripApi = {
  list: (token: string, page = 0, size = 20) =>
    api.call<Page<TripSummary>>(query({ page, size }), { token }, isPage<TripSummary>(isTripSummary)),
  get: (token: string, tripId: string) => api.call<TripDetail>(path(tripId), { token }, isTripDetail),
  create: (token: string, input: TripInput) =>
    api.call<TripDetail>('', { token, method: 'POST', json: input }, isTripDetail),
  createFromItinerary: (token: string, input: TripFromItineraryInput) =>
    api.call<TripDetail>('/from-itinerary', { token, method: 'POST', json: input }, isTripDetail),
  update: (token: string, tripId: string, input: TripUpdate) =>
    api.call<TripDetail>(path(tripId), { token, method: 'PUT', json: input }, isTripDetail),
  remove: (token: string, tripId: string) => api.callEmpty(path(tripId), { token, method: 'DELETE' }),

  addItem: (token: string, tripId: string, dayId: string, input: TripItemInput) =>
    api.call<TripItem>(`${path(tripId)}/days${path(dayId)}/items`, { token, method: 'POST', json: input }, isTripItem),
  updateItem: (token: string, tripId: string, itemId: string, input: TripItemUpdate) =>
    api.call<TripItem>(`${path(tripId)}/items${path(itemId)}`, { token, method: 'PUT', json: input }, isTripItem),
  removeItem: (token: string, tripId: string, itemId: string) =>
    api.callEmpty(`${path(tripId)}/items${path(itemId)}`, { token, method: 'DELETE' }),
  reorderDay: (token: string, tripId: string, dayId: string, itemIds: string[]) =>
    api.call<TripDay>(`${path(tripId)}/days${path(dayId)}/items/order`, { token, method: 'PUT', json: { itemIds } }, isTripDay),
};
