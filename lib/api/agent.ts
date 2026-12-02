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
export interface AgentConversation {
  conversationId: string; revision: number; status: string; outcome: string | null; message: string | null;
  criteria: Record<string, unknown> | null; missingCriteria: string[]; pendingClarification: string | null;
  pendingConfirmation: PendingOccupancy | null; selection: Record<string, unknown> | null;
  results: AgentCard[]; requiredActions: string[]; disclosures: string[]; errors: string[]; ingressGeneration: number | null;
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');
const nullableText = (v: unknown) => v === null || typeof v === 'string';
const integer = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
export const validReference = (v: unknown): v is string => typeof v === 'string' && /^ref_[A-Za-z0-9_-]{32}$/.test(v);
const textFields = ['hotelId','roomTypeId','name','cityName','priceScope','availabilityScope','checkIn','checkOut','checkedAt','checkInTime','timeZone','policyScope','retrievedAt'];
const numberFields = ['starRating','referencePrice','referenceTotalPerNight','quantity','availableRooms','capacityAdults','capacityChildren','totalReviews','averageRating','freeCancellationHours','selectionOrdinal'];
export function parseConversation(value: unknown): AgentConversation {
  const invalid = () => { throw new ApiRequestError(0, 'INVALID_RESPONSE', 'Phản hồi trợ lý không hợp lệ. Hãy tải lại trạng thái.'); };
  if (!object(value)) return invalid();
  if (typeof value.conversationId !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(value.conversationId) || !integer(value.revision)
    || typeof value.status !== 'string' || !nullableText(value.outcome) || !nullableText(value.message)
    || !(value.criteria === null || object(value.criteria)) || !(value.selection === null || object(value.selection))
    || !nullableText(value.pendingClarification) || ![value.missingCriteria,value.requiredActions,value.disclosures,value.errors].every(strings)
    || !(value.ingressGeneration === null || integer(value.ingressGeneration)) || !Array.isArray(value.results)) return invalid();
  const pending = value.pendingConfirmation;
  if (pending !== null && (!object(pending) || pending.confirmationType !== 'OCCUPANCY'
    || !integer(pending.adults) || pending.adults < 1 || pending.adults > 40
    || !integer(pending.children) || pending.children > 40 || !integer(pending.rooms) || pending.rooms < 1 || pending.rooms > 20)) return invalid();
  for (const card of value.results) {
    if (!object(card) || typeof card.type !== 'string' || typeof card.source !== 'string'
      || !(card.reference == null || validReference(card.reference))
      || !textFields.every(k => card[k] == null || typeof card[k] === 'string')
      || !numberFields.every(k => card[k] == null || (typeof card[k] === 'number' && Number.isFinite(card[k]) && card[k] >= 0))
      || !(card.available == null || typeof card.available === 'boolean')) return invalid();
  }
  return value as unknown as AgentConversation;
}
export type AgentCommand = { kind: 'messages'; message: string } | { kind: 'selections'; reference: string }
  | { kind: 'confirmations'; pending: PendingOccupancy };
const root = `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080'}/api/agent/conversations`;
/** Same Bearer transport as existing APIs. Deadline includes body; no POST retry. */
export async function agentRequest(token: string, id?: string, revision?: number, command?: AgentCommand): Promise<AgentConversation> {
  if (id && !/^[A-Za-z0-9_-]{22}$/.test(id)) throw new ApiRequestError(400,'INVALID_REQUEST','Phiên không hợp lệ.');
  if (command?.kind === 'selections' && !validReference(command.reference)) throw new ApiRequestError(400,'INVALID_REQUEST','Hãy chọn lại từ kết quả mới.');
  const body = command ? { expectedRevision: revision, ...(command.kind === 'messages' ? { message: command.message }
    : command.kind === 'selections' ? { reference: command.reference }
      : { confirmationType: 'OCCUPANCY', occupancy: { adults: command.pending.adults, children: command.pending.children, rooms: command.pending.rooms } }) } : {};
  const response = await bookingFetch(`${root}${id ? `/${id}` : ''}${command ? `/${command.kind}` : ''}`, {
    method: id && !command ? 'GET' : 'POST', cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(id && !command ? {} : { body: JSON.stringify(body) }),
  // Gateway allows 45s for authentication, handoff and the bounded 30s turn.
  }, 50000);
  if (!response.ok) {
    const error = await responseError(response);
    // Use only code/status from the envelope, never upstream prose.
    throw new ApiRequestError(error.status,error.code,'Không thể xử lý yêu cầu trợ lý.');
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
