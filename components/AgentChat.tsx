'use client';

import { bookingStatusLabel } from '@/lib/booking/status-label';
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { MessageCircle, Minus, Send, X } from 'lucide-react';
import AgentBookingForm, { type BookingFormState } from '@/components/AgentBookingForm';
import AgentItineraryCard, { OpenItinerary } from '@/components/AgentItineraryCard';
import { useAuth } from '@/hooks/useAuth';
import { AgentSession, ConversationMemory, READ_LABELS, SIGNED_OUT_MESSAGE, accountKey, agentViewNotice, forgetConversation } from '@/lib/agent-session';
import { articleHref } from '@/lib/api/help';
import { agentRequest, bookingLinkHref, guidanceShown, paymentLinkHref, statedPreferences, type AgentBookingCard, type AgentCancelWrite, type AgentCard, type AgentCommand, type AgentConversation, type AgentSource, type BookingContact, type CreateBookingConfirmation, type ReadType } from '@/lib/api/agent';
import { userApi } from '@/lib/api/users';
import { sanitizePhoneInput } from '@/lib/booking/contact-phone';
import { withoutAccents } from '@/lib/booking/contact-validation';

const disclosures: Record<string,string> = {
  READ_ONLY_NO_BOOKING_OR_HOLD:'Thông tin chỉ để tham khảo; chưa giữ phòng hoặc đặt chỗ.',
  REFERENCE_PRICE_NOT_FINAL_TOTAL:'Giá cơ sở, chưa phải tổng tiền cuối cùng.',
  AVAILABILITY_NOT_CHECKED:'Một số kết quả chưa được kiểm tra phòng trống.',
  RETURNED_PAGE_ONLY:'Kết quả và bộ lọc chỉ áp dụng trên trang dữ liệu được trả về.',
  NONCONFORMING_RESULTS_EXCLUDED:'Các kết quả không đáp ứng điều kiện đã được loại bỏ.',
  COMPARISON_TWO_SELECTED_ONLY:'So sánh chỉ áp dụng cho hai khách sạn đã chọn.',
  GENERAL_POLICY_ONLY:'Chính sách chung; chưa phải điều kiện của một đặt chỗ cụ thể.',
  PERSONAL_BOOKINGS_OWN_ACCOUNT:'Chỉ hiển thị đơn đặt phòng của tài khoản đang đăng nhập.',
  LIST_LIMITED_TO_10:'Hiển thị tối đa 10 đơn gần nhất; xem đầy đủ ở trang Lịch sử đặt phòng.',
  ORDER_BOOKINGS_NOT_SHOWN:'Đơn thuộc chuyến đi không hiển thị ở đây; xem trong trang chuyến đi.',
};
const instant = (v: string) => new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v));
const cancelOutcome: Record<string,string> = {
  CANCELLABLE_NO_CHARGE:'Đơn chưa thanh toán: hủy không mất phí, không phát sinh hoàn tiền.',
  CANCELLABLE_FULL_REFUND_REQUEST:'Hủy sẽ tạo yêu cầu hoàn tiền.',
  REVIEW_REQUIRED:'Đã quá hạn hủy miễn phí; đơn cần được xem xét. Trợ lý không hủy đơn này.',
  NOT_CANCELLABLE:'Đơn ở trạng thái hiện tại không thể hủy.',
  ALREADY_CANCELLED:'Đơn này đã được hủy trước đó.',
  RECONCILIATION_REQUIRED:'Đơn cần được đối soát trước khi hủy. Trợ lý không hủy đơn này.',
  ORDER_BACKED:'Đơn thuộc một chuyến đi; hãy hủy trong trang chuyến đi.',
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
    {card.bookingLink && <><Link href={bookingLinkHref(card.bookingLink)} className="mt-2 inline-block rounded-lg bg-[#0057FF] px-3 py-2 font-medium text-white">Đặt phòng này</Link>
      {card.previewReference && <button type="button" disabled={!active} onClick={()=>read('BOOKING_PREVIEW',card.previewReference)} className="ml-2 mt-2 rounded-lg border border-[#0057FF] px-3 py-2 font-medium text-[#0057FF] disabled:opacity-40">{READ_LABELS.BOOKING_PREVIEW}</button>}
      <p className="mt-1 text-xs text-slate-600">Mở trang đặt phòng với thông tin đã kiểm tra; giá và phòng trống được kiểm tra lại khi bạn đặt. Trợ lý không tự đặt phòng.</p></>}
  </article>;
}
function BookingCardView({booking,active,read}:{booking:AgentBookingCard;active:boolean;read:Read}) {
  return <article className="rounded-xl border border-[#DDDFE3] bg-white p-3 text-sm" data-testid="agent-booking-card">
    <p className="font-semibold">{booking.hotelName || 'Đơn đặt phòng'}</p>
    {booking.roomName && <p>{booking.roomName}{booking.rooms != null ? ` · ${booking.rooms} phòng` : ''}</p>}
    {booking.checkIn && booking.checkOut && <p>Ngày lưu trú: {civilDay(booking.checkIn)} → {civilDay(booking.checkOut)}</p>}
    {booking.adults != null && <p>{booking.adults} người lớn{booking.children ? `, ${booking.children} trẻ em` : ''}</p>}
    <p>Trạng thái: {bookingStatusLabel(booking.status)}</p>
    {booking.totalAmount != null && <p>Tổng tiền: {money(booking.totalAmount)}</p>}
    {booking.paymentState && <p>{booking.paymentState==='PAID' ? `Đã thanh toán${booking.paidAmount != null ? ` ${money(booking.paidAmount)}` : ''}` : 'Chưa thanh toán'}</p>}
    <div className="mt-2 flex flex-wrap gap-2">
      {booking.actions.includes('DETAIL') && <button type="button" disabled={!active} onClick={()=>read('BOOKING_DETAIL',booking.reference)} className="rounded-full border border-blue-200 px-3 py-1 text-xs text-[#0057FF] disabled:opacity-40">{READ_LABELS.BOOKING_DETAIL}</button>}
      {booking.actions.includes('CANCEL') && <button type="button" disabled={!active} onClick={()=>read('CANCEL_PREVIEW',booking.reference)} className="rounded-full border border-rose-300 px-3 py-1 text-xs text-rose-700 disabled:opacity-40">{READ_LABELS.CANCEL_PREVIEW}</button>}
    </div>
  </article>;
}
/** Server-issued cancellation card. "Xác nhận hủy" is the only path to the cancel; it is locked while any request runs. */
function PendingWriteCard({pending,active,confirm}:{pending:AgentCancelWrite;active:boolean;confirm:(id:string)=>void}) {
  return <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm" data-testid="agent-cancel-card">
    <p className="font-semibold">Hủy đơn{pending.hotelName ? `: ${pending.hotelName}` : ''}</p>
    {pending.roomName && <p>{pending.roomName}</p>}
    {pending.checkIn && pending.checkOut && <p>Ngày lưu trú: {civilDay(pending.checkIn)} → {civilDay(pending.checkOut)}</p>}
    <p className="mt-1">{cancelOutcome[pending.outcome]}</p>
    {pending.outcome==='CANCELLABLE_FULL_REFUND_REQUEST' && pending.refundAmount != null && <p className="font-medium">Số tiền yêu cầu hoàn: {money(pending.refundAmount)}</p>}
    {pending.confirmable && <p className="text-xs text-slate-700">Hoàn tiền do quản trị viên xử lý sau khi hủy.</p>}
    {pending.freeCancellationUntil && <p className="text-xs text-slate-700">Hạn hủy miễn phí: trước {instant(pending.freeCancellationUntil)}</p>}
    {pending.confirmable && pending.confirmationId && <>
      <button type="button" disabled={!active} onClick={()=>confirm(pending.confirmationId!)} className="mt-2 rounded-lg bg-rose-600 px-3 py-2 font-medium text-white disabled:opacity-40">Xác nhận hủy</button>
      <p className="mt-1 text-xs text-slate-600">Thẻ xác nhận chỉ dùng một lần và hết hạn sau 5 phút{pending.expiresAt ? ` (${instant(pending.expiresAt)})` : ''}. Không bấm thì đơn không bị hủy.</p>
    </>}
  </div>;
}
function Sources({sources}:{sources:AgentSource[]}) {
  return <ul aria-label="Nguồn" className="space-y-1 border-t border-[#DDDFE3] pt-2 text-xs text-slate-600">{sources.map((s,i)=><li key={i}>
    {s.excerpt ? <details><summary className="cursor-pointer">Nguồn: {s.title}</summary><p className="mt-1 whitespace-pre-line break-words rounded bg-slate-50 p-2">{s.excerpt}</p></details> : <p>Nguồn: {s.title}</p>}
    {/* A new tab keeps this conversation open next to the article. */}
    {s.articleId && <Link href={articleHref(s.articleId)} target="_blank" className="text-[#0057FF] underline">Mở bài trợ giúp</Link>}
  </li>)}</ul>;
}
type Booking = { form: BookingFormState; confirm: (c: CreateBookingConfirmation) => void };
function Answer({view,userId,active,live,select,read,confirm,booking}:{view:AgentConversation;userId:string;active:boolean;live:boolean;select:(r:string)=>void;read:Read;confirm:(id:string)=>void;booking:Booking}) {
  const notice=agentViewNotice(view), pending=view.pendingWrite, written=view.writeResult;
  return <div className="mt-2 space-y-2">
    {view.sources && <Sources sources={view.sources}/>}
    {view.outcome==='EMPTY' && view.errors.length===0 && <p>Không có kết quả phù hợp trong dữ liệu trả về.</p>}
    {view.results.map((card,i)=><ResultCard key={i} card={card} active={active} select={select} read={read} availability={canCheckAvailability(view)}/>)}
    {view.bookings.map(b=><BookingCardView key={b.reference} booking={b} active={active} read={read}/>)}
    {view.status==='MY_BOOKINGS' && view.bookings.length===0 && view.errors.length===0 && <p>Bạn chưa có đơn đặt phòng nào để hiển thị.</p>}
    {written?.paymentLink && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm" data-testid="agent-created">
      {written.holdExpiresAt && <p>Phòng được giữ đến {instant(written.holdExpiresAt)}.</p>}
      <Link href={paymentLinkHref(written.paymentLink)} className="mt-2 inline-block rounded-lg bg-[#0057FF] px-3 py-2 font-medium text-white">Chọn cách thanh toán</Link>
    </div>}
    {written?.confirmationType==='CREATE_BOOKING' && view.suggestedReads.includes('MY_BOOKINGS') && <ReadButtons types={['MY_BOOKINGS']} active={active} read={read}/>}
    {pending?.confirmationType==='CREATE_BOOKING' && <AgentBookingForm card={pending} form={live ? booking.form : null} active={active && view.requiredActions.includes('CONFIRM_CREATE_BOOKING')} confirm={booking.confirm}/>}
    {pending?.confirmationType==='CANCEL_BOOKING' && <PendingWriteCard pending={pending} active={active && view.requiredActions.includes('CONFIRM_CANCEL_BOOKING')} confirm={confirm}/>}
    {written?.refundRequested && written.refundAmount != null && <p className="text-xs text-slate-700">Yêu cầu hoàn {money(written.refundAmount)} đang chờ quản trị viên xử lý.</p>}
    {view.status==='ITINERARY' && view.itinerary && <AgentItineraryCard draft={view.itinerary} userId={userId} active={active}/>}
    {view.disclosures.map(d=>disclosures[d] ? <p className="text-xs text-slate-600" key={d}>{disclosures[d]}</p> : null)}
    {notice && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{notice.text}</p>}
  </div>;
}
/** The tab's sessionStorage, or null where it is unavailable (it never falls back to localStorage or cookies). */
const tabStorage=()=>{ try { return typeof window==='undefined' ? null : window.sessionStorage; } catch { return null; } };
function Suggestions({disabled,send}:{disabled:boolean;send:(text:string)=>void}) {
  return <div className="flex flex-wrap gap-2">{['Tìm khách sạn ở Đà Nẵng','Tìm khách sạn ở Huế'].map(text=><button key={text} type="button" disabled={disabled} onClick={()=>send(text)} className="rounded-full border border-blue-200 px-3 py-2 text-xs text-[#0057FF]">{text}</button>)}</div>;
}
const NO_CONTACT: Partial<BookingContact> = {};
/**
 * Contact and consent for booking cards: memory of this mount only. What the guest typed wins over the profile. All of it
 * goes with the conversation and once the booking exists; the consent is asked again for every card except one the server
 * issued again after BUSY or UNKNOWN.
 */
