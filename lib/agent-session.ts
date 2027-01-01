import { AgentRequestError, BOOKING_READS, UNTARGETED_READS, agentRequest, deleteAgentConversation, type AgentCommand, type AgentConversation, type AgentHistoryEntry, type ReadType } from './api/agent.ts';
import { ApiRequestError } from './api/request-error.ts';

/** notice: a small separator line of the widget itself (e.g. after a restored history), not a message. */
export interface ChatEntry { role: 'user' | 'assistant'; text: string; view?: AgentConversation; notice?: boolean }
/** retry: the last message, offered again through the explicit "Thử lại" button only (never sent automatically). */
/** restorePending: the saved conversation could not be loaded (network/5xx); only an explicit "Tải lại" tries again. */
export interface ChatState { conversation: AgentConversation | null; history: ChatEntry[]; busy: boolean; error: string; needsReload: boolean; denied: boolean; expired: boolean; retry: string | null; restorePending: boolean }
type Transport = typeof agentRequest;
type Remove = typeof deleteAgentConversation;
const CONVERSATION_ID = /^[A-Za-z0-9_-]{22}$/;
/** The single sessionStorage key of the widget. Its value holds the conversation ID and an account hash: nothing else. */
export const CONVERSATION_STORAGE_KEY = 'checkinn.agent.conversation';
type IdStorage = Pick<Storage,'getItem'|'setItem'|'removeItem'>;
/** One-way account key: SHA-256 of the authenticated subject, truncated (never the e-mail, token or raw subject). */
export async function accountKey(subject: string) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`checkinn-agent:${subject}`));
  return Array.from(new Uint8Array(digest).slice(0,16), b => b.toString(16).padStart(2,'0')).join('');
}
/**
 * Phase 9: the open conversation of this tab survives a reload (F5). sessionStorage is per tab, so two tabs keep two
 * conversations. Only {account, conversationId} is stored: no token, chat text, criteria or booking data. Another
 * account's or a malformed entry is removed, never used. Storage failures (private mode, quota) are ignored.
 */
export class ConversationMemory {
  private readonly storage: IdStorage | null;
  private readonly account: string;
  constructor(storage: IdStorage | null, account: string) { this.storage=storage; this.account=account; }
  load(): string | null {
    let value: unknown = null;
    try { const raw = this.storage?.getItem(CONVERSATION_STORAGE_KEY); if (!raw) return null; value = JSON.parse(raw); } catch { /* unreadable */ }
    const entry = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
    if (entry && Object.keys(entry).length === 2 && entry.account === this.account && typeof entry.conversationId === 'string' && CONVERSATION_ID.test(entry.conversationId))
      return entry.conversationId;
    this.clear();
    return null;
  }
  save(conversationId: string) {
    if (!CONVERSATION_ID.test(conversationId)) return;
    try { this.storage?.setItem(CONVERSATION_STORAGE_KEY, JSON.stringify({ account: this.account, conversationId })); } catch { /* not kept: next reload starts fresh */ }
  }
  clear() { forgetConversation(this.storage); }
}
/** Sign-out (and a refresh failure that signs out): the stored ID goes with the session. */
export function forgetConversation(storage: IdStorage | null) { try { storage?.removeItem(CONVERSATION_STORAGE_KEY); } catch { /* nothing kept */ } }
export interface AgentSessionOptions { remove?: Remove; memory?: Promise<ConversationMemory | null> | ConversationMemory | null }
/** User-visible history line for a confirmation action (Vietnamese UI copy). */
const confirmationLabel = (type: string) => type==='CANCEL_BOOKING' ? 'Xác nhận hủy' : type==='CREATE_BOOKING' ? 'Xác nhận đặt phòng' : type==='STAY_DATES' ? 'Xác nhận ngày lưu trú' : type==='DESTINATION' ? 'Xác nhận điểm đến' : type==='FILTERS' ? 'Xác nhận bộ lọc' : 'Xác nhận số khách và số phòng';
/** Button and history copy for a typed READ (Vietnamese UI copy). */
export const READ_LABELS: Record<ReadType,string> = { CANCELLATION_POLICY:'Xem chính sách hủy chung', HOTEL_DETAIL:'Chi tiết', ROOMS:'Xem phòng', ROOM_DETAIL:'Chi tiết phòng', REVIEWS:'Xem đánh giá', AVAILABILITY:'Kiểm tra còn phòng',
  MY_BOOKINGS:'Đơn của tôi', BOOKING_DETAIL:'Chi tiết đơn', CANCEL_PREVIEW:'Hủy đơn này', BOOKING_PREVIEW:'Đặt trong chat' };
