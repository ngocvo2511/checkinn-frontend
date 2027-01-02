import { validArticleId } from './help.ts';
import type { ItineraryDraft } from '../../types/itinerary.ts';
import { isItineraryDraft } from './itineraries.ts';
import { ApiRequestError, bookingFetch, responseError, transportError } from './request-error.ts';

export interface AgentCard {
  type: string; source: string; reference?: string | null;
  hotelId?: string | null; roomTypeId?: string | null; name?: string | null; cityName?: string | null;
  starRating?: number | null; referencePrice?: number | null; referenceTotalPerNight?: number | null;
  priceScope?: string | null; quantity?: number | null; available?: boolean | null; availableRooms?: number | null;
  availabilityScope?: string | null; checkIn?: string | null; checkOut?: string | null; checkedAt?: string | null;
  capacityAdults?: number | null; capacityChildren?: number | null; totalReviews?: number | null; averageRating?: number | null;
  checkInTime?: string | null; timeZone?: string | null; freeCancellationHours?: number | null; policyScope?: string | null;
  retrievedAt?: string | null; selectionOrdinal?: number | null;
  /** Phase 8: server-built handoff to the existing /booking page (verified room, dates, occupancy, availability). */
  bookingLink?: BookingLink;
  /** Only on a checked, available room when the server can book it in the chat: the target of BOOKING_PREVIEW. */
  previewReference?: string;
}
export interface BookingLink { path: '/booking'; params: Record<BookingLinkParam, string> }
export const BOOKING_LINK_PARAMS = ['hotelId','hotelName','roomId','roomName','roomPrice','checkIn','checkOut','adults','children','rooms','quantity'] as const;
export type BookingLinkParam = typeof BOOKING_LINK_PARAMS[number];
export interface PendingOccupancy { confirmationType: 'OCCUPANCY'; adults: number; children: number; rooms: number }
/** Model-proposed value the backend holds unconfirmed; never used for a READ until repeated through /confirmations. */
export type PendingProposal = { confirmationType: 'STAY_DATES'; checkIn: string; checkOut: string }
  | { confirmationType: 'DESTINATION'; cityName: string }
  /** Phase 7: catalog codes the model picked for a type/amenity phrase; at least one list is present. */
  | { confirmationType: 'FILTERS'; accommodationTypes?: string[]; amenityCodes?: string[] };
/**
 * Typed READ (POST /reads). Phase 7: only CANCELLATION_POLICY is read without a target. Phase 8 personal reads:
 * MY_BOOKINGS (no reference), BOOKING_DETAIL and CANCEL_PREVIEW (a booking card's reference).
 */
