'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { MessageCircle, Minus, Send, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { AgentSession, READ_LABELS, agentViewNotice } from '@/lib/agent-session';
import type { AgentCard, AgentCommand, AgentConversation, ReadType } from '@/lib/api/agent';

const disclosures: Record<string,string> = {
  READ_ONLY_NO_BOOKING_OR_HOLD:'Thông tin chỉ để tham khảo; chưa giữ phòng hoặc đặt chỗ.',
  REFERENCE_PRICE_NOT_FINAL_TOTAL:'Giá cơ sở, chưa phải tổng tiền cuối cùng.',
  AVAILABILITY_NOT_CHECKED:'Một số kết quả chưa được kiểm tra phòng trống.',
  RETURNED_PAGE_ONLY:'Kết quả và bộ lọc chỉ áp dụng trên trang dữ liệu được trả về.',
  NONCONFORMING_RESULTS_EXCLUDED:'Các kết quả không đáp ứng điều kiện đã được loại bỏ.',
  COMPARISON_TWO_SELECTED_ONLY:'So sánh chỉ áp dụng cho hai khách sạn đã chọn.',
  GENERAL_POLICY_ONLY:'Chính sách chung; chưa phải điều kiện của một đặt chỗ cụ thể.',
};
const civilDay = (v: string) => { const [y,m,d]=v.split('-'); return `${d}/${m}/${y}`; };
const money = (v: number) => new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND'}).format(v);
type Read = (readType: ReadType, reference?: string) => void;
/** Availability needs confirmed dates and occupancy; otherwise the assistant would only ask for them. */
const canCheckAvailability = (v: AgentConversation | null) => !!v?.criteria && typeof v.criteria.checkIn === 'string' && typeof v.criteria.checkOut === 'string' && v.criteria.occupancyConfirmed === true;
const cardReads = (card: AgentCard, availability: boolean): ReadType[] => card.type==='ROOM'
  ? ['ROOM_DETAIL', ...(availability ? ['AVAILABILITY' as const] : [])] : ['HOTEL_DETAIL','ROOMS','REVIEWS'];