/** (a) the assistant is busy or temporarily failing; the user may press "Thử lại". */
export const AGENT_BUSY_MESSAGE = 'Trợ lý đang bận hoặc tạm thời gặp sự cố. Hãy đợi một chút rồi bấm "Thử lại"; tin nhắn chưa được gửi lại.';
/** The assistant is switched off: not a transient fault, so no retry is offered. */
export const AGENT_DISABLED_MESSAGE = 'Trợ lý hiện đang tắt. Bạn vẫn có thể tự tìm kiếm khách sạn trên trang.';
/** A cancel confirmation whose outcome is unknown: never resent automatically; the state is reloaded instead. */
export const CANCEL_UNCERTAIN_MESSAGE = 'Chưa xác định được kết quả hủy. Đừng bấm lại: trạng thái đang được tải lại; hãy kiểm tra trang Lịch sử đặt phòng trước khi thử lại.';
/** The answer to a booking confirmation was lost: nothing is sent again; the state is reloaded instead. */
export const CREATE_UNCERTAIN_MESSAGE = 'Mình chưa biết đơn đã được tạo hay chưa. Bạn xem Đơn của tôi trước khi đặt lại; không có yêu cầu nào được tự gửi lại.';
export const CREATE_REFUSED_MESSAGE = 'Chưa gửi yêu cầu đặt phòng: thông tin liên hệ chưa đúng dạng. Bạn kiểm tra lại họ tên, điện thoại và email.';
export const CREATE_DISABLED_MESSAGE = 'Trợ lý hiện chưa đặt phòng trong chat được. Bạn dùng nút "Đặt phòng này" để đặt trên trang.';
export const PREVIEW_EXPIRED_MESSAGE = 'Thẻ phòng này đã quá 10 phút hoặc không còn đúng với yêu cầu hiện tại. Bạn kiểm tra phòng trống lại rồi đặt.';
/** Booking commands: what the general error copy would say wrongly (it speaks of cancelling, or of an unknown result). */
const createErrorMessage = (command: AgentCommand, error: unknown): string | null => {
  const confirms=command.kind==='confirmations' && command.pending.confirmationType==='CREATE_BOOKING';
  if (!(error instanceof ApiRequestError) || !(confirms || (command.kind==='reads' && command.readType==='BOOKING_PREVIEW'))) return null;
  if (error.code==='WRITE_DISABLED') return CREATE_DISABLED_MESSAGE;
  if (!confirms) return error.code==='SELECTION_NOT_ADMITTED' ? PREVIEW_EXPIRED_MESSAGE : null;
  return error.status===400 ? CREATE_REFUSED_MESSAGE : error.status===0 || error.status>=500 ? CREATE_UNCERTAIN_MESSAGE : null;
};
export const SIGNED_OUT_MESSAGE = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
export const WRITE_DISABLED_MESSAGE = 'Trợ lý hiện chưa hỗ trợ hủy đơn. Bạn có thể hủy ở trang Lịch sử đặt phòng.';
export const CONVERSATION_LIMIT_MESSAGE = 'Bạn đang có quá nhiều cuộc trò chuyện mở. Hãy dùng "Cuộc trò chuyện mới" ở cuộc trò chuyện đang mở, hoặc chờ khoảng 30 phút để các cuộc cũ tự đóng.';
export const CLOSE_BUSY_MESSAGE = 'Trợ lý đang xử lý yêu cầu trước, hãy thử lại sau giây lát.';
export const CLOSE_FAILED_MESSAGE = 'Chưa đóng được cuộc trò chuyện; cuộc trò chuyện hiện tại vẫn được giữ. Hãy thử lại sau.';
/** Shown after a reload restores the open conversation when the server returns no history (older backend, or none yet). */
export const RESTORED_MESSAGE = 'Đã mở lại cuộc trò chuyện đang dở. Tin nhắn trước không hiển thị lại, nhưng trợ lý vẫn giữ tiêu chí tìm kiếm và lựa chọn hiện tại.';
/** Phase 9B: small separator under the restored history. Result cards are not repeated; live cards follow from the state. */
export const RESTORED_SEPARATOR = 'Đã mở lại cuộc trò chuyện đang dở. Thẻ kết quả cũ không hiển thị lại.';
/** Labels of the READ intents the server stores for a user turn instead of the user's own words (Vietnamese UI copy). */
const READ_INTENT_LABELS: Record<string,string> = { SEARCH:'Tìm khách sạn', BROWSE:'Xem danh sách khách sạn', DETAIL:'Xem chi tiết khách sạn',
  ROOM_DETAIL:'Xem chi tiết phòng', ROOMS:'Xem phòng', AVAILABILITY:'Kiểm tra còn phòng', REVIEWS:'Xem đánh giá', LOCATIONS:'Tìm địa điểm',
  CANCELLATION:'Xem chính sách hủy', CATALOG:'Tra cứu loại hình và tiện ích' };