export const READ_TYPES = ['CANCELLATION_POLICY','HOTEL_DETAIL','ROOMS','ROOM_DETAIL','REVIEWS','AVAILABILITY','MY_BOOKINGS','BOOKING_DETAIL','CANCEL_PREVIEW','BOOKING_PREVIEW'] as const;
export type ReadType = typeof READ_TYPES[number];
export const BOOKING_READS: readonly ReadType[] = ['BOOKING_DETAIL','CANCEL_PREVIEW'];
/** Read types that always name a card. */
const TARGETED_READS: readonly ReadType[] = [...BOOKING_READS,'BOOKING_PREVIEW'];
/** What the server may suggest as a button of its own: a booking preview always belongs to a room card. */
const SUGGESTED_READS: readonly string[] = READ_TYPES.filter(t => t !== 'BOOKING_PREVIEW');
/** Read types sent without a reference. */
export const UNTARGETED_READS: readonly ReadType[] = ['CANCELLATION_POLICY','MY_BOOKINGS'];
export const BOOKING_STATUSES = ['PENDING','PENDING_PAYMENT','CONFIRMED','CHECKED_IN','CHECKED_OUT','CANCELLED','NO_SHOW'] as const;
/** Phase 8: one of the caller's own bookings; the server's opaque reference is the only identifier the UI sees. */
export interface AgentBookingCard {
  reference: string; hotelName?: string; roomName?: string; checkIn?: string; checkOut?: string; adults?: number; children?: number;
  rooms?: number; status: typeof BOOKING_STATUSES[number]; totalAmount?: number; paidAmount?: number; paymentMethod?: string;
  paymentState?: 'PAID' | 'UNPAID'; actions: ('DETAIL' | 'CANCEL')[];
}
export const CANCEL_OUTCOMES = ['CANCELLABLE_NO_CHARGE','CANCELLABLE_FULL_REFUND_REQUEST','REVIEW_REQUIRED','NOT_CANCELLABLE','ALREADY_CANCELLED','RECONCILIATION_REQUIRED','ORDER_BACKED'] as const;
/** Server-issued cancellation card; confirmable (with a single-use confirmationId) only for CANCELLABLE_* outcomes. */
export interface AgentCancelWrite {
  confirmationType: 'CANCEL_BOOKING'; confirmationId?: string; confirmable: boolean; hotelName?: string; roomName?: string;
  checkIn?: string; checkOut?: string; outcome: typeof CANCEL_OUTCOMES[number]; reasonCode?: string; refundAmount?: number; currency?: string;
  freeCancellationUntil?: string; expiresAt?: string;
}
/** What a booking card offers, read by the server when it issued the card. existingBooking: another stay of the guest there in those dates. */
export interface AgentNewBooking {
  adults: number; children: number; rooms: number; nights: number; unitPrice: number; totalAmount: number; cancellationPolicyVersion: string;
  checkInTime: string; timeZone: string; freeCancellationHours: number; existingBooking: 'NONE' | 'OVERLAP' | 'NOT_CHECKED';
}
/** Server-issued booking card: always confirmable, with a single-use ID. */
export interface AgentBookingWrite {
  confirmationType: 'CREATE_BOOKING'; confirmationId: string; confirmable: true; hotelName: string; roomName: string; checkIn: string; checkOut: string;
  outcome: 'READY'; currency: 'VND'; expiresAt: string; booking: AgentNewBooking;
}
export type AgentPendingWrite = AgentCancelWrite | AgentBookingWrite;
export interface PaymentLink { path: '/booking/payment'; params: { bookingId: string } }
/** Outcome of a confirmed write as the server observed it (never assumed). paymentLink: on a CREATED booking only. */
export interface AgentWriteResult {
  confirmationType: 'CANCEL_BOOKING' | 'CREATE_BOOKING'; confirmationId: string; outcome: string; refundAmount?: number; currency?: string;
  refundRequested: boolean; replayed: boolean; holdExpiresAt?: string; paymentLink?: PaymentLink;
}
export interface CancelBookingConfirmation { confirmationType: 'CANCEL_BOOKING'; confirmationId: string }
export interface BookingContact { name: string; email: string; phone: string }
/** The contact lives in this one request: never in the chat history, a storage or a URL. */
export interface CreateBookingConfirmation {
  confirmationType: 'CREATE_BOOKING'; confirmationId: string; contact: BookingContact; acceptedCancellationPolicyVersion: string;
}
type Confirmation = PendingOccupancy | PendingProposal | CancelBookingConfirmation | CreateBookingConfirmation;
export interface AgentConversation {
  conversationId: string; revision: number; status: string; outcome: string | null; message: string | null;
  criteria: Record<string, unknown> | null; missingCriteria: string[]; pendingClarification: string | null;
  pendingConfirmation: PendingOccupancy | null; selection: Record<string, unknown> | null;
  results: AgentCard[]; requiredActions: string[]; disclosures: string[]; errors: string[]; ingressGeneration: number | null;
  /** Added in hybrid NLU; absent from older backends. */
  pendingProposals?: PendingProposal[];
  /**
   * Phase 6A: the same message may be sent again by the user (never automatically). Absent from older backends;
   * normalized to false then.
   */
  retryable: boolean;
  /** Phase 7: READs the UI may offer as buttons (e.g. general cancellation policy after a refusal); [] when absent. */
  suggestedReads: ReadType[];
  /** Phase 8 (absent from older backends: [] / null). */
  bookings: AgentBookingCard[]; pendingWrite: AgentPendingWrite | null; writeResult: AgentWriteResult | null;
  /**
   * Phase 9B, GET /{id} only: the stored text history (oldest first, at most 8, PII-masked by the server). Absent from
   * older backends and from every other response; a malformed list is dropped (no history), never a failed snapshot.
   */
  history?: AgentHistoryEntry[];
  /** The itinerary draft of the conversation; null when there is none, from an older backend, or when it is malformed. */
  itinerary: ItineraryDraft | null;
  /** Where the words of the answer come from; absent for other answers, from an older backend, or when malformed. */
  sources?: AgentSource[];
}
/** `excerpt` is absent when the answer already is that text; `articleId` is only on a help article. */
export interface AgentSource { title: string; type: string; excerpt?: string; articleId?: string }
export function validSources(v: unknown): v is AgentSource[] {
  return Array.isArray(v) && v.length > 0 && v.length <= 6 && v.every(s => object(s)
    && typeof s.title === 'string' && s.title.trim().length > 0 && s.title.length <= 300
    && typeof s.type === 'string' && /^[A-Z][A-Z_]{0,31}$/.test(s.type)
    && (s.excerpt === undefined || (typeof s.excerpt === 'string' && s.excerpt.length <= 1000))
    && (s.articleId === undefined || validArticleId(s.articleId)));
}
/** The answer is guidance from the help center. */
export const guidanceShown = (v: AgentConversation | null) => v?.sources?.some(s => s.type === 'HELP') ?? false;
export interface AgentHistoryEntry { role: 'USER' | 'ASSISTANT'; text: string }
/** Bounds of a history line: the server keeps at most 8; a request is at most 4096 bytes, an answer is bounded by the 1 MiB state; 16000 characters is far above any template answer. */
export const MAX_HISTORY_ENTRIES = 8, MAX_HISTORY_TEXT = 16000;
export function validHistory(v: unknown): v is AgentHistoryEntry[] {
  return Array.isArray(v) && v.length <= MAX_HISTORY_ENTRIES && v.every(e => object(e) && Object.keys(e).length === 2
    && (e.role === 'USER' || e.role === 'ASSISTANT') && typeof e.text === 'string' && e.text.length <= MAX_HISTORY_TEXT);
}
/** Agent error with the envelope's retryable advice (false when absent or not a boolean: older backends, Gateway errors). */
export class AgentRequestError extends ApiRequestError {
  readonly retryable: boolean;
  constructor(status: number, code: string, message: string, retryable: boolean, requestId?: string) {
    super(status, code, message, requestId); this.name = 'AgentRequestError'; this.retryable = retryable;
  }
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');
const nullableText = (v: unknown) => v === null || typeof v === 'string';
const integer = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
export const validReference = (v: unknown): v is string => typeof v === 'string' && /^ref_[A-Za-z0-9_-]{32}$/.test(v);
const civilDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const exactKeys = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).length === keys.length && keys.every(k => k in v);
const codes = (v: unknown, max: number): v is string[] => Array.isArray(v) && v.length > 0 && v.length <= max
  && v.every(x => typeof x === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(x)) && new Set(v).size === v.length;
