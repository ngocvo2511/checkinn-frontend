import { agentRequest, type AgentCommand, type AgentConversation } from './api/agent.ts';
import { ApiRequestError } from './api/request-error.ts';

export interface ChatEntry { role: 'user' | 'assistant'; text: string; view?: AgentConversation }
export interface ChatState { conversation: AgentConversation | null; history: ChatEntry[]; busy: boolean; error: string; needsReload: boolean; denied: boolean; expired: boolean }
type Transport = typeof agentRequest;
/** User-visible history line for a confirmation action (Vietnamese UI copy). */
const confirmationLabel = (type: string) => type==='STAY_DATES' ? 'Xác nhận ngày lưu trú' : type==='DESTINATION' ? 'Xác nhận điểm đến' : 'Xác nhận số khách và số phòng';
export const agentErrorMessage = (error: ApiRequestError) => {
  if (error.code === 'SELECTION_NOT_ADMITTED') return 'Lựa chọn đã hết hạn hoặc không còn hợp lệ. Hãy tìm lại và chọn khách sạn, yêu cầu danh sách phòng mới rồi chọn lại. Hiệu lực 30 giây tính từ lần tra cứu gốc.';
  if (error.code === 'CONFIRMATION_NOT_ADMITTED') return 'Thông tin cần xác nhận đã thay đổi. Hãy xem trạng thái mới.';
  if (error.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (error.status === 403) return 'Tài khoản không có quyền dùng trợ lý.';
  if (error.status === 404) return 'Cuộc trò chuyện đã hết hạn hoặc không còn tồn tại. Hãy bắt đầu phiên mới.';
  if (error.status === 429) return 'Có quá nhiều yêu cầu. Hãy chờ rồi thử lại có chủ đích.';
  if (error.status === 503) return 'Trợ lý đang tắt hoặc dịch vụ chưa sẵn sàng. Vui lòng thử lại sau.';
  return 'Chưa xác định được kết quả. Đã yêu cầu đồng bộ trạng thái; không tự gửi lại thao tác. Hãy kiểm tra trước khi gửi tiếp.';
};
/** Memory only, scoped to the authenticated widget mount. Snapshot is state, never recovered chat history. */
export class AgentSession {
  private state: ChatState = { conversation:null, history:[], busy:false, error:'', needsReload:false, denied:false, expired:false };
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
      ...(history ? {history:[...this.state.history,{role:'assistant',text:view.message || (view.status==='OCCUPANCY_CONFIRMED' ? 'Đã xác nhận số khách và số phòng. Bạn có thể gửi tiếp yêu cầu tìm kiếm hoặc kiểm tra phòng trống.' : view.status==='SELECTED' ? 'Đã chọn. Bạn muốn xem phòng, đánh giá hay kiểm tra phòng trống?' : 'Hãy bổ sung yêu cầu để tiếp tục.'),view}]} : {})});
    return true;
  }
  async start() {
    if (this.state.busy || this.state.denied || this.disposed) return;
    const n=++this.sequence;
    this.generation=0; this.set({conversation:null,history:[],busy:true,error:'',needsReload:false,expired:false});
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
    if (command.kind==='confirmations' && ![view.pendingConfirmation,...(view.pendingProposals ?? [])].some(p=>p!==null && JSON.stringify(command.pending)===JSON.stringify(p))) return false;
    if (command.kind==='messages' && (!command.message.trim() || new TextEncoder().encode(command.message).length>4096)) return false;
    const n=++this.sequence;
    this.set({busy:true,error:'',history:[...this.state.history,{role:'user',text:command.kind==='messages' ? command.message : command.kind==='selections' ? 'Chọn kết quả này' : confirmationLabel(command.pending.confirmationType)}]});
    try { const result=await this.transport(this.token,view.conversationId,view.revision,command); if(this.current(n) && !this.accept(result,true)) this.set({needsReload:true,error:'Phản hồi cũ đã được bỏ qua. Hãy tải lại trạng thái.'}); }
    catch(error) { if(this.current(n)) await this.failure(error,n,true); }
    finally { if(this.current(n)) this.set({busy:false}); }
    return this.current(n);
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
  private async failure(value: unknown,n: number,recover: boolean) {
    const error=value instanceof ApiRequestError ? value : new ApiRequestError(0,'NETWORK','');
    if(error.code==='REQUEST_SUPERSEDED') return;
    const terminal=[401,403,404].includes(error.status);
    this.set({error:agentErrorMessage(error),needsReload:!terminal && !!this.state.conversation,
      denied:error.status===401 || error.status===403,expired:error.status===404,
      ...(terminal ? {conversation:null,history:[]} : {})});
    if(recover && !terminal) {
      try { await this.load(n); } catch(next) { if(this.current(n)) await this.failure(next,n,false); }
    }
  }
}