/**
 * Phase 9B: a server history line as a plain-text chat entry. The server never stores the user's prose: a search turn is
 * "Yêu cầu READ: <INTENT>" (shown as "Yêu cầu: <label>") and a personal command is already a Vietnamese label.
 */
export function historyEntry(entry: AgentHistoryEntry): ChatEntry {
  const intent = entry.role === 'USER' ? /^Yêu cầu READ: ([A-Z_]+)$/.exec(entry.text) : null;
  return { role: entry.role === 'USER' ? 'user' : 'assistant', text: intent ? `Yêu cầu: ${READ_INTENT_LABELS[intent[1]] ?? 'tra cứu'}` : entry.text };
}
export const RESTORE_FAILED_MESSAGE = 'Chưa tải lại được cuộc trò chuyện đang mở. Hãy bấm "Tải lại cuộc trò chuyện"; không có thao tác nào được gửi lại.';
export const agentErrorMessage = (error: ApiRequestError) => {
  if (error.code === 'WRITE_DISABLED') return WRITE_DISABLED_MESSAGE;
  if (error.code === 'SELECTION_NOT_ADMITTED') return 'Lựa chọn đã hết hạn hoặc không còn hợp lệ. Hãy tìm lại và chọn khách sạn, yêu cầu danh sách phòng mới rồi chọn lại. Hiệu lực 30 giây tính từ lần tra cứu gốc.';
  // Before the generic 429 branch: the owner's open-conversation limit, with what to do about it.
  if (error.code === 'CONVERSATION_LIMIT') return CONVERSATION_LIMIT_MESSAGE;
  if (error.code === 'CONFIRMATION_NOT_ADMITTED') return 'Thông tin cần xác nhận đã thay đổi. Hãy xem trạng thái mới.';
  if (error.status === 401) return SIGNED_OUT_MESSAGE;
  if (error.status === 403) return 'Tài khoản không có quyền dùng trợ lý.';
  if (error.status === 404) return 'Cuộc trò chuyện đã hết hạn hoặc không còn tồn tại. Hãy bắt đầu phiên mới.';
  if (error.status === 429) return 'Có quá nhiều yêu cầu. Hãy chờ rồi thử lại có chủ đích.';
  if (error.code === 'AGENT_DISABLED') return AGENT_DISABLED_MESSAGE;
  if (error instanceof AgentRequestError && error.retryable) return AGENT_BUSY_MESSAGE;
  if (error.status === 503) return 'Trợ lý đang tắt hoặc dịch vụ chưa sẵn sàng. Vui lòng thử lại sau.';
  return 'Chưa xác định được kết quả. Đã yêu cầu đồng bộ trạng thái; không tự gửi lại thao tác. Hãy kiểm tra trước khi gửi tiếp.';
};
export type AgentNoticeKind = 'SELECTION' | 'BUSY' | 'DATA' | 'UNVERIFIED';
/**
 * Notice for a returned turn without (complete) verified data. (b) DATA: the READ failed or is partial; (a) BUSY: the
 * turn/model was busy or timed out. Neither is an empty result. Clarifications (c) keep the backend question: no notice.
 */