export function validProposal(v: unknown): v is PendingProposal {
  if (!object(v)) return false;
  if (v.confirmationType === 'STAY_DATES') return exactKeys(v, ['confirmationType','checkIn','checkOut']) && civilDate(v.checkIn) && civilDate(v.checkOut) && v.checkIn < v.checkOut;
  if (v.confirmationType === 'DESTINATION') return exactKeys(v, ['confirmationType','cityName']) && typeof v.cityName === 'string'
    && v.cityName.trim().length > 0 && v.cityName.length <= 120;
  if (v.confirmationType === 'FILTERS') {
    const keys = Object.keys(v);
    if (!keys.every(k => ['confirmationType','accommodationTypes','amenityCodes'].includes(k)) || keys.length < 2) return false;
    return (v.accommodationTypes === undefined || codes(v.accommodationTypes, 20)) && (v.amenityCodes === undefined || codes(v.amenityCodes, 10));
  }
  return false;
}
export const validConfirmationId = (v: unknown): v is string => typeof v === 'string' && /^cf_[A-Za-z0-9_-]{22}$/.test(v);
const shortText = (v: unknown, max = 300) => v === undefined || (typeof v === 'string' && v.length <= max);
const amount = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
const optionalInt = (v: unknown, max: number) => v === undefined || (integer(v) && v <= max);
const instantText = (v: unknown) => v === undefined || (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)));
const keysWithin = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every(k => keys.includes(k));
const BOOKING_KEYS = ['reference','hotelName','roomName','checkIn','checkOut','adults','children','rooms','status','totalAmount','paidAmount','paymentMethod','paymentState','actions'];
export function validBookingCard(v: unknown): v is AgentBookingCard {
  return object(v) && keysWithin(v, BOOKING_KEYS) && validReference(v.reference) && shortText(v.hotelName) && shortText(v.roomName)
    && (v.checkIn === undefined || civilDate(v.checkIn)) && (v.checkOut === undefined || civilDate(v.checkOut))
    && optionalInt(v.adults, 40) && optionalInt(v.children, 40) && optionalInt(v.rooms, 20)
    && typeof v.status === 'string' && (BOOKING_STATUSES as readonly string[]).includes(v.status) && amount(v.totalAmount) && amount(v.paidAmount)
    && (v.paymentMethod === undefined || (typeof v.paymentMethod === 'string' && /^[A-Z][A-Z0-9_]{0,31}$/.test(v.paymentMethod)))
    && (v.paymentState === undefined || v.paymentState === 'PAID' || v.paymentState === 'UNPAID')
    && Array.isArray(v.actions) && v.actions.every(a => a === 'DETAIL' || a === 'CANCEL') && new Set(v.actions).size === v.actions.length;
}
const PENDING_WRITE_KEYS = ['confirmationType','confirmationId','confirmable','hotelName','roomName','checkIn','checkOut','outcome','reasonCode','refundAmount','currency','freeCancellationUntil','expiresAt'];
const NEW_BOOKING_KEYS = ['adults','children','rooms','nights','unitPrice','totalAmount','cancellationPolicyVersion','checkInTime','timeZone','freeCancellationHours','existingBooking'];
const within = (v: unknown, min: number, max: number): v is number => integer(v) && v >= min && v <= max;
const filled = (v: unknown, max = 300): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
function validBookingWrite(v: Record<string, unknown>): boolean {
  const b = v.booking;
  if (!exactKeys(v, ['confirmationType','confirmationId','confirmable','hotelName','roomName','checkIn','checkOut','outcome','currency','expiresAt','booking'])
    || !validConfirmationId(v.confirmationId) || v.confirmable !== true || v.outcome !== 'READY' || v.currency !== 'VND'
    || !filled(v.hotelName) || !filled(v.roomName) || !civilDate(v.checkIn) || !civilDate(v.checkOut) || !filled(v.expiresAt, 40) || !instantText(v.expiresAt)
    || !object(b) || !exactKeys(b, NEW_BOOKING_KEYS)) return false;
  const nights = (Date.parse(v.checkOut) - Date.parse(v.checkIn)) / 86400000;
  return within(b.adults, 1, 40) && within(b.children, 0, 40) && within(b.rooms, 1, 20) && within(b.nights, 1, 30) && b.nights === nights
    && typeof b.unitPrice === 'number' && b.unitPrice > 0 && typeof b.totalAmount === 'number'
    // The total the guest agrees to is the unit price for every room and night (compared in 1/100 VND).
    && Math.round(b.totalAmount * 100) === Math.round(b.unitPrice * 100) * b.rooms * b.nights
    && filled(b.cancellationPolicyVersion, 64) && filled(b.checkInTime, 20) && filled(b.timeZone, 64) && within(b.freeCancellationHours, 0, 8760)
    && ['NONE','OVERLAP','NOT_CHECKED'].includes(b.existingBooking as string);
}
export function validPendingWrite(v: unknown): v is AgentPendingWrite {
  if (object(v) && v.confirmationType === 'CREATE_BOOKING') return validBookingWrite(v);
  if (!object(v) || !keysWithin(v, PENDING_WRITE_KEYS) || v.confirmationType !== 'CANCEL_BOOKING' || typeof v.confirmable !== 'boolean'
    || typeof v.outcome !== 'string' || !(CANCEL_OUTCOMES as readonly string[]).includes(v.outcome)) return false;
  // Only a CANCELLABLE_* card is confirmable, and a confirmable card always carries its single-use ID.
  if (v.confirmable !== v.outcome.startsWith('CANCELLABLE_') || v.confirmable !== (v.confirmationId !== undefined)) return false;
  if (v.confirmationId !== undefined && !validConfirmationId(v.confirmationId)) return false;
  // A refund amount belongs to the full-refund outcome only, always in VND.
  if ((v.outcome === 'CANCELLABLE_FULL_REFUND_REQUEST') !== (v.refundAmount !== undefined) || (v.refundAmount !== undefined && v.currency !== 'VND')) return false;
  return shortText(v.hotelName) && shortText(v.roomName) && (v.checkIn === undefined || civilDate(v.checkIn)) && (v.checkOut === undefined || civilDate(v.checkOut))
    && (v.reasonCode === undefined || (typeof v.reasonCode === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(v.reasonCode)))
    && amount(v.refundAmount) && (v.currency === undefined || v.currency === 'VND') && instantText(v.freeCancellationUntil) && instantText(v.expiresAt);
}
export function validPaymentLink(v: unknown): v is PaymentLink {
  return object(v) && exactKeys(v, ['path','params']) && v.path === '/booking/payment' && object(v.params) && exactKeys(v.params, ['bookingId']) && uuid(v.params.bookingId);
}
/** Same-site relative href of the existing payment page. */
export const paymentLinkHref = (link: PaymentLink) => `/booking/payment?${new URLSearchParams({ bookingId: link.params.bookingId }).toString()}`;
export function validWriteResult(v: unknown): v is AgentWriteResult {
  if (object(v) && v.confirmationType === 'CREATE_BOOKING')
    return keysWithin(v, ['confirmationType','confirmationId','outcome','refundRequested','replayed','holdExpiresAt','paymentLink']) && validConfirmationId(v.confirmationId)
      && typeof v.outcome === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(v.outcome) && v.refundRequested === false && typeof v.replayed === 'boolean'
      // Only a created booking has a payment page and a hold.
      && (v.outcome === 'CREATED' ? validPaymentLink(v.paymentLink) && instantText(v.holdExpiresAt) : v.paymentLink === undefined && v.holdExpiresAt === undefined);
  return object(v) && keysWithin(v, ['confirmationType','confirmationId','outcome','refundAmount','currency','refundRequested','replayed'])
    && v.confirmationType === 'CANCEL_BOOKING' && validConfirmationId(v.confirmationId)
    && typeof v.outcome === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(v.outcome) && amount(v.refundAmount)
    && (v.currency === undefined || v.currency === 'VND') && typeof v.refundRequested === 'boolean' && typeof v.replayed === 'boolean'
    && (!v.refundRequested || (v.refundAmount !== undefined && v.currency === 'VND'));
}
const uuid = (v: unknown) => typeof v === 'string' && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(v);
const count = (v: unknown, min: number, max: number) => typeof v === 'string' && /^\d{1,2}$/.test(v) && Number(v) >= min && Number(v) <= max;
/** Exactly the params the /booking page reads, with the values the server verified; anything else is rejected. */
export function validBookingLink(v: unknown): v is BookingLink {
  if (!object(v) || !exactKeys(v, ['path','params']) || v.path !== '/booking' || !object(v.params)) return false;
  const p = v.params;
  return exactKeys(p, [...BOOKING_LINK_PARAMS]) && uuid(p.hotelId) && uuid(p.roomId)
    && typeof p.hotelName === 'string' && p.hotelName.trim().length > 0 && p.hotelName.length <= 300
    && typeof p.roomName === 'string' && p.roomName.trim().length > 0 && p.roomName.length <= 300
    && typeof p.roomPrice === 'string' && /^\d{1,12}(\.\d{1,2})?$/.test(p.roomPrice) && Number(p.roomPrice) > 0
    && civilDate(p.checkIn) && civilDate(p.checkOut) && (p.checkIn as string) < (p.checkOut as string)
    && count(p.adults, 1, 40) && count(p.children, 0, 40) && count(p.rooms, 1, 20) && p.quantity === p.rooms;
}
/** Same-site relative href for "Đặt phòng này" (the /booking page re-checks everything with booking-service). */
export const bookingLinkHref = (link: BookingLink) => `/booking?${new URLSearchParams(BOOKING_LINK_PARAMS.map(k => [k, link.params[k]])).toString()}`;
/** Wishes the current search is ordered by; shown in the guest's own words, never as a confirmed feature. */
export const statedPreferences = (v: AgentConversation | null): string[] => {
  const wishes = v?.criteria?.preferences;
  return Array.isArray(wishes) ? wishes.filter((w): w is string => typeof w === 'string' && w.length <= 100).slice(0, 5) : [];
};
const textFields = ['hotelId','roomTypeId','name','cityName','priceScope','availabilityScope','checkIn','checkOut','checkedAt','checkInTime','timeZone','policyScope','retrievedAt'];
const numberFields = ['starRating','referencePrice','referenceTotalPerNight','quantity','availableRooms','capacityAdults','capacityChildren','totalReviews','averageRating','freeCancellationHours','selectionOrdinal'];
export function parseConversation(value: unknown): AgentConversation {
  const invalid = () => { throw new ApiRequestError(0, 'INVALID_RESPONSE', 'Phản hồi trợ lý không hợp lệ. Hãy tải lại trạng thái.'); };
  if (!object(value)) return invalid();
  if (typeof value.conversationId !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(value.conversationId) || !integer(value.revision)
    || typeof value.status !== 'string' || !nullableText(value.outcome) || !nullableText(value.message)
    || !(value.criteria === null || object(value.criteria)) || !(value.selection === null || object(value.selection))
    || !nullableText(value.pendingClarification) || ![value.missingCriteria,value.requiredActions,value.disclosures,value.errors].every(strings)
    || !(value.ingressGeneration === null || integer(value.ingressGeneration)) || !Array.isArray(value.results)
    || !(value.retryable === undefined || typeof value.retryable === 'boolean')
    || !(value.suggestedReads === undefined || (strings(value.suggestedReads) && value.suggestedReads.length <= SUGGESTED_READS.length))
    || !(value.bookings === undefined || (Array.isArray(value.bookings) && value.bookings.length <= 10 && value.bookings.every(validBookingCard)
      && new Set(value.bookings.map(b => (b as AgentBookingCard).reference)).size === value.bookings.length))
    || !(value.pendingWrite == null || validPendingWrite(value.pendingWrite))
    || !(value.writeResult == null || validWriteResult(value.writeResult))) return invalid();
  const pending = value.pendingConfirmation;
  if (pending !== null && (!object(pending) || pending.confirmationType !== 'OCCUPANCY'
    || !integer(pending.adults) || pending.adults < 1 || pending.adults > 40
    || !integer(pending.children) || pending.children > 40 || !integer(pending.rooms) || pending.rooms < 1 || pending.rooms > 20)) return invalid();
  const proposals = value.pendingProposals;
  if (proposals !== undefined && (!Array.isArray(proposals) || proposals.length > 3 || !proposals.every(validProposal)
    || new Set(proposals.map(p => (p as PendingProposal).confirmationType)).size !== proposals.length)) return invalid();
  for (const card of value.results) {
    if (!object(card) || typeof card.type !== 'string' || typeof card.source !== 'string'
      || !(card.reference == null || validReference(card.reference))
      || !textFields.every(k => card[k] == null || typeof card[k] === 'string')
      || !numberFields.every(k => card[k] == null || (typeof card[k] === 'number' && Number.isFinite(card[k]) && card[k] >= 0))
      || !(card.available == null || typeof card.available === 'boolean')
      || !(card.bookingLink === undefined || validBookingLink(card.bookingLink))
      || !(card.previewReference === undefined || (validReference(card.previewReference) && card.type === 'AVAILABILITY' && card.bookingLink !== undefined))) return invalid();
  }
  // Unknown read types from a newer backend are not offered as buttons.
  const suggestedReads = [...new Set(((value.suggestedReads ?? []) as string[]).filter((t): t is ReadType => SUGGESTED_READS.includes(t)))];
  return { ...(value as unknown as AgentConversation), retryable: value.retryable === true, suggestedReads,
    bookings: (value.bookings ?? []) as AgentBookingCard[], pendingWrite: (value.pendingWrite ?? null) as AgentPendingWrite | null,
    writeResult: (value.writeResult ?? null) as AgentWriteResult | null,
    history: validHistory(value.history) ? value.history.map(e => ({ role: e.role, text: e.text })) : undefined,
    itinerary: isItineraryDraft(value.itinerary) ? { request: value.itinerary.request, plan: value.itinerary.plan } : null,
    sources: validSources(value.sources) ? value.sources.map(({ title, type, excerpt, articleId }) => ({ title, type, excerpt, articleId })) : undefined };
}
export type AgentCommand = { kind: 'messages'; message: string } | { kind: 'selections'; reference: string }
  /** CANCEL_BOOKING, CREATE_BOOKING: only the server-issued confirmationId of the current pendingWrite (button click, never text). */
  | { kind: 'confirmations'; pending: Confirmation }
  /** reference: a result or booking card; omitted for the current selection, the general cancellation policy or MY_BOOKINGS. */
  | { kind: 'reads'; readType: ReadType; reference?: string };
