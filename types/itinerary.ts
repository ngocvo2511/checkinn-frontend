/* Mirrors openspec/changes/add-itinerary-planning-agent/api-contract.md section 2. Times are HH:mm at the destination. */

export const THEMES = ['MUSEUM', 'HISTORICAL', 'RELIGIOUS', 'BEACH', 'NATURE', 'VIEWPOINT', 'PARK', 'LANDMARK', 'MARKET', 'ENTERTAINMENT', 'ATTRACTION'] as const;
export type Theme = typeof THEMES[number];
export const PACES = ['RELAXED', 'BALANCED', 'PACKED'] as const;
export type Pace = typeof PACES[number];
export type StopKind = 'SIGHT' | 'MEAL';
export type MealType = 'LUNCH' | 'DINNER';
export type StopViolation = 'CLOSED' | 'WAIT_TOO_LONG';
export type DayViolation = 'DAY_END_EXCEEDED' | 'PACE_EXCEEDED';

export interface ItineraryBase {
  latitude: number;
  longitude: number;
  label?: string | null;
}

export interface PlanRequest {
  base: ItineraryBase;
  startDate: string;
  endDate: string;
  dayStart?: string;
  dayEnd?: string;
  firstDayStart?: string;
  lastDayEnd?: string;
  pace?: Pace;
  interests?: Theme[];
  mustVisitPlaceIds?: string[];
  excludedPlaceIds?: string[];
  lockedPlaceIds?: string[];
  meals?: boolean;
  radiusKm?: number;
}

export interface OrderedStop {
  placeId: string;
  kind: StopKind;
  mealType?: MealType | null;
}

export interface OrderedDay {
  date: string;
  stops: OrderedStop[];
}

export interface ItineraryStop {
  placeId: string;
  kind: StopKind;
  mealType: MealType | null;
  name: string;
  category: string;
  theme: Theme | null;
  latitude: number;
  longitude: number;
  coverImageUrl: string | null;
  descriptionUrl: string | null;
  arrival: string;
  start: string;
  end: string;
  travelMinutes: number;
  travelKm: number;
  waitMinutes: number;
  freeMinutes: number;
  hoursSource: 'RECORDED' | 'ASSUMED';
  travelEstimated: boolean;
  violations: StopViolation[];
}

export interface ItineraryDay {
  date: string;
  startTime: string;
  endTime: string;
  travelMinutes: number;
  waitMinutes: number;
  returnTravelMinutes: number;
  returnTravelEstimated: boolean;
  violations: DayViolation[];
  stops: ItineraryStop[];
}

export interface Itinerary {
  base: ItineraryBase;
  startDate: string;
  endDate: string;
  pace: Pace;
  days: ItineraryDay[];
  totals: { sights: number; travelMinutes: number; waitMinutes: number };
  unscheduled: { placeId: string; name: string; reason: 'CLOSED_ON_TRIP_DATES' | 'NOT_ENOUGH_TIME' | 'TOO_FAR' }[];
  warnings: { code: 'FEW_CANDIDATES' | 'LUNCH_NOT_PLANNED' | 'DINNER_NOT_PLANNED'; date: string | null }[];
  timeLimited: boolean;
}

/** A room the guest picked for the draft. Nothing is held; saving adds it to the trip, where it can be booked. */
export interface PlannedStay {
  hotelId: string;
  hotelName: string;
  roomTypeId: string;
  roomTypeName: string | null;
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
  children: number;
  totalPerNight: number;
  /** The start point before the hotel replaced it. */
  previousBase: ItineraryBase;
}

/** An unsaved itinerary with the request it answers; the chat hands it to the plan page in this shape, without a stay. */
export interface ItineraryDraft {
  request: PlanRequest;
  plan: Itinerary;
  stay?: PlannedStay;
}
