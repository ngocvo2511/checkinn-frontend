'use client';

import { useId, useRef, useState } from 'react';
import { sanitizePhoneInput, toE164Phone } from '@/lib/booking/contact-phone';
import { validateEmail, validateName, validatePhone } from '@/lib/booking/contact-validation';
import type { AgentBookingWrite, BookingContact, CreateBookingConfirmation } from '@/lib/api/agent';

const civilDay = (v: string) => { const [y,m,d]=v.split('-'); return `${d}/${m}/${y}`; };
const money = (v: number) => new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND'}).format(v);
const time = (v: string) => new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v));
const rules = { name: validateName, phone: validatePhone, email: validateEmail };
const fields = [
  { key:'name', label:'Họ tên (không dấu)', type:'text', autoComplete:'name' },
  { key:'phone', label:'Điện thoại di động', type:'tel', autoComplete:'tel' },
  { key:'email', label:'Email', type:'email', autoComplete:'email' },
] as const;
type Field = keyof BookingContact;

/** The contact and consent belong to the chat (memory only), so a card issued again keeps what the guest typed. */
export interface BookingFormState { contact: BookingContact; accepted: boolean; change: (field: Field, value: string) => void; accept: (value: boolean) => void }

/** Server-issued booking card. `form` is null on a card that is no longer the live one: it then only shows the facts. */
export default function AgentBookingForm({card,form,active,confirm}:{card:AgentBookingWrite;form:BookingFormState|null;active:boolean;confirm:(c:CreateBookingConfirmation)=>void}) {
  const b=card.booking;
  return <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm" data-testid="agent-create-card">
    <p className="font-semibold">Đặt phòng: {card.hotelName}</p>
    <p>{card.roomName} · {b.rooms} phòng</p>
    <p>Ngày lưu trú: {civilDay(card.checkIn)} → {civilDay(card.checkOut)} ({b.nights} đêm)</p>
    <p>{b.adults} người lớn{b.children ? `, ${b.children} trẻ em` : ''}</p>
    <p>{money(b.unitPrice)} / phòng / đêm</p>
    <p className="font-semibold text-[#0057FF]">Tổng tiền: {money(b.totalAmount)}</p>
    {b.existingBooking==='OVERLAP' && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-amber-900">Bạn đã có một đơn ở khách sạn này trong những ngày đó.</p>}
    {b.existingBooking==='NOT_CHECKED' && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-amber-900">Mình chưa kiểm tra được bạn đã có đơn nào ở khách sạn này trong những ngày đó hay chưa.</p>}
    <div className="mt-2 space-y-1 text-xs text-slate-700">
      <p>Nếu đã trả qua VNPay, miễn phí hủy trước giờ nhận phòng ít nhất {b.freeCancellationHours} giờ. Giờ nhận phòng: {b.checkInTime} ({b.timeZone}).</p>
      <p>Trong hạn {b.freeCancellationHours} giờ hoặc đã nhận phòng, vui lòng liên hệ hỗ trợ.</p>
      <p>Cần dùng điểm, yêu cầu đặc biệt, đặt hộ người khác hoặc nhiều loại phòng? Bạn dùng nút &quot;Đặt phòng này&quot; ở thẻ phòng trống.</p>
    </div>
    {form && <ContactForm card={card} form={form} active={active} confirm={confirm}/>}
  </div>;
}
function ContactForm({card,form,active,confirm}:{card:AgentBookingWrite;form:BookingFormState;active:boolean;confirm:(c:CreateBookingConfirmation)=>void}) {
  const uid=useId();
  const [touched,setTouched]=useState<Partial<Record<Field|'consent',boolean>>>({});
  const element=useRef<HTMLFormElement>(null);
  const {contact,accepted}=form;
  const error=(field:Field)=>touched[field] ? rules[field](contact[field]) : '';
  const submit=()=>{
    const invalid=fields.find(f=>rules[f.key](contact[f.key]));
    setTouched({name:true,phone:true,email:true,consent:true});
    if(invalid || !accepted) { element.current?.querySelector<HTMLInputElement>(`[name="${invalid?.key ?? 'consent'}"]`)?.focus(); return; }
    confirm({confirmationType:'CREATE_BOOKING',confirmationId:card.confirmationId,acceptedCancellationPolicyVersion:card.booking.cancellationPolicyVersion,
      contact:{name:contact.name.trim(),email:contact.email.trim(),phone:toE164Phone(contact.phone)!}});
  };
  return <form ref={element} noValidate aria-label="Thông tin liên hệ đặt phòng" className="mt-3 space-y-2 border-t border-blue-200 pt-3" onSubmit={e=>{e.preventDefault();if(active) submit();}}>
    {fields.map(f=><div key={f.key}>
      <label htmlFor={`${uid}${f.key}`} className="block text-xs font-medium">{f.label}</label>
      <input id={`${uid}${f.key}`} name={f.key} type={f.type} autoComplete={f.autoComplete} maxLength={255} required disabled={!active} value={contact[f.key]}
        aria-invalid={!!error(f.key)} aria-describedby={error(f.key) ? `${uid}${f.key}-error` : undefined}
        onChange={e=>form.change(f.key,f.key==='phone' ? sanitizePhoneInput(e.target.value) : e.target.value)} onBlur={()=>setTouched(t=>({...t,[f.key]:true}))}
        className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-base focus:outline-[#0057FF] disabled:opacity-60 sm:text-sm ${error(f.key) ? 'border-red-500' : 'border-[#DDDFE3]'}`}/>
      {error(f.key) && <p id={`${uid}${f.key}-error`} role="alert" className="mt-1 text-xs text-red-700">{error(f.key)}</p>}
    </div>)}
    <label className="flex items-start gap-2 py-1"><input type="checkbox" name="consent" checked={accepted} disabled={!active} onChange={e=>form.accept(e.target.checked)}
      aria-invalid={!!touched.consent && !accepted} aria-describedby={touched.consent && !accepted ? `${uid}consent-error` : undefined} className="mt-0.5 h-5 w-5 shrink-0"/>
      <span>Tôi đã đọc và đồng ý chính sách hủy/hoàn tiền.</span></label>
    {touched.consent && !accepted && <p id={`${uid}consent-error`} role="alert" className="text-xs text-red-700">Vui lòng đọc và đồng ý chính sách hủy/hoàn tiền trước khi đặt phòng.</p>}
    <button type="submit" disabled={!active} className="w-full rounded-lg bg-[#0057FF] px-3 py-2.5 font-medium text-white disabled:opacity-40">Xác nhận đặt phòng</button>
    <p className="text-xs text-slate-700">Bấm xác nhận sẽ tạo đơn và giữ phòng. Bạn chọn cách thanh toán ở bước sau.</p>
    <p className="text-xs text-slate-600">Thẻ hết hạn lúc {time(card.expiresAt)}.</p>
  </form>;
}
