import { AgentRequestError, BOOKING_READS, agentRequest, type AgentCommand, type AgentConversation, type ReadType } from './api/agent.ts';
import { ApiRequestError } from './api/request-error.ts';

export interface ChatEntry { role: 'user' | 'assistant'; text: string; view?: AgentConversation }
/** retry: the last message, offered again through the explicit "Thử lại" button only (never sent automatically). */
export interface ChatState { conversation: AgentConversation | null; history: ChatEntry[]; busy: boolean; error: string; needsReload: boolean; denied: boolean; expired: boolean; retry: string | null }
type Transport = typeof agentRequest;
/** User-visible history line for a confirmation action (Vietnamese UI copy). */
const confirmationLabel = (type: string) => type==='CANCEL_BOOKING' ? 'Xác nhận hủy' : type==='STAY_DATES' ? 'Xác nhận ngày lưu trú' : type==='DESTINATION' ? 'Xác nhận điểm đến' : type==='FILTERS' ? 'Xác nhận bộ lọc' : 'Xác nhận số khách và số phòng';
/** Button and history copy for a typed READ (Vietnamese UI copy). */
export const READ_LABELS: Record<ReadType,string> = { CANCELLATION_POLICY:'Xem chính sách hủy chung', HOTEL_DETAIL:'Chi tiết', ROOMS:'Xem phòng', ROOM_DETAIL:'Chi tiết phòng', REVIEWS:'Xem đánh giá', AVAILABILITY:'Kiểm tra còn phòng',
  MY_BOOKINGS:'Đơn của tôi', BOOKING_DETAIL:'Chi tiết đơn', CANCEL_PREVIEW:'Hủy đơn này' };
/** (a) the assistant is busy or temporarily failing; the user may press "Thử lại". */
export const AGENT_BUSY_MESSAGE = 'Trợ lý đang bận hoặc tạm thời gặp sự cố. Hãy đợi một chút rồi bấm "Thử lại"; tin nhắn chưa được gửi lại.';
/** The assistant is switched off: not a transient fault, so no retry is offered. */
export const AGENT_DISABLED_MESSAGE = 'Trợ lý hiện đang tắt. Bạn vẫn có thể tự tìm kiếm khách sạn trên trang.';
/** A cancel confirmation whose outcome is unknown: never resent automatically; the state is reloaded instead. */
export const CANCEL_UNCERTAIN_MESSAGE = 'Chưa xác định được kết quả hủy. Đừng bấm lại: trạng thái đang được tải lại; hãy kiểm tra trang Lịch sử đặt phòng trước khi thử lại.';
export const SIGNED_OUT_MESSAGE = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
export const WRITE_DISABLED_MESSAGE = 'Trợ lý hiện chưa hỗ trợ hủy đơn. Bạn có thể hủy ở trang Lịch sử đặt phòng.';
export const agentErrorMessage = (error: ApiRequestError) => {
  if (error.code === 'WRITE_DISABLED') return WRITE_DISABLED_MESSAGE;
  if (error.code === 'SELECTION_NOT_ADMITTED') return 'Lựa chọn đã hết hạn hoặc không còn hợp lệ. Hãy tìm lại và chọn khách sạn, yêu cầu danh sách phòng mới rồi chọn lại. Hiệu lực 30 giây tính từ lần tra cứu gốc.';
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
  if (view.errors.includes('SELECTION_REQUIRED')) return { kind: 'SELECTION', text: 'Hãy tìm lại khách sạn và chọn từ kết quả mới; sau đó yêu cầu danh sách phòng mới để chọn lại.' };
  if (view.status === 'READ_UNAVAILABLE') return { kind: 'DATA', text: 'Chưa lấy được dữ liệu để trả lời; đây không phải kết quả trống. Hãy thử lại.' };
  if (view.outcome === 'PARTIAL') return { kind: 'DATA', text: 'Một phần dữ liệu chưa thể xác minh. Hãy yêu cầu kiểm tra lại; đây không phải kết quả trống.' };
  if (view.retryable) return { kind: 'BUSY', text: 'Trợ lý đang bận hoặc tạm lỗi nên chưa trả lời được; đây không phải kết quả trống. Hãy thử lại sau ít giây.' };
  return { kind: 'UNVERIFIED', text: 'Một phần dữ liệu chưa thể xác minh. Hãy yêu cầu kiểm tra lại; đây không phải kết quả trống.' };
};
/** Memory only, scoped to the authenticated widget mount. Snapshot is state, never recovered chat history. */
export class AgentSession {
  private state: ChatState = { conversation:null, history:[], busy:false, error:'', needsReload:false, denied:false, expired:false, retry:null };
  private listeners = new Set<() => void>();
  private sequence = 0;
  private generation = 0;
  private disposed = false;
  private token: string;
  private transport: Transport;
  constructor(token: string, transport: Transport = agentRequest) { this.token=token; this.transport=transport; }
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
  async start() {
    if (this.state.busy || this.state.denied || this.disposed) return;
    const n=++this.sequence;
    this.generation=0; this.set({conversation:null,history:[],busy:true,error:'',needsReload:false,expired:false,retry:null});
    try { const v=await this.transport(this.token); if(this.current(n)) this.accept(v,false); }
    catch(error) { if(this.current(n)) await this.failure(error,n,false); }
    finally { if(this.current(n)) this.set({busy:false}); }
  }
  async send(command: AgentCommand) {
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
    } else if (command.kind==='reads' && command.readType==='MY_BOOKINGS') {
      if (command.reference) return false;
    } else if (command.kind==='reads' && (command.reference ? command.readType==='CANCELLATION_POLICY' || !view.results.some(c=>c.reference===command.reference)
      : command.readType!=='CANCELLATION_POLICY' && view.selection===null)) return false;
    // A cancellation is confirmed only with the confirmationId of the current, confirmable server card.
    if (command.kind==='confirmations' && command.pending.confirmationType==='CANCEL_BOOKING') {
      const pending=command.pending;
      if (!(view.pendingWrite?.confirmable && view.pendingWrite.confirmationId===pending.confirmationId && view.requiredActions.includes('CONFIRM_CANCEL_BOOKING'))) return false;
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
    this.set({error:agentErrorMessage(error),needsReload:!terminal && !refused && !!this.state.conversation,
      denied:terminal && (error.status===401 || error.status===403),expired:error.status===404,
      retry:!terminal && message && error instanceof AgentRequestError && error.retryable ? message : null,
      ...(terminal ? {conversation:null,history:[]} : {})});
    if(recover && !terminal && !refused) {
      try { await this.load(n); } catch(next) { if(this.current(n)) await this.failure(next,n,false); }
    }
  }
}