function ReadButtons({types,active,read,reference}:{types:ReadType[];active:boolean;read:Read;reference?:string}) {
  return <div className="mt-2 flex flex-wrap gap-2">{types.map(t=><button key={t} type="button" disabled={!active} onClick={()=>read(t,reference)} className="rounded-full border border-blue-200 px-3 py-1 text-xs text-[#0057FF] disabled:opacity-40">{READ_LABELS[t]}</button>)}</div>;
}
function ResultCard({card,active,select,read,availability}:{card:AgentCard;active:boolean;select:(reference:string)=>void;read:Read;availability:boolean}) {
  return <article className="rounded-xl border border-[#DDDFE3] bg-white p-3 text-sm">
    <p className="font-semibold text-[#2B3037]">{card.name || ({AVAILABILITY:'Phòng trống',REVIEW_SUMMARY:'Tổng hợp đánh giá',CANCELLATION_POLICY:'Chính sách chung'}[card.type] || 'Thông tin lưu trú')}</p>
    {card.cityName && <p>{card.cityName}</p>}
    {card.starRating != null && <p>{card.starRating} sao</p>}
    {card.referencePrice != null && <p className="mt-1 font-semibold text-[#0057FF]">{money(card.referencePrice)} / phòng / đêm</p>}
    {card.priceScope && <p className="text-xs text-slate-600">{card.priceScope==='BASE_PRICE_PER_ROOM_NIGHT_NOT_FINAL_TOTAL' ? 'Giá cơ sở theo ngày lưu trú; chưa phải tổng tiền cuối cùng.' : 'Giá tham khảo cơ sở; chưa phải tổng tiền cuối cùng.'}</p>}
    {card.referenceTotalPerNight != null && <p>{money(card.referenceTotalPerNight)} / đêm cho {card.quantity ?? 'số'} phòng được trả về</p>}
    {card.checkIn && card.checkOut && <p>Ngày lưu trú: {card.checkIn} → {card.checkOut}</p>}
    {card.capacityAdults != null && <p>Sức chứa: {card.capacityAdults} người lớn{card.capacityChildren != null ? `, ${card.capacityChildren} trẻ em` : ''}</p>}
    {card.availabilityScope==='NOT_CHECKED' && <p className="mt-1 text-slate-600">Chưa kiểm tra phòng trống.</p>}
    {card.availabilityScope==='CHECKED_AT_READ_TIME_NOT_HELD' && <>
      <p className="mt-1 font-medium">{card.available===false || card.availableRooms===0 ? 'Hết phòng cho yêu cầu này' : card.available===true ? 'Còn phòng cho yêu cầu này' : 'Số phòng trống được trả về'}{card.availableRooms != null ? `: ${card.availableRooms}` : ''}</p>
      <p className="text-xs text-slate-600">Tại thời điểm kiểm tra{card.checkedAt ? ` ${card.checkedAt}` : ''}. Chưa giữ phòng.</p>
    </>}
    {card.totalReviews != null && <p>{card.totalReviews} đánh giá{card.averageRating != null ? ` · Điểm trung bình ${card.averageRating}` : ''}</p>}
    {card.type==='REVIEW_SUMMARY' && card.totalReviews==null && <p>Chưa có dữ liệu tổng hợp đánh giá.</p>}
    {card.type==='CANCELLATION_POLICY' && <p className="text-xs text-slate-600">Chính sách hủy chung, không phải điều kiện hoàn tiền của đơn cụ thể.</p>}
    {card.policyScope==='GENERAL_ONLY' && <p>Chính sách chung{card.freeCancellationHours != null ? ` · ${card.freeCancellationHours} giờ` : ''}{card.checkInTime ? ` · Nhận phòng ${card.checkInTime}` : ''}{card.timeZone ? ` (${card.timeZone})` : ''}</p>}
    {card.reference && card.type==='ROOM' && <p className="mt-2 text-xs text-slate-600">Lựa chọn phòng hết hạn sau 30 giây từ lúc dữ liệu được tra cứu. Nếu đã đọc lâu, hãy yêu cầu danh sách phòng mới rồi chọn lại.</p>}
    {card.reference && <button type="button" disabled={!active} onClick={()=>select(card.reference!)} className="mt-2 rounded-lg bg-blue-50 px-3 py-2 font-medium text-[#0057FF] disabled:opacity-40">{card.type==='ROOM' ? 'Chọn phòng' : 'Chọn khách sạn'}</button>}
    {card.reference && ['HOTEL','ROOM'].includes(card.type) && <ReadButtons types={cardReads(card,availability)} active={active} read={read} reference={card.reference}/>}
  </article>;
}
function Answer({view,active,select,read}:{view:AgentConversation;active:boolean;select:(r:string)=>void;read:Read}) {
  const notice=agentViewNotice(view);
  return <div className="mt-2 space-y-2">
    {view.outcome==='EMPTY' && view.errors.length===0 && <p>Không có kết quả phù hợp trong dữ liệu trả về.</p>}
    {view.results.map((card,i)=><ResultCard key={i} card={card} active={active} select={select} read={read} availability={canCheckAvailability(view)}/>)}
    {view.disclosures.map(d=>disclosures[d] ? <p className="text-xs text-slate-600" key={d}>{disclosures[d]}</p> : null)}
    {notice && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{notice.text}</p>}
  </div>;
}
function Chat({token}:{token:string}) {
  const [session]=useState(()=>new AgentSession(token));
  const state=useSyncExternalStore(session.subscribe,session.snapshot,session.snapshot);
  const [open,setOpen]=useState(false);
  const [draft,setDraft]=useState('');
  const draftVersion=useRef(0);
  const launcher=useRef<HTMLButtonElement>(null);
  const input=useRef<HTMLTextAreaElement>(null);
  const bottom=useRef<HTMLDivElement>(null);
  const wasOpen=useRef(false);
  useEffect(()=>{session.activate();return()=>session.dispose();},[session]);
  useEffect(()=>{if(open) input.current?.focus();else if(wasOpen.current) launcher.current?.focus();wasOpen.current=open;},[open]);
  useEffect(()=>{if(open) bottom.current?.scrollIntoView({block:'nearest'});},[open,state.history.length,state.busy]);
  const close=()=>setOpen(false);
  const send=async(text=draft)=>{
    if(!text.trim()) return;
    const version=draftVersion.current;
    const accepted=await session.send({kind:'messages',message:text.trim()});
    // Retain draft on failure; never overwrite a newer edit while an async request runs.
    if(accepted && !session.snapshot().error && version===draftVersion.current) setDraft(current=>current===text ? '' : current);
  };
  const v=state.conversation;
  const pending=v?.pendingConfirmation;
  const proposals=v?.pendingProposals ?? [];
  const read:Read=(readType,reference)=>void session.send({kind:'reads',readType,...(reference ? {reference} : {})} as AgentCommand);
  const idle=!state.busy && !state.needsReload;
  const selectionReads:ReadType[]=v?.selection?.type==='HOTEL' ? ['HOTEL_DETAIL','ROOMS','REVIEWS']
    : v?.selection?.type==='ROOM' ? ['ROOM_DETAIL',...(canCheckAvailability(v) ? ['AVAILABILITY' as const] : [])] : [];
  const policySuggested=v?.suggestedReads.includes('CANCELLATION_POLICY') ?? false;
  const proposalText=(p:NonNullable<AgentConversation['pendingProposals']>[number])=>p.confirmationType==='STAY_DATES' ? `Nhận phòng ${civilDay(p.checkIn)} → trả phòng ${civilDay(p.checkOut)}`
    : p.confirmationType==='DESTINATION' ? `Điểm đến: ${p.cityName}`
      : [p.accommodationTypes?.length ? `Loại hình: ${p.accommodationTypes.join(', ')}` : '', p.amenityCodes?.length ? `Tiện ích: ${p.amenityCodes.join(', ')}` : ''].filter(Boolean).join(' · ');
  const proposalAction=(type:string)=>type==='STAY_DATES' ? 'Xác nhận ngày lưu trú' : type==='DESTINATION' ? 'Xác nhận điểm đến' : 'Xác nhận bộ lọc';
  const proposalHint=(type:string)=>type==='STAY_DATES' ? 'Muốn sửa? Hãy nhập lại ngày nhận và trả phòng.' : type==='DESTINATION' ? 'Muốn sửa? Hãy nhập lại tỉnh/thành phố cần tìm.' : 'Mã lấy từ danh mục hiện có. Muốn sửa? Hãy nhập lại loại hình hoặc tiện ích cần tìm.';
  return <div className="fixed bottom-4 right-4 z-[90] text-[#2B3037] sm:bottom-6 sm:right-6">
    <button ref={launcher} type="button" aria-label="Mở trợ lý CheckInn" aria-expanded={open} aria-controls="checkinn-chat" className={`${open?'hidden':'flex'} items-center gap-2 rounded-full bg-[#0057FF] px-5 py-4 font-semibold text-white shadow-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600`} onClick={()=>{setOpen(true);if(!state.conversation && !state.busy && !state.denied) void session.start();}}><MessageCircle size={22}/>Trợ lý CheckInn</button>
    {open && <section id="checkinn-chat" role="dialog" aria-label="Trợ lý CheckInn" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close();}}} className="flex h-[min(680px,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-[410px] flex-col overflow-hidden rounded-2xl border border-[#DDDFE3] bg-[#F7F8FA] shadow-2xl">
      <header className="flex items-center justify-between bg-[#0057FF] px-4 py-3 text-white"><div><h2 className="font-semibold">Trợ lý CheckInn</h2><p className="text-xs text-blue-100">Tìm nơi nghỉ phù hợp với bạn</p></div><div className="flex"><button type="button" aria-label="Thu nhỏ chatbot" onClick={close} className="rounded p-2 hover:bg-white/20"><Minus size={18}/></button><button type="button" aria-label="Đóng chatbot" onClick={close} className="rounded p-2 hover:bg-white/20"><X size={18}/></button></div></header>
      <div className="flex-1 space-y-3 overflow-y-auto p-4" role="log" aria-label="Tin nhắn" aria-live="polite">
        <div className="rounded-xl bg-white p-3 text-sm"><p>Xin chào! Tôi có thể giúp tìm khách sạn, xem phòng, đánh giá và so sánh các lựa chọn.</p><p className="mt-2 text-xs text-slate-600">Trợ lý chỉ tra cứu thông tin, chưa giữ phòng. Không thực hiện đặt chỗ, thanh toán, hủy hay hoàn tiền.</p></div>
        {state.history.map((entry,i)=><div key={i} className={entry.role==='user' ? 'ml-8 rounded-xl bg-blue-100 p-3 text-sm' : 'mr-1 rounded-xl bg-white p-3 text-sm'}><p className="whitespace-pre-wrap break-words">{entry.text}</p>{entry.view && <Answer view={entry.view} active={!state.busy && !state.needsReload && v?.revision===entry.view.revision && v===entry.view} select={reference=>void session.send({kind:'selections',reference})} read={read}/>}</div>)}
        {state.busy && <p role="status" className="text-sm text-slate-600">Đang xử lý yêu cầu…</p>}
        <div ref={bottom}/>
      </div>
      <div className="space-y-2 border-t border-[#DDDFE3] bg-white p-3 text-sm">
        {state.error && <p role="alert" className="rounded-lg bg-amber-50 p-2 text-amber-900">{state.error}</p>}
        {/* User-initiated only: one click sends the last message once with the current revision; never automatic. */}
        {state.retry && v && !state.busy && !state.needsReload && !state.denied && <button type="button" onClick={()=>void session.retry()} className="rounded-lg bg-blue-50 px-3 py-2 font-medium text-[#0057FF]">Thử lại</button>}
        {state.needsReload && <button type="button" disabled={state.busy} onClick={()=>void session.reload()} className="text-[#0057FF] underline">Tải lại trạng thái (không gửi lại)</button>}
        {!v && !state.denied && !state.busy && <button type="button" onClick={()=>void session.start()} className="text-[#0057FF] underline">{state.expired?'Bắt đầu phiên mới':'Thử tạo phiên lại'}</button>}
        {v && <>
          {pending && <div className="rounded-lg bg-blue-50 p-2"><p>{pending.adults} người lớn · {pending.children} trẻ em · {pending.rooms} phòng</p><button type="button" disabled={state.busy || state.needsReload} className="mt-1 font-medium text-[#0057FF] disabled:opacity-40" onClick={()=>void session.send({kind:'confirmations',pending})}>Xác nhận số khách và số phòng</button><p className="text-xs">Muốn sửa? Hãy nhập lại số khách và số phòng.</p></div>}
          {proposals.map(proposal=><div key={proposal.confirmationType} className="rounded-lg bg-blue-50 p-2">
            <p>{proposalText(proposal)}</p>
            <p className="text-xs text-slate-600">Trợ lý suy luận từ tin nhắn của bạn; chưa dùng để tìm kiếm cho tới khi bạn xác nhận.</p>
            <button type="button" disabled={state.busy || state.needsReload} className="mt-1 font-medium text-[#0057FF] disabled:opacity-40" onClick={()=>void session.send({kind:'confirmations',pending:proposal})}>{proposalAction(proposal.confirmationType)}</button>
            <p className="text-xs">{proposalHint(proposal.confirmationType)}</p>
          </div>)}
          {policySuggested && <div className="rounded-lg bg-blue-50 p-2"><p>Trợ lý không xử lý hủy đặt chỗ, nhưng có thể cho xem chính sách hủy chung.</p><button type="button" disabled={!idle} onClick={()=>read('CANCELLATION_POLICY')} className="mt-1 font-medium text-[#0057FF] disabled:opacity-40">{READ_LABELS.CANCELLATION_POLICY}</button></div>}
          {selectionReads.length>0 && <div><p className="text-xs text-slate-600">Với lựa chọn hiện tại:</p><ReadButtons types={selectionReads} active={idle} read={read}/></div>}
          {!policySuggested && state.history.length>0 && <button type="button" disabled={!idle} onClick={()=>read('CANCELLATION_POLICY')} className="text-xs text-[#0057FF] underline disabled:opacity-40">Chính sách hủy</button>}
          {v.pendingClarification && <p className="text-slate-600">Hãy trả lời câu hỏi làm rõ trong ô bên dưới.</p>}
          {v.selection?.type==='ROOM' && <p className="text-xs text-slate-600">Lựa chọn phòng chỉ có hiệu lực 30 giây từ lần tra cứu gốc, không tính lại khi chọn. Nếu hết hạn, hãy yêu cầu danh sách mới rồi chọn lại.</p>}
          {state.history.length===0 && <div className="flex flex-wrap gap-2">{['Tìm khách sạn ở Đà Nẵng','Tìm khách sạn ở Huế'].map(text=><button key={text} type="button" disabled={state.busy || state.needsReload} onClick={()=>{draftVersion.current++;setDraft(text);void send(text);}} className="rounded-full border border-blue-200 px-3 py-2 text-xs text-[#0057FF]">{text}</button>)}</div>}
        </>}
        <form onSubmit={e=>{e.preventDefault();void send();}} className="flex items-end gap-2">
          <label className="sr-only" htmlFor="checkinn-chat-input">Tin nhắn cho trợ lý</label><textarea ref={input} id="checkinn-chat-input" value={draft} onChange={e=>{draftVersion.current++;setDraft(e.target.value);}} maxLength={4096} rows={2} placeholder="Bạn muốn nghỉ ở đâu?" className="min-w-0 flex-1 resize-none rounded-xl border border-[#DDDFE3] p-2 focus:outline-[#0057FF]" onKeyDown={e=>{if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing){e.preventDefault();void send();}}}/>
          <button type="submit" aria-label="Gửi tin nhắn" disabled={!v || state.needsReload || state.denied || !draft.trim() || new TextEncoder().encode(draft).length>4096} className="rounded-xl bg-[#0057FF] p-3 text-white disabled:opacity-40"><Send size={18}/></button>
        </form>
        {new TextEncoder().encode(draft).length>4096 && <p role="alert">Tin nhắn vượt quá 4096 byte. Hãy rút ngắn nội dung.</p>}
      </div>
    </section>}
  </div>;
}
export default function AgentChat() {
  const {user,isLoading}=useAuth();
  if(isLoading || user?.role!=='CUSTOMER') return null;
  // Token changes also remount: no state, references or pending responses cross identities.
  return <Chat key={`${user.userId}:${user.token}`} token={user.token}/>;
}