export const agentViewNotice = (view: AgentConversation): { kind: AgentNoticeKind; text: string } | null => {
  if (!(view.errors.length > 0 || view.outcome === 'UNAVAILABLE' || view.outcome === 'PARTIAL')) return null;
  // The message already answers from content with its sources: asking to select again or to retry would contradict it.
  if (view.sources?.length && view.outcome !== 'PARTIAL' && view.status !== 'READ_UNAVAILABLE') return null;
  if (view.errors.includes('SELECTION_REQUIRED')) return { kind: 'SELECTION', text: 'Hãy tìm lại khách sạn và chọn từ kết quả mới; sau đó yêu cầu danh sách phòng mới để chọn lại.' };
  if (view.status === 'READ_UNAVAILABLE') return { kind: 'DATA', text: 'Chưa lấy được dữ liệu để trả lời; đây không phải kết quả trống. Hãy thử lại.' };
  if (view.outcome === 'PARTIAL') return { kind: 'DATA', text: 'Một phần dữ liệu chưa thể xác minh. Hãy yêu cầu kiểm tra lại; đây không phải kết quả trống.' };
  if (view.retryable) return { kind: 'BUSY', text: 'Trợ lý đang bận hoặc tạm lỗi nên chưa trả lời được; đây không phải kết quả trống. Hãy thử lại sau ít giây.' };
  return { kind: 'UNVERIFIED', text: 'Một phần dữ liệu chưa thể xác minh. Hãy yêu cầu kiểm tra lại; đây không phải kết quả trống.' };
};
/**
 * Scoped to the authenticated widget mount. Chat history is memory only; after a reload it is rebuilt from the server's
 * GET history (text only) and never written to any browser storage. Only the conversation ID is kept across reloads
 * (see {@link ConversationMemory}). Phase 9B: opening the widget calls nothing; the first message (or untargeted READ)
 * creates the conversation and is then sent once.
 */