function useBookingForm(session: AgentSession, token: string, conversation: AgentConversation | null): BookingFormState {
  const [typed,setTyped]=useState(NO_CONTACT);
  const [profile,setProfile]=useState(NO_CONTACT);
  const [accepted,setAccepted]=useState(false);
  useEffect(()=>{
    let seen=session.snapshot().conversation;
    return session.subscribe(()=>{
      const next=session.snapshot().conversation;
      if(next===seen) return;
      if(next?.conversationId!==seen?.conversationId || next?.writeResult?.outcome==='CREATED') { setTyped(NO_CONTACT); setProfile(NO_CONTACT); }
      if(next?.pendingWrite?.confirmationId!==seen?.pendingWrite?.confirmationId && !['BUSY','UNKNOWN'].includes(next?.writeResult?.outcome ?? '')) setAccepted(false);
      seen=next;
    });
  },[session]);
  const cardOf=conversation?.pendingWrite?.confirmationType==='CREATE_BOOKING' ? conversation.conversationId : null;
  useEffect(()=>{
    if(!cardOf) return;
    let current=true;
    const text=(v: unknown)=>typeof v==='string' ? v.trim() : '';
    // Missing or unreadable: the fields stay empty and the guest fills them in.
    userApi.getOwnProfile(token).then(p=>{if(current) setProfile({name:withoutAccents(text(p?.fullName)),email:text(p?.email),phone:sanitizePhoneInput(text(p?.phone))});}).catch(()=>{});
    return()=>{current=false;};
  },[cardOf,token]);
  return {contact:{name:typed.name ?? profile.name ?? '',phone:typed.phone ?? profile.phone ?? '',email:typed.email ?? profile.email ?? ''},accepted,
    change:(field,value)=>setTyped(t=>({...t,[field]:value})),accept:setAccepted};
}
function Chat({token,subject}:{token:string;subject:string}) {
  // Phase 9: only the conversation ID is kept per tab, under a one-way hash of the account (see ConversationMemory).
  const [session]=useState(()=>new AgentSession(token,agentRequest,{memory:accountKey(subject).then(key=>new ConversationMemory(tabStorage(),key)).catch(()=>null)}));
  const state=useSyncExternalStore(session.subscribe,session.snapshot,session.snapshot);
  const [open,setOpen]=useState(false);
  const [draft,setDraft]=useState('');
  const draftVersion=useRef(0);
  const launcher=useRef<HTMLButtonElement>(null);
  const input=useRef<HTMLTextAreaElement>(null);
  const bottom=useRef<HTMLDivElement>(null);
  const wasOpen=useRef(false);
  useEffect(()=>{session.activate();void session.restore();return()=>session.dispose();},[session]);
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
  const wishes=statedPreferences(v);
  const pending=v?.pendingConfirmation;
  const proposals=v?.pendingProposals ?? [];
  const read:Read=(readType,reference)=>void session.send({kind:'reads',readType,...(reference ? {reference} : {})} as AgentCommand);
  const confirmCancel=(confirmationId:string)=>void session.send({kind:'confirmations',pending:{confirmationType:'CANCEL_BOOKING',confirmationId}});
  const form=useBookingForm(session,token,v);
  const booking:Booking={form,confirm:pending=>void session.send({kind:'confirmations',pending})};
  const idle=!state.busy && !state.needsReload;
  // No conversation and nothing wrong (none yet, or just closed): opening the widget calls nothing; the next message creates one.
  const fresh=!v && !state.busy && !state.denied && !state.restorePending && !state.error;
  // Phase 9B: typing stays possible without a conversation (also after a refused create: the draft is kept for a deliberate resend).
  const composable=v ? true : !state.busy && !state.restorePending;
  const startNew=()=>{
    if(!v || state.busy) return;
    // A pending card is dropped with the conversation: ask once before closing (no booking is changed or created).
    if(v.pendingWrite?.confirmable && !window.confirm(`Thẻ ${v.pendingWrite.confirmationType==='CREATE_BOOKING' ? 'đặt phòng' : 'hủy đơn'} đang chờ sẽ bị bỏ. Tiếp tục?`)) return;
    void session.closeConversation().then(closed=>{if(closed) input.current?.focus();});
  };
  const selectionReads:ReadType[]=v?.selection?.type==='HOTEL' ? ['HOTEL_DETAIL','ROOMS','REVIEWS']
    : v?.selection?.type==='ROOM' ? ['ROOM_DETAIL',...(canCheckAvailability(v) ? ['AVAILABILITY' as const] : [])] : [];
  const policySuggested=v?.suggestedReads.includes('CANCELLATION_POLICY') ?? false;
  const bookingsSuggested=v?.suggestedReads.includes('MY_BOOKINGS') ?? false;
  const proposalText=(p:NonNullable<AgentConversation['pendingProposals']>[number])=>p.confirmationType==='STAY_DATES' ? `Nhận phòng ${civilDay(p.checkIn)} → trả phòng ${civilDay(p.checkOut)}`
    : p.confirmationType==='DESTINATION' ? `Điểm đến: ${p.cityName}`
      : [p.accommodationTypes?.length ? `Loại hình: ${p.accommodationTypes.join(', ')}` : '', p.amenityCodes?.length ? `Tiện ích: ${p.amenityCodes.join(', ')}` : ''].filter(Boolean).join(' · ');
  const proposalAction=(type:string)=>type==='STAY_DATES' ? 'Xác nhận ngày lưu trú' : type==='DESTINATION' ? 'Xác nhận điểm đến' : 'Xác nhận bộ lọc';
  const proposalHint=(type:string)=>type==='STAY_DATES' ? 'Muốn sửa? Hãy nhập lại ngày nhận và trả phòng.' : type==='DESTINATION' ? 'Muốn sửa? Hãy nhập lại tỉnh/thành phố cần tìm.' : 'Mã lấy từ danh mục hiện có. Muốn sửa? Hãy nhập lại loại hình hoặc tiện ích cần tìm.';
  return <div className="fixed bottom-4 right-4 z-[90] text-[#2B3037] sm:bottom-6 sm:right-6">
    <button ref={launcher} type="button" aria-label="Mở trợ lý CheckInn" aria-expanded={open} aria-controls="checkinn-chat" className={`${open?'hidden':'flex'} items-center gap-2 rounded-full bg-[#0057FF] px-5 py-4 font-semibold text-white shadow-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600`} onClick={()=>setOpen(true)}><MessageCircle size={22}/>Trợ lý CheckInn</button>
    {open && <section id="checkinn-chat" role="dialog" aria-label="Trợ lý CheckInn" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close();}}} className="flex h-[min(680px,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-[410px] flex-col overflow-hidden rounded-2xl border border-[#DDDFE3] bg-[#F7F8FA] shadow-2xl">
      <header className="flex items-center justify-between bg-[#0057FF] px-4 py-3 text-white"><div><h2 className="font-semibold">Trợ lý CheckInn</h2><p className="text-xs text-blue-100">Tìm nơi nghỉ phù hợp với bạn</p></div><div className="flex items-center">{v && <button type="button" disabled={state.busy} onClick={startNew} className="mr-1 rounded-full border border-white/60 px-3 py-1 text-xs font-medium hover:bg-white/20 disabled:opacity-50">Cuộc trò chuyện mới</button>}<button type="button" aria-label="Thu nhỏ chatbot" onClick={close} className="rounded p-2 hover:bg-white/20"><Minus size={18}/></button><button type="button" aria-label="Đóng chatbot" onClick={close} className="rounded p-2 hover:bg-white/20"><X size={18}/></button></div></header>
      <div className="flex-1 space-y-3 overflow-y-auto p-4" role="log" aria-label="Tin nhắn" aria-live="polite">
        <div className="rounded-xl bg-white p-3 text-sm"><p>Xin chào! Tôi có thể giúp tìm khách sạn, xem phòng, đánh giá và so sánh các lựa chọn.</p><p className="mt-2 text-xs text-slate-600">Trợ lý tra cứu thông tin, chưa giữ phòng và không tự đặt phòng hay thanh toán. Trợ lý chỉ hủy đơn của bạn khi bạn bấm &quot;Xác nhận hủy&quot;; hoàn tiền do quản trị viên xử lý.</p></div>
        {state.history.map((entry,i)=>entry.notice ? <p key={i} role="note" className="border-t border-[#DDDFE3] pt-2 text-center text-xs text-slate-500">{entry.text}</p> : <div key={i} className={entry.role==='user' ? 'ml-8 rounded-xl bg-blue-100 p-3 text-sm' : 'mr-1 rounded-xl bg-white p-3 text-sm'}><p className="whitespace-pre-wrap break-words">{entry.text}</p>{entry.view && <Answer view={entry.view} userId={subject} active={!state.busy && !state.needsReload && v?.revision===entry.view.revision && v===entry.view} live={v===entry.view} booking={booking} select={reference=>void session.send({kind:'selections',reference})} read={read} confirm={confirmCancel}/>}</div>)}
        {/* A reloaded state has no answer of its own: its live booking card is shown here. */}
        {v?.status==='SNAPSHOT' && v.pendingWrite?.confirmationType==='CREATE_BOOKING' && <AgentBookingForm card={v.pendingWrite} form={form} active={idle && v.requiredActions.includes('CONFIRM_CREATE_BOOKING')} confirm={booking.confirm}/>}
        {v?.itinerary && v.status==='SNAPSHOT' && <AgentItineraryCard draft={v.itinerary} userId={subject} active={idle}/>}
        {state.busy && <p role="status" className="text-sm text-slate-600">Đang xử lý yêu cầu…</p>}
        <div ref={bottom}/>
      </div>
      <div className="space-y-2 border-t border-[#DDDFE3] bg-white p-3 text-sm">
        {state.error && <p role="alert" className="rounded-lg bg-amber-50 p-2 text-amber-900">{state.error}</p>}
        {state.denied && state.error===SIGNED_OUT_MESSAGE && <Link href="/?login=1" className="text-[#0057FF] underline">Đăng nhập lại</Link>}
        {/* User-initiated only: one click sends the last message once with the current revision; never automatic. */}
        {state.retry && v && !state.busy && !state.needsReload && !state.denied && <button type="button" onClick={()=>void session.retry()} className="rounded-lg bg-blue-50 px-3 py-2 font-medium text-[#0057FF]">Thử lại</button>}
        {state.needsReload && <button type="button" disabled={state.busy} onClick={()=>void session.reload()} className="text-[#0057FF] underline">Tải lại trạng thái (không gửi lại)</button>}
        {state.restorePending && !state.busy && <button type="button" onClick={()=>void session.retryRestore()} className="text-[#0057FF] underline">Tải lại cuộc trò chuyện (không gửi lại)</button>}
        {/* Phase 9B: clears the notice only; the next message creates the conversation (no empty conversation is created). */}
        {!v && !state.denied && !state.busy && !state.restorePending && !!state.error && <button type="button" onClick={()=>session.dismiss()} className="text-[#0057FF] underline">{state.expired?'Bắt đầu phiên mới':'Đóng thông báo'}</button>}
        {fresh && state.history.length===0 && <>
          <Suggestions disabled={false} send={text=>{draftVersion.current++;setDraft(text);void send(text);}}/>
          <button type="button" onClick={()=>read('MY_BOOKINGS')} className="text-xs text-[#0057FF] underline">{READ_LABELS.MY_BOOKINGS}</button>
        </>}
        {v && <>
          {pending && <div className="rounded-lg bg-blue-50 p-2"><p>{pending.adults} người lớn · {pending.children} trẻ em · {pending.rooms} phòng</p><button type="button" disabled={state.busy || state.needsReload} className="mt-1 font-medium text-[#0057FF] disabled:opacity-40" onClick={()=>void session.send({kind:'confirmations',pending})}>Xác nhận số khách và số phòng</button><p className="text-xs">Muốn sửa? Hãy nhập lại số khách và số phòng.</p></div>}
          {proposals.map(proposal=><div key={proposal.confirmationType} className="rounded-lg bg-blue-50 p-2">
            <p>{proposalText(proposal)}</p>
            <p className="text-xs text-slate-600">Trợ lý suy luận từ tin nhắn của bạn; chưa dùng để tìm kiếm cho tới khi bạn xác nhận.</p>
            <button type="button" disabled={state.busy || state.needsReload} className="mt-1 font-medium text-[#0057FF] disabled:opacity-40" onClick={()=>void session.send({kind:'confirmations',pending:proposal})}>{proposalAction(proposal.confirmationType)}</button>
            <p className="text-xs">{proposalHint(proposal.confirmationType)}</p>
          </div>)}
          {policySuggested && <div className="rounded-lg bg-blue-50 p-2">{!guidanceShown(v) && <p>Trợ lý không đặt, hủy hay thanh toán theo tin nhắn. Bạn có thể xem chính sách hủy chung{bookingsSuggested ? ' hoặc mở Đơn của tôi để hủy bằng nút xác nhận' : ''}.</p>}<div className="mt-1 flex flex-wrap gap-3"><button type="button" disabled={!idle} onClick={()=>read('CANCELLATION_POLICY')} className="font-medium text-[#0057FF] disabled:opacity-40">{READ_LABELS.CANCELLATION_POLICY}</button>{bookingsSuggested && <button type="button" disabled={!idle} onClick={()=>read('MY_BOOKINGS')} className="font-medium text-[#0057FF] disabled:opacity-40">{READ_LABELS.MY_BOOKINGS}</button>}</div></div>}
          {selectionReads.length>0 && <div><p className="text-xs text-slate-600">Với lựa chọn hiện tại:</p><ReadButtons types={selectionReads} active={idle} read={read}/></div>}
          <div className="flex flex-wrap gap-3">
            {!policySuggested && state.history.length>0 && <button type="button" disabled={!idle} onClick={()=>read('CANCELLATION_POLICY')} className="text-xs text-[#0057FF] underline disabled:opacity-40">Chính sách hủy</button>}
            {!(bookingsSuggested && policySuggested) && <button type="button" disabled={!idle} onClick={()=>read('MY_BOOKINGS')} className="text-xs text-[#0057FF] underline disabled:opacity-40">{READ_LABELS.MY_BOOKINGS}</button>}
          </div>
          {v.itinerary && !['ITINERARY','SNAPSHOT'].includes(v.status) && <div><p className="mb-1 text-xs text-slate-600">Lịch trình đang soạn: {v.itinerary.plan.base.label || 'chưa đặt tên'}, {v.itinerary.plan.days.length} ngày</p><OpenItinerary draft={v.itinerary} userId={subject} active={idle}/></div>}
          {wishes.length>0 && <p className="text-xs text-slate-600">Đang ưu tiên: {wishes.join(', ')}</p>}
          {v.pendingClarification && <p className="text-slate-600">Hãy trả lời câu hỏi làm rõ trong ô bên dưới.</p>}
          {v.selection?.type==='ROOM' && <p className="text-xs text-slate-600">Lựa chọn phòng chỉ có hiệu lực 30 giây từ lần tra cứu gốc, không tính lại khi chọn. Nếu hết hạn, hãy yêu cầu danh sách mới rồi chọn lại.</p>}
          {state.history.length===0 && <Suggestions disabled={state.busy || state.needsReload} send={text=>{draftVersion.current++;setDraft(text);void send(text);}}/>}
        </>}
        <form onSubmit={e=>{e.preventDefault();void send();}} className="flex items-end gap-2">
          <label className="sr-only" htmlFor="checkinn-chat-input">Tin nhắn cho trợ lý</label><textarea ref={input} id="checkinn-chat-input" value={draft} onChange={e=>{draftVersion.current++;setDraft(e.target.value);}} maxLength={4096} rows={2} placeholder="Bạn muốn nghỉ ở đâu?" className="min-w-0 flex-1 resize-none rounded-xl border border-[#DDDFE3] p-2 focus:outline-[#0057FF]" onKeyDown={e=>{if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing){e.preventDefault();void send();}}}/>
          <button type="submit" aria-label="Gửi tin nhắn" disabled={!composable || state.needsReload || state.denied || !draft.trim() || new TextEncoder().encode(draft).length>4096} className="rounded-xl bg-[#0057FF] p-3 text-white disabled:opacity-40"><Send size={18}/></button>
        </form>
        {new TextEncoder().encode(draft).length>4096 && <p role="alert">Tin nhắn vượt quá 4096 byte. Hãy rút ngắn nội dung.</p>}
      </div>
    </section>}
  </div>;
}
export default function AgentChat() {
  const {user,isLoading}=useAuth();
  const signedOut=!isLoading && user?.role!=='CUSTOMER';
  // Sign-out (including a failed refresh that signs out): the saved conversation ID goes with the session.
  useEffect(()=>{if(signedOut) forgetConversation(tabStorage());},[signedOut]);
  if(isLoading || user?.role!=='CUSTOMER') return null;
  // Token changes also remount: no state, references or pending responses cross identities; the saved ID is reopened.
  return <Chat key={`${user.userId}:${user.token}`} token={user.token} subject={user.userId}/>;
}
