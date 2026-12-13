import type {
  OperatorProfile, OperatorProfileInput, OperatorTourDeparture, Page, PublicTour, Tour, TourDepartureInput,
  TourInput, TourSummary,
} from '../../types/travel.ts';
import {
  isCount, isObject, isOptionalText, isPage, isText, isTextList, listOf, query, travelRequest,
} from './travel-request.ts';
import { reviewEndpoints } from './travel-reviews.ts';

const api = travelRequest('/api/tours');

const STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'];
const DEPARTURE_STATUSES = ['OPEN', 'GUARANTEED', 'CANCELLED'];

const isProfile = (v: unknown) => isObject(v) && isText(v.operatorId) && isText(v.displayName) && isOptionalText(v.hotline);

const isTour = (v: unknown) => isObject(v) && isText(v.id) && isText(v.title) && isText(v.destinationCityId)
  && isText(v.destinationCityName) && isCount(v.durationDays) && isTextList(v.includedItems) && isTextList(v.excludedItems)
  && isTextList(v.placeIds) && isTextList(v.imageUrls) && STATUSES.includes(v.status as string)
  && typeof v.active === 'boolean' && isOptionalText(v.rejectionReason);

const isOperatorDeparture = (v: unknown) => isObject(v) && isText(v.id) && isText(v.tourId) && isText(v.startDate)
  && isText(v.cutoffDate) && isCount(v.price) && isCount(v.capacity) && isCount(v.minGroupSize) && isCount(v.heldSlots)
  && isCount(v.bookedSlots) && DEPARTURE_STATUSES.includes(v.status as string);

const isSummary = (v: unknown) => isObject(v) && isText(v.id) && isText(v.title) && isText(v.destinationCityName)
  && isCount(v.durationDays) && isCount(v.priceFrom) && isTextList(v.nextStartDates) && isOptionalText(v.coverImageUrl)
  && isOptionalText(v.operatorName);

const isPublicDeparture = (v: unknown) => isObject(v) && isText(v.id) && isText(v.startDate) && isCount(v.price)
  && isCount(v.capacity) && isCount(v.availableSlots) && isCount(v.minGroupSize) && typeof v.guaranteed === 'boolean';

const isPublicTour = (v: unknown) => isObject(v) && isText(v.id) && isText(v.title) && isText(v.destinationCityName)
  && isCount(v.durationDays) && isTextList(v.includedItems) && isTextList(v.excludedItems) && isTextList(v.imageUrls)
  && Array.isArray(v.departures) && v.departures.every(isPublicDeparture);

const reviews = reviewEndpoints(api, id => `/${id}/reviews`, id => `/operator/tours/${id}/reviews`);

export const tourApi = {
  reviews,
  search: (params: { destinationCityId: string; from?: string; to?: string; page?: number; size?: number }) =>
    api.read<Page<TourSummary>>(`/search${query(params)}`, isPage<TourSummary>(isSummary)),
  tour: (id: string) => api.read<PublicTour>(`/${encodeURIComponent(id)}`, isPublicTour),

  operator: {
    profile: (token: string) => api.call<OperatorProfile>('/operator/profile', { token }, isProfile),
    saveProfile: (token: string, input: OperatorProfileInput) =>
      api.call<OperatorProfile>('/operator/profile', { token, method: 'PUT', json: input }, isProfile),
    tours: (token: string) => api.call<Tour[]>('/operator/tours', { token }, listOf(isTour)),
    createTour: (token: string, input: TourInput) =>
      api.call<Tour>('/operator/tours', { token, method: 'POST', json: input }, isTour),
    updateTour: (token: string, id: string, input: TourInput) =>
      api.call<Tour>(`/operator/tours/${encodeURIComponent(id)}`, { token, method: 'PUT', json: input }, isTour),
    setTourActive: (token: string, id: string, active: boolean) =>
      api.call<Tour>(`/operator/tours/${encodeURIComponent(id)}/active`, { token, method: 'PUT', json: { active } }, isTour),
    submitTour: (token: string, id: string) =>
      api.call<Tour>(`/operator/tours/${encodeURIComponent(id)}/submit`, { token, method: 'POST' }, isTour),
    departures: (token: string, tourId: string) =>
      api.call<OperatorTourDeparture[]>(`/operator/tours/${encodeURIComponent(tourId)}/departures`, { token }, listOf(isOperatorDeparture)),
    createDeparture: (token: string, input: TourDepartureInput) =>
      api.call<OperatorTourDeparture>('/operator/departures', { token, method: 'POST', json: input }, isOperatorDeparture),
    cancelDeparture: (token: string, id: string, reason: string) =>
      api.call<OperatorTourDeparture>(`/operator/departures/${encodeURIComponent(id)}/cancel`,
        { token, method: 'POST', json: { reason } }, isOperatorDeparture),
  },

  admin: {
    pendingTours: (token: string, page = 0) =>
      api.call<Page<Tour>>(`/admin/tours/pending${query({ page, size: 20 })}`, { token }, isPage<Tour>(isTour)),
    approveTour: (token: string, id: string) =>
      api.call<Tour>(`/admin/tours/${encodeURIComponent(id)}/approve`, { token, method: 'POST' }, isTour),
    rejectTour: (token: string, id: string, reason: string) =>
      api.call<Tour>(`/admin/tours/${encodeURIComponent(id)}/reject`, { token, method: 'POST', json: { reason } }, isTour),
  },
};
