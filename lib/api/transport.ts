import type {
  BusDeparture, BusDepartureInput, BusRoute, BusRouteInput, OperatorBusDeparture, OperatorProfile,
  OperatorProfileInput, Page, SeatLayout, SeatMap, Vehicle, VehicleInput,
} from '../../types/travel.ts';
import {
  isCount, isObject, isOptionalText, isPage, isText, listOf, query, travelRequest,
} from './travel-request.ts';
import { reviewEndpoints } from './travel-reviews.ts';

const api = travelRequest('/api/transport');

const STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'];
const SEAT_STATUSES = ['AVAILABLE', 'UNAVAILABLE', 'HELD', 'SOLD'];

const isProfile = (v: unknown) => isObject(v) && isText(v.operatorId) && isText(v.displayName) && isOptionalText(v.hotline);

const isRoute = (v: unknown) => isObject(v) && isText(v.id) && isText(v.originCityId) && isText(v.originCityName)
  && isText(v.destinationCityId) && isText(v.destinationCityName) && STATUSES.includes(v.status as string)
  && typeof v.active === 'boolean' && isOptionalText(v.rejectionReason);

const isVehicle = (v: unknown) => isObject(v) && isText(v.id) && isText(v.plateLabel) && isText(v.layoutCode)
  && isCount(v.capacity) && typeof v.active === 'boolean';

const isOperatorDeparture = (v: unknown) => isObject(v) && isText(v.id) && isText(v.routeId) && isText(v.departureAt)
  && isText(v.arrivalAt) && isCount(v.seatPrice) && isCount(v.seatCapacity) && isCount(v.heldSeats) && isCount(v.soldSeats)
  && (v.status === 'SCHEDULED' || v.status === 'CANCELLED');

const isDeparture = (v: unknown) => isObject(v) && isText(v.id) && isText(v.originCityName) && isText(v.destinationCityName)
  && isText(v.departureAt) && isText(v.arrivalAt) && isCount(v.seatPrice) && isCount(v.availableSeats)
  && isCount(v.seatCapacity) && isText(v.layoutName) && isOptionalText(v.operatorName);

const isSeat = (v: unknown) => isObject(v) && isText(v.code) && isCount(v.deck) && isCount(v.row) && isCount(v.column)
  && SEAT_STATUSES.includes(v.status as string);

const isSeatMap = (v: unknown) => isObject(v) && isText(v.layoutCode) && isCount(v.decks) && isCount(v.rows)
  && isCount(v.columns) && Array.isArray(v.seats) && v.seats.every(isSeat);

const isLayout = (v: unknown) => isObject(v) && isText(v.code) && isText(v.name) && isCount(v.capacity)
  && Array.isArray(v.seats) && v.seats.every(isSeat);

const reviews = reviewEndpoints(api, id => `/routes/${id}/reviews`, id => `/operator/routes/${id}/reviews`);

export const transportApi = {
  reviews,
  search: (params: { originCityId: string; destinationCityId: string; date: string; page?: number; size?: number }) =>
    api.read<Page<BusDeparture>>(`/departures/search${query(params)}`, isPage<BusDeparture>(isDeparture)),
  departure: (id: string) => api.read<BusDeparture>(`/departures/${encodeURIComponent(id)}`, isDeparture),
  seatMap: (id: string) => api.read<SeatMap>(`/departures/${encodeURIComponent(id)}/seats`, isSeatMap),
  layouts: () => api.read<SeatLayout[]>('/layouts', listOf(isLayout)),

  operator: {
    profile: (token: string) => api.call<OperatorProfile>('/operator/profile', { token }, isProfile),
    saveProfile: (token: string, input: OperatorProfileInput) =>
      api.call<OperatorProfile>('/operator/profile', { token, method: 'PUT', json: input }, isProfile),
    routes: (token: string) => api.call<BusRoute[]>('/operator/routes', { token }, listOf(isRoute)),
    createRoute: (token: string, input: BusRouteInput) =>
      api.call<BusRoute>('/operator/routes', { token, method: 'POST', json: input }, isRoute),
    updateRoute: (token: string, id: string, input: BusRouteInput) =>
      api.call<BusRoute>(`/operator/routes/${encodeURIComponent(id)}`, { token, method: 'PUT', json: input }, isRoute),
    setRouteActive: (token: string, id: string, active: boolean) =>
      api.call<BusRoute>(`/operator/routes/${encodeURIComponent(id)}/active`, { token, method: 'PUT', json: { active } }, isRoute),
    submitRoute: (token: string, id: string) =>
      api.call<BusRoute>(`/operator/routes/${encodeURIComponent(id)}/submit`, { token, method: 'POST' }, isRoute),
    routeDepartures: (token: string, routeId: string) =>
      api.call<OperatorBusDeparture[]>(`/operator/routes/${encodeURIComponent(routeId)}/departures`, { token }, listOf(isOperatorDeparture)),
    vehicles: (token: string) => api.call<Vehicle[]>('/operator/vehicles', { token }, listOf(isVehicle)),
    createVehicle: (token: string, input: VehicleInput) =>
      api.call<Vehicle>('/operator/vehicles', { token, method: 'POST', json: input }, isVehicle),
    updateVehicle: (token: string, id: string, input: VehicleInput) =>
      api.call<Vehicle>(`/operator/vehicles/${encodeURIComponent(id)}`, { token, method: 'PUT', json: input }, isVehicle),
    createDeparture: (token: string, input: BusDepartureInput) =>
      api.call<OperatorBusDeparture>('/operator/departures', { token, method: 'POST', json: input }, isOperatorDeparture),
    seatMap: (token: string, id: string) =>
      api.call<SeatMap>(`/operator/departures/${encodeURIComponent(id)}/seats`, { token }, isSeatMap),
    cancelDeparture: (token: string, id: string, reason: string) =>
      api.call<OperatorBusDeparture>(`/operator/departures/${encodeURIComponent(id)}/cancel`,
        { token, method: 'POST', json: { reason } }, isOperatorDeparture),
  },

  admin: {
    pendingRoutes: (token: string, page = 0) =>
      api.call<Page<BusRoute>>(`/admin/routes/pending${query({ page, size: 20 })}`, { token }, isPage<BusRoute>(isRoute)),
    approveRoute: (token: string, id: string) =>
      api.call<BusRoute>(`/admin/routes/${encodeURIComponent(id)}/approve`, { token, method: 'POST' }, isRoute),
    rejectRoute: (token: string, id: string, reason: string) =>
      api.call<BusRoute>(`/admin/routes/${encodeURIComponent(id)}/reject`, { token, method: 'POST', json: { reason } }, isRoute),
  },
};