const confirmationBody = (pending: Confirmation) => pending.confirmationType === 'CANCEL_BOOKING'
  ? { confirmationType: 'CANCEL_BOOKING', confirmationId: pending.confirmationId }
  : pending.confirmationType === 'CREATE_BOOKING'
  ? { confirmationType: 'CREATE_BOOKING', confirmationId: pending.confirmationId,
    contact: { name: pending.contact.name, email: pending.contact.email, phone: pending.contact.phone }, acceptedCancellationPolicyVersion: pending.acceptedCancellationPolicyVersion }
  : pending.confirmationType === 'OCCUPANCY'
  ? { confirmationType: 'OCCUPANCY', occupancy: { adults: pending.adults, children: pending.children, rooms: pending.rooms } }
  : pending.confirmationType === 'STAY_DATES'
    ? { confirmationType: 'STAY_DATES', stay: { checkIn: pending.checkIn, checkOut: pending.checkOut } }
    : pending.confirmationType === 'FILTERS'
      ? { confirmationType: 'FILTERS', filters: { accommodationTypes: pending.accommodationTypes ?? [], amenityCodes: pending.amenityCodes ?? [] } }
      : { confirmationType: 'DESTINATION', destination: { cityName: pending.cityName } };
async function agentError(response: Response): Promise<AgentRequestError> {
  // Read retryable from a copy: responseError consumes the body. Only a literal true counts.
  let retryable = false;
  try { const envelope: unknown = await response.clone().json(); retryable = object(envelope) && envelope.retryable === true; } catch { /* non-JSON or unreadable: false */ }
  const error = await responseError(response);
  // Use only code/status/retryable from the envelope, never upstream prose.
  return new AgentRequestError(error.status,error.code,'Không thể xử lý yêu cầu trợ lý.',retryable,error.requestId);
}
const root = `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080'}/api/agent/conversations`;
/** Same Bearer transport as existing APIs. Deadline includes body; no POST retry. */
export async function agentRequest(token: string, id?: string, revision?: number, command?: AgentCommand): Promise<AgentConversation> {
  if (id && !/^[A-Za-z0-9_-]{22}$/.test(id)) throw new ApiRequestError(400,'INVALID_REQUEST','Phiên không hợp lệ.');
  if (command?.kind === 'selections' && !validReference(command.reference)) throw new ApiRequestError(400,'INVALID_REQUEST','Hãy chọn lại từ kết quả mới.');
  if (command?.kind === 'reads' && (!(READ_TYPES as readonly string[]).includes(command.readType)
    || (command.reference !== undefined && (!validReference(command.reference) || UNTARGETED_READS.includes(command.readType)))
    || (command.reference === undefined && TARGETED_READS.includes(command.readType))))
    throw new ApiRequestError(400,'INVALID_REQUEST','Hãy chọn lại từ kết quả mới.');
  if (command?.kind === 'confirmations' && (command.pending.confirmationType === 'CANCEL_BOOKING' || command.pending.confirmationType === 'CREATE_BOOKING') && !validConfirmationId(command.pending.confirmationId))
    throw new ApiRequestError(400,'INVALID_REQUEST','Yêu cầu xác nhận không hợp lệ.');
  const body = command ? { expectedRevision: revision, ...(command.kind === 'messages' ? { message: command.message }
    : command.kind === 'selections' ? { reference: command.reference }
      : command.kind === 'reads' ? { readType: command.readType, ...(command.reference ? { reference: command.reference } : {}) }
        : confirmationBody(command.pending)) } : {};
  const response = await bookingFetch(`${root}${id ? `/${id}` : ''}${command ? `/${command.kind}` : ''}`, {
    method: id && !command ? 'GET' : 'POST', cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(id && !command ? {} : { body: JSON.stringify(body) }),
  // Gateway allows 45s for authentication, handoff and the bounded 30s turn.
  }, 50000);
  if (!response.ok) throw await agentError(response);
  let value: unknown;
  try { value = await response.json(); } catch (error) {
    if (error instanceof Error && ['AbortError','TimeoutError'].includes(error.name)) throw transportError(error);
    throw new ApiRequestError(0,'INVALID_RESPONSE','Phản hồi trợ lý không hợp lệ. Hãy tải lại trạng thái.');
  }
  const result = parseConversation(value);
  if (id && result.conversationId !== id) throw new ApiRequestError(0,'INVALID_RESPONSE','Phiên trả về không khớp.');
  return result;
}
/**
 * Phase 9 {@code DELETE /{id}}: the owner closes the conversation and frees its slot. 204 (closed) and 404 (already gone:
 * expired, closed before, or not this account's) both mean no slot is held; resolves for both. 409 SESSION_BUSY, 401/403,
 * 5xx, network errors and timeouts throw: the conversation may still be open, so the caller keeps it. Never retried here.
 */
export async function deleteAgentConversation(token: string, id: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{22}$/.test(id)) throw new ApiRequestError(400,'INVALID_REQUEST','Phiên không hợp lệ.');
  const response = await bookingFetch(`${root}/${id}`, { method: 'DELETE', cache: 'no-store', headers: { Authorization: `Bearer ${token}` } }, 15000);
  if (response.status === 204 || response.status === 404) return;
  if (response.ok) throw new ApiRequestError(0,'INVALID_RESPONSE','Phản hồi trợ lý không hợp lệ. Hãy tải lại trạng thái.');
  throw await agentError(response);
}
