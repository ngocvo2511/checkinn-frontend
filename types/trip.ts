/* Mirrors openspec/changes/trip-order-saga/api-contract.md sections 2 and 3. Money is whole VND. */

export type TripItemType = 'PLACE' | 'HOTEL_STAY' | 'BUS_DEPARTURE' | 'TOUR_DEPARTURE' | 'NOTE';
export type SellableTripItemType = 'HOTEL_STAY' | 'BUS_DEPARTURE' | 'TOUR_DEPARTURE';

export interface HotelStaySelection {
  hotelId: string;
  roomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  quantity: number;
  adults: number;
  children: number;
}

export interface BusDepartureSelection {
  departureId: string;
  seatCodes: string[];
}

export interface TourDepartureSelection {
  departureId: string;
  slots: number;
}

export interface PlaceSelection {
  placeId: string;
}

export type NoteSelection = Record<string, never>;

export interface HotelStayDisplay {
  hotelName: string;
  roomTypeName: string;
  cityName: string | null;
  imageUrl: string | null;
}

export interface BusDepartureDisplay {
  operatorName: string | null;
  originCityName: string;
  destinationCityName: string;
  departureAt: string;
  arrivalAt: string;
  seatPrice: number;
}

export interface TourDepartureDisplay {
  tourTitle: string;
  operatorName: string | null;
  startDate: string;
  durationDays: number;
  unitPrice: number;
  imageUrl: string | null;
}

export interface PlaceDisplay {
  name: string;
  address: string | null;
  imageUrl: string | null;
}

export type NoteDisplay = Record<string, never>;

export interface TripSelectionByType {
  PLACE: PlaceSelection;
  HOTEL_STAY: HotelStaySelection;
  BUS_DEPARTURE: BusDepartureSelection;
  TOUR_DEPARTURE: TourDepartureSelection;
  NOTE: NoteSelection;
}

export interface TripDisplayByType {
  PLACE: PlaceDisplay;
  HOTEL_STAY: HotelStayDisplay;
  BUS_DEPARTURE: BusDepartureDisplay;
  TOUR_DEPARTURE: TourDepartureDisplay;
  NOTE: NoteDisplay;
}

interface TripItemBase {
  id: string;
  dayId: string;
  sortOrder: number;
  title: string | null;
  note: string | null;
  activeOrderId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  /** HH:mm at the destination, both or neither, only on PLACE; absent from older backends. */
  plannedStart?: string | null;
  plannedEnd?: string | null;
}

export type TripItemOf<T extends TripItemType> = TripItemBase & {
  type: T;
  /** Boolean for sellable items, null for PLACE and NOTE. */
  required: T extends SellableTripItemType ? boolean : null;
  selection: TripSelectionByType[T];
  display: TripDisplayByType[T];
};

export type TripItem = { [T in TripItemType]: TripItemOf<T> }[TripItemType];

export type TripItemInput = { [T in TripItemType]: {
  type: T;
  title?: string;
  note?: string;
  /** Omit for PLACE and NOTE; omitted on sellable items means the server default (tours optional). */
  required?: T extends SellableTripItemType ? boolean : never;
  selection: TripSelectionByType[T];
} }[TripItemType];

export interface TripItemUpdate {
  version: number;
  dayId?: string;
  title?: string;
  note?: string;
  required?: boolean;
  /** HH:mm, both or neither, only on PLACE. */
  plannedStart?: string;
  plannedEnd?: string;
  selection?: TripSelectionByType[TripItemType];
}

export interface TripDay {
  id: string;
  dayIndex: number;
  date: string;
  items: TripItem[];
}

export interface TripSummary {
  id: string;
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  dayCount: number;
  itemCount: number;
  sellableItemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TripDetail extends TripSummary {
  version: number;
  days: TripDay[];
}

export interface TripInput {
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
}

export interface TripFromItineraryInput extends TripInput {
  requestId: string;
  days: { date: string; items: { placeId: string; plannedStart?: string; plannedEnd?: string }[] }[];
}

export interface TripUpdate extends TripInput {
  version: number;
}
