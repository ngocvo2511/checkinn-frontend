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
}
export interface PendingOccupancy { confirmationType: 'OCCUPANCY'; adults: number; children: number; rooms: number }
/** Model-proposed value the backend holds unconfirmed; never used for a READ until repeated through /confirmations. */
export type PendingProposal = { confirmationType: 'STAY_DATES'; checkIn: string; checkOut: string }
  | { confirmationType: 'DESTINATION'; cityName: string }
  /** Phase 7: catalog codes the model picked for a type/amenity phrase; at least one list is present. */
  | { confirmationType: 'FILTERS'; accommodationTypes?: string[]; amenityCodes?: string[] };
/** Phase 7 typed READ (POST /reads). Only CANCELLATION_POLICY is read without a target. */
export const READ_TYPES = ['CANCELLATION_POLICY','HOTEL_DETAIL','ROOMS','ROOM_DETAIL','REVIEWS','AVAILABILITY'] as const;
export type ReadType = typeof READ_TYPES[number];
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
    || !(value.suggestedReads === undefined || (strings(value.suggestedReads) && value.suggestedReads.length <= READ_TYPES.length))) return invalid();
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
      || !(card.available == null || typeof card.available === 'boolean')) return invalid();
  }
  // Unknown read types from a newer backend are not offered as buttons.
  const suggestedReads = [...new Set(((value.suggestedReads ?? []) as string[]).filter((t): t is ReadType => (READ_TYPES as readonly string[]).includes(t)))];
  return { ...(value as unknown as AgentConversation), retryable: value.retryable === true, suggestedReads };
}
export type AgentCommand = { kind: 'messages'; message: string } | { kind: 'selections'; reference: string }
  | { kind: 'confirmations'; pending: PendingOccupancy | PendingProposal }
  /** reference: a result card; omitted for the current selection or the general cancellation policy. */
  | { kind: 'reads'; readType: ReadType; reference?: string };
const confirmationBody = (pending: PendingOccupancy | PendingProposal) => pending.confirmationType === 'OCCUPANCY'
  ? { confirmationType: 'OCCUPANCY', occupancy: { adults: pending.adults, children: pending.children, rooms: pending.rooms } }
  : pending.confirmationType === 'STAY_DATES'
    ? { confirmationType: 'STAY_DATES', stay: { checkIn: pending.checkIn, checkOut: pending.checkOut } }
    : pending.confirmationType === 'FILTERS'
      ? { confirmationType: 'FILTERS', filters: { accommodationTypes: pending.accommodationTypes ?? [], amenityCodes: pending.amenityCodes ?? [] } }
      : { confirmationType: 'DESTINATION', destination: { cityName: pending.cityName } };
const root = `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080'}/api/agent/conversations`;
/** Same Bearer transport as existing APIs. Deadline includes body; no POST retry. */
export async function agentRequest(token: string, id?: string, revision?: number, command?: AgentCommand): Promise<AgentConversation> {
  if (id && !/^[A-Za-z0-9_-]{22}$/.test(id)) throw new ApiRequestError(400,'INVALID_REQUEST','Phiên không hợp lệ.');
  if (command?.kind === 'selections' && !validReference(command.reference)) throw new ApiRequestError(400,'INVALID_REQUEST','Hãy chọn lại từ kết quả mới.');
  if (command?.kind === 'reads' && (!(READ_TYPES as readonly string[]).includes(command.readType)
    || (command.reference !== undefined && (!validReference(command.reference) || command.readType === 'CANCELLATION_POLICY'))))
    throw new ApiRequestError(400,'INVALID_REQUEST','Hãy chọn lại từ kết quả mới.');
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
  if (!response.ok) {
    // Read retryable from a copy: responseError consumes the body. Only a literal true counts.
    let retryable = false;
    try { const envelope: unknown = await response.clone().json(); retryable = object(envelope) && envelope.retryable === true; } catch { /* non-JSON or unreadable: false */ }
    const error = await responseError(response);
    // Use only code/status/retryable from the envelope, never upstream prose.
    throw new AgentRequestError(error.status,error.code,'Không thể xử lý yêu cầu trợ lý.',retryable,error.requestId);
  }
  let value: unknown;
  try { value = await response.json(); } catch (error) {
    if (error instanceof Error && ['AbortError','TimeoutError'].includes(error.name)) throw transportError(error);
    throw new ApiRequestError(0,'INVALID_RESPONSE','Phản hồi trợ lý không hợp lệ. Hãy tải lại trạng thái.');
  }
  const result = parseConversation(value);
  if (id && result.conversationId !== id) throw new ApiRequestError(0,'INVALID_RESPONSE','Phiên trả về không khớp.');
  return result;
}
