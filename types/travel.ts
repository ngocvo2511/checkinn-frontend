export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  totalItems: number;
}

export type ListingStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';

export interface OperatorProfile {
  operatorId: string;
  displayName: string;
  hotline: string | null;
}

export interface OperatorProfileInput {
  displayName: string;
  hotline?: string;
}

/* Bus transport */

export interface BusRoute {
  id: string;
  operatorId: string;
  originCityId: string;
  originCityName: string;
  destinationCityId: string;
  destinationCityName: string;
  description: string | null;
  status: ListingStatus;
  rejectionReason: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BusRouteInput {
  originCityId: string;
  destinationCityId: string;
  description?: string;
}

export interface Vehicle {
  id: string;
  plateLabel: string;
  layoutCode: string;
  layoutName: string;
  capacity: number;
  active: boolean;
}

export interface VehicleInput {
  plateLabel?: string;
  layoutCode?: string;
  active?: boolean;
}

export type BusDepartureStatus = 'SCHEDULED' | 'CANCELLED';

export interface OperatorBusDeparture {
  id: string;
  routeId: string;
  vehicleId: string;
  layoutCode: string;
  seatCapacity: number;
  departureAt: string;
  arrivalAt: string;
  seatPrice: number;
  policyCode: string;
  status: BusDepartureStatus;
  cancelReason: string | null;
  heldSeats: number;
  soldSeats: number;
}

export interface BusDepartureInput {
  routeId: string;
  vehicleId: string;
  departureAt: string;
  arrivalAt: string;
  seatPrice: number;
}

export interface BusDeparture {
  id: string;
  routeId: string;
  operatorName: string | null;
  originCityId: string;
  originCityName: string;
  destinationCityId: string;
  destinationCityName: string;
  departureAt: string;
  arrivalAt: string;
  seatPrice: number;
  currency: 'VND';
  layoutCode: string;
  layoutName: string;
  seatCapacity: number;
  availableSeats: number;
  policyCode: string;
}

/** Public maps only show AVAILABLE/UNAVAILABLE; operator previews also show HELD/SOLD. */
export type SeatStatus = 'AVAILABLE' | 'UNAVAILABLE' | 'HELD' | 'SOLD';

export interface Seat {
  code: string;
  deck: number;
  row: number;
  column: number;
  status: SeatStatus;
}

export interface SeatMap {
  departureId: string;
  layoutCode: string;
  layoutName: string;
  decks: number;
  rows: number;
  columns: number;
  seats: Seat[];
}

export interface SeatLayout {
  code: string;
  name: string;
  capacity: number;
  decks: number;
  rows: number;
  columns: number;
  seats: Seat[];
}

/* Tours */

export type TourPolicyCode = 'TOUR_FLEX' | 'TOUR_STRICT';

export interface Tour {
  id: string;
  operatorId: string;
  title: string;
  description: string | null;
  destinationCityId: string;
  destinationCityName: string;
  durationDays: number;
  includedItems: string[];
  excludedItems: string[];
  placeIds: string[];
  imageUrls: string[];
  policyCode: TourPolicyCode;
  status: ListingStatus;
  rejectionReason: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TourInput {
  title: string;
  description?: string;
  destinationCityId: string;
  durationDays: number;
  includedItems?: string[];
  excludedItems?: string[];
  placeIds?: string[];
  imageUrls?: string[];
  policyCode?: TourPolicyCode;
}

export type TourDepartureStatus = 'OPEN' | 'GUARANTEED' | 'CANCELLED';

export interface OperatorTourDeparture {
  id: string;
  tourId: string;
  startDate: string;
  cutoffDate: string;
  price: number;
  capacity: number;
  minGroupSize: number;
  heldSlots: number;
  bookedSlots: number;
  status: TourDepartureStatus;
  cancelReason: string | null;
}

export interface TourDepartureInput {
  tourId: string;
  startDate: string;
  cutoffDate: string;
  price: number;
  capacity: number;
  minGroupSize: number;
}

export interface TourSummary {
  id: string;
  title: string;
  operatorName: string | null;
  destinationCityId: string;
  destinationCityName: string;
  durationDays: number;
  coverImageUrl: string | null;
  priceFrom: number;
  currency: 'VND';
  nextStartDates: string[];
}

export interface PublicTourDeparture {
  id: string;
  startDate: string;
  cutoffDate: string;
  price: number;
  currency: 'VND';
  capacity: number;
  availableSlots: number;
  minGroupSize: number;
  guaranteed: boolean;
}

export interface PublicTour {
  id: string;
  title: string;
  description: string | null;
  operatorName: string | null;
  destinationCityId: string;
  destinationCityName: string;
  durationDays: number;
  includedItems: string[];
  excludedItems: string[];
  placeIds: string[];
  imageUrls: string[];
  policyCode: TourPolicyCode;
  departures: PublicTourDeparture[];
}