export class AgentSession {
  private state: ChatState = { conversation:null, history:[], busy:false, error:'', needsReload:false, denied:false, expired:false, retry:null, restorePending:false };
  private listeners = new Set<() => void>();
  private sequence = 0;
  private generation = 0;
  private disposed = false;
  private token: string;
  private transport: Transport;
  private remove: Remove;
  private memoryReady: Promise<ConversationMemory | null>;
  private memory: ConversationMemory | null = null;
  private restoring: Promise<void> | null = null;
  private creating: Promise<void> | null = null;
  constructor(token: string, transport: Transport = agentRequest, options: AgentSessionOptions = {}) {
    this.token=token; this.transport=transport; this.remove=options.remove ?? deleteAgentConversation;
    this.memoryReady=Promise.resolve(options.memory ?? null);
  }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  snapshot = () => this.state;
  private set(patch: Partial<ChatState>) { this.state={...this.state,...patch}; this.listeners.forEach(fn=>fn()); }
  dispose() { this.disposed=true; this.sequence++; this.listeners.clear(); }
  activate() { this.disposed=false; }
  private current(n: number) { return !this.disposed && this.sequence===n; }
  private accept(view: AgentConversation, history: boolean) {
    const old=this.state.conversation;
    if (old && (old.conversationId!==view.conversationId || view.revision<old.revision)) return false;
    if (view.ingressGeneration !== null && view.ingressGeneration<this.generation) return false;
    this.generation=Math.max(this.generation,view.ingressGeneration ?? 0);
    this.set({conversation:view,needsReload:false,expired:false,
      ...(history ? {history:[...this.state.history,{role:'assistant',text:view.message || (view.status==='OCCUPANCY_CONFIRMED' ? 'Đã xác nhận số khách và số phòng. Bạn có thể gửi tiếp yêu cầu tìm kiếm hoặc kiểm tra phòng trống.' : view.status==='FILTERS_CONFIRMED' ? 'Đã xác nhận bộ lọc. Bạn có thể gửi tiếp yêu cầu tìm kiếm.' : view.status==='SELECTED' ? 'Đã chọn. Bạn muốn xem phòng, đánh giá hay kiểm tra phòng trống?' : 'Hãy bổ sung yêu cầu để tiếp tục.'),view}]} : {})});
    return true;
  }
  /**
   * Phase 9: once per mount, reopens the conversation saved for this account (GET only; nothing is ever resent). 404
   * (expired or closed) forgets it silently: the next start creates a new one. Other failures keep the ID and offer an
   * explicit reload. Shared by concurrent callers, so a start never races the restore into a second conversation.
   */
  restore(): Promise<void> {
    this.restoring ??= this.restoreSaved();
    return this.restoring;
  }
  /** The explicit "Tải lại cuộc trò chuyện" after a failed restore. */
  async retryRestore() {
    if (!this.state.restorePending || this.state.busy || this.disposed) return;
    this.restoring=null; this.set({restorePending:false});
    await this.restore();
  }
  private async restoreSaved() {
    this.memory=await this.memoryReady;
    const id=this.memory?.load();
    if (!id || this.disposed || this.state.conversation || this.state.busy || this.state.denied) return;
    const n=++this.sequence; this.set({busy:true,error:''});
    try {
      const v=await this.transport(this.token,id);
      if(this.current(n) && this.accept(v,false)) this.set({history:v.history?.length
        ? [...v.history.map(historyEntry),{role:'assistant',text:RESTORED_SEPARATOR,notice:true}] : [{role:'assistant',text:RESTORED_MESSAGE}]});
    } catch(value) {
      if(!this.current(n)) return;
      const error=value instanceof ApiRequestError ? value : new ApiRequestError(0,'NETWORK','');
      if (error.status===404) this.memory?.clear(); // gone: silently back to no conversation
      else if (error.status===401 || error.status===403) await this.failure(error,n,false);
      else this.set({restorePending:true,error:RESTORE_FAILED_MESSAGE});
    } finally { if(this.current(n)) this.set({busy:false}); }
  }
  async start() {
    await this.restore();
    if (this.state.busy || this.state.denied || this.state.restorePending || this.state.conversation || this.disposed) return;
    const n=++this.sequence;
    this.generation=0; this.set({conversation:null,history:[],busy:true,error:'',needsReload:false,expired:false,retry:null});
    try { const v=await this.transport(this.token); if(this.current(n) && this.accept(v,false)) this.memory?.save(v.conversationId); }
    catch(error) { if(this.current(n)) await this.failure(error,n,false); }
    finally { if(this.current(n)) this.set({busy:false}); }
  }
  async send(command: AgentCommand) {
    // No open conversation (none yet, closed, or expired): a message or an untargeted READ (Đơn của tôi, general policy)
    // creates one first and is then sent once. A failed create leaves nothing sent; the caller keeps the draft.
    // A second send while that create runs (double click) is refused: it would ride on the new conversation as a duplicate.
    if (!this.state.conversation && (command.kind==='messages' ? !!command.message.trim()
      : command.kind==='reads' && !command.reference && UNTARGETED_READS.includes(command.readType))) {
      if (this.creating || this.state.busy) return false;
      this.creating=this.start();
      try { await this.creating; } finally { this.creating=null; }
    }
    const view=this.state.conversation;
    if (!view || this.state.denied || this.state.expired || this.state.needsReload || this.disposed) return false;
    if (this.state.busy && command.kind!=='messages') return false;
    // Reference and confirmation must belong to the CURRENT backend projection.
    if (command.kind==='selections' && !view.results.some(c=>c.reference===command.reference)) return false;
    // A READ names a current card, the current selection, or nothing (general cancellation policy only).
    // Booking reads name a booking card of the current view offering that action; MY_BOOKINGS needs nothing.
    if (command.kind==='reads' && BOOKING_READS.includes(command.readType)) {
      const action=command.readType==='CANCEL_PREVIEW' ? 'CANCEL' : 'DETAIL';
      if (!(view.bookings ?? []).some(b=>b.reference===command.reference && b.actions.includes(action))) return false;
    } else if (command.kind==='reads' && command.readType==='BOOKING_PREVIEW') {
      if (!view.results.some(c=>!!command.reference && c.previewReference===command.reference)) return false;
    } else if (command.kind==='reads' && command.readType==='MY_BOOKINGS') {
      if (command.reference) return false;
    } else if (command.kind==='reads' && (command.reference ? command.readType==='CANCELLATION_POLICY' || !view.results.some(c=>c.reference===command.reference)
      : command.readType!=='CANCELLATION_POLICY' && view.selection===null)) return false;
    // A write is confirmed only with the confirmationId of the current, confirmable server card of the same type.
    if (command.kind==='confirmations' && (command.pending.confirmationType==='CANCEL_BOOKING' || command.pending.confirmationType==='CREATE_BOOKING')) {
      const pending=command.pending, card=view.pendingWrite;
      if (!(card?.confirmable && card.confirmationType===pending.confirmationType && card.confirmationId===pending.confirmationId
        && view.requiredActions.includes(`CONFIRM_${pending.confirmationType}`))) return false;
      if (pending.confirmationType==='CREATE_BOOKING' && !(card.confirmationType==='CREATE_BOOKING'
        && card.booking.cancellationPolicyVersion===pending.acceptedCancellationPolicyVersion)) return false;
    } else if (command.kind==='confirmations' && ![view.pendingConfirmation,...(view.pendingProposals ?? [])].some(p=>p!==null && JSON.stringify(command.pending)===JSON.stringify(p))) return false;
    if (command.kind==='messages' && (!command.message.trim() || new TextEncoder().encode(command.message).length>4096)) return false;
    const n=++this.sequence;
    this.set({busy:true,error:'',retry:null,history:[...this.state.history,{role:'user',text:command.kind==='messages' ? command.message : command.kind==='selections' ? 'Chọn kết quả này' : command.kind==='reads' ? READ_LABELS[command.readType] : confirmationLabel(command.pending.confirmationType)}]});
    try {
      const result=await this.transport(this.token,view.conversationId,view.revision,command);
      if(this.current(n)) {
        if(!this.accept(result,true)) this.set({needsReload:true,error:'Phản hồi cũ đã được bỏ qua. Hãy tải lại trạng thái.'});
        else if(command.kind==='messages' && result.retryable) this.set({retry:command.message});
      }
    }
    catch(error) {
      if(this.current(n)) {
        await this.failure(error,n,true,command.kind==='messages' ? command.message : null);
        const unknown=error instanceof ApiRequestError && (error.status===0 || error.status>=500);
        if(command.kind==='confirmations' && command.pending.confirmationType==='CANCEL_BOOKING' && unknown && this.current(n)) this.set({error:CANCEL_UNCERTAIN_MESSAGE});
        const message=createErrorMessage(command,error);
        if(message && this.current(n) && !this.state.denied && !this.state.expired) this.set({error:message});
      }
    }
    finally { if(this.current(n)) this.set({busy:false}); }
    return this.current(n);
  }
  /**
   * User-initiated only: sends the last message again, once, with the CURRENT revision. Cleared before dispatch, so a
   * double click cannot send twice; a new retryable failure offers the button again for another explicit click.
   */
  async retry() {
    const message=this.state.retry;
    if (!message || this.state.busy || this.state.needsReload || this.disposed) return false;
    this.set({retry:null});
    return this.send({kind:'messages',message});
  }
  /**
   * Phase 9 "Cuộc trò chuyện mới": DELETE frees the slot now. 204/404 = closed: the saved ID and history go, the widget is
   * empty and the next message creates a new conversation. 409 SESSION_BUSY or any other failure keeps the conversation
   * and its saved ID (the slot may still be held). Locked while any request runs; never retried automatically.
   */
  async closeConversation() {
    const view=this.state.conversation;
    if (!view || this.state.busy || this.disposed) return false;
    const n=++this.sequence; this.set({busy:true,error:''});
    try {
      await this.remove(this.token,view.conversationId);
      if(!this.current(n)) return false;
      this.memory?.clear(); this.generation=0;
      this.set({conversation:null,history:[],error:'',needsReload:false,expired:false,retry:null});
      return true;
    } catch(value) {
      if(!this.current(n)) return false;
      const error=value instanceof ApiRequestError ? value : new ApiRequestError(0,'NETWORK','');
      if (error.status===401 || error.status===403) await this.failure(error,n,false);
      else this.set({error:error.code==='SESSION_BUSY' ? CLOSE_BUSY_MESSAGE : CLOSE_FAILED_MESSAGE});
      return false;
    } finally { if(this.current(n)) this.set({busy:false}); }
  }
  /** Phase 9B: clears an error shown without a conversation (e.g. a refused create): back to the empty widget, no request. */
  dismiss() {
    if (this.state.conversation || this.state.busy || this.state.denied || this.state.restorePending || this.disposed) return;
    this.set({error:'',expired:false,retry:null});
  }
  async reload() {
    if (!this.state.conversation || this.state.busy || this.state.denied || this.disposed) return;
    const n=++this.sequence; this.set({busy:true,error:''});
    try { await this.load(n); }
    catch(error) { if(this.current(n)) await this.failure(error,n,false); }
    finally { if(this.current(n)) this.set({busy:false}); }
  }
  private async load(n: number) {
    const id=this.state.conversation?.conversationId; if(!id) return;
    const v=await this.transport(this.token,id);
    if(this.current(n) && !this.accept(v,false)) this.set({needsReload:true,error:'Trạng thái tải về đã cũ. Hãy tải lại.'});
  }
  private async failure(value: unknown,n: number,recover: boolean,message: string | null = null) {
    const error=value instanceof ApiRequestError ? value : new ApiRequestError(0,'NETWORK','');
    if(error.code==='REQUEST_SUPERSEDED') return;
    // WRITE_DISABLED (403) refuses one command only; the conversation stays usable.
    const terminal=[401,403,404].includes(error.status) && error.code!=='WRITE_DISABLED';
    const refused=error.code==='WRITE_DISABLED';
    if (error.status===404 && this.state.conversation) this.memory?.clear(); // expired or closed: nothing to reopen
    this.set({error:agentErrorMessage(error),needsReload:!terminal && !refused && !!this.state.conversation,
      denied:terminal && (error.status===401 || error.status===403),expired:error.status===404,
      retry:!terminal && message && error instanceof AgentRequestError && error.retryable ? message : null,
      ...(terminal ? {conversation:null,history:[]} : {})});
    if(recover && !terminal && !refused) {
      try { await this.load(n); } catch(next) { if(this.current(n)) await this.failure(next,n,false); }
    }
  }
}
