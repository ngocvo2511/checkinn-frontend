'use client';

import { useEffect, useState } from 'react';
import { userApi } from '@/lib/api/users';
import type { OrderContact } from '@/types/order';
import { ErrorNote, inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

export const PHONE_PATTERN = /^\+?[0-9]{7,15}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function contactErrors(contact: OrderContact): Partial<Record<keyof OrderContact, string>> {
  const errors: Partial<Record<keyof OrderContact, string>> = {};
  if (!contact.fullName.trim() || contact.fullName.trim().length > 255) errors.fullName = 'Nhập họ tên (tối đa 255 ký tự).';
  if (!EMAIL_PATTERN.test(contact.email.trim()) || contact.email.trim().length > 255) errors.email = 'Email chưa hợp lệ.';
  if (!PHONE_PATTERN.test(contact.phone.trim())) errors.phone = 'Số điện thoại gồm 7 đến 15 chữ số, có thể bắt đầu bằng +.';
  return errors;
}

export default function CheckoutPanel({ token, fullName, email, count, busy, error, onSubmit, onCancel }: {
  token: string;
  fullName: string;
  email: string;
  count: number;
  busy: boolean;
  error: string | null;
  onSubmit: (contact: OrderContact) => void;
  onCancel: () => void;
}) {
  const [contact, setContact] = useState<OrderContact>({ fullName, email, phone: '' });
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    let current = true;
    userApi.getOwnProfile(token).then(profile => {
      if (current && profile.phone) setContact(c => (c.phone ? c : { ...c, phone: profile.phone!.replace(/[\s.-]/g, '') }));
    }).catch(() => { /* Prefill is a convenience; the guest can type the number. */ });
    return () => { current = false; };
  }, [token]);

  const errors = contactErrors(contact);
  const set = (key: keyof OrderContact) => (e: React.ChangeEvent<HTMLInputElement>) => setContact(c => ({ ...c, [key]: e.target.value }));
  const field = (key: keyof OrderContact, text: string, type = 'text') => (
    <div>
      <label htmlFor={`contact-${key}`} className="mb-1 block text-sm font-medium">{text}</label>
      <input id={`contact-${key}`} type={type} className={inputClass} value={contact[key]} onChange={set(key)} disabled={busy}
        aria-invalid={touched && !!errors[key]} />
      {touched && errors[key] && <p role="alert" className="mt-1 text-xs text-[#B42318]">{errors[key]}</p>}
    </div>
  );

  return (
    <form className="space-y-4 rounded-2xl border border-[#0057FF] bg-white p-5"
      onSubmit={e => { e.preventDefault(); setTouched(true); if (Object.keys(errors).length === 0) onSubmit({ fullName: contact.fullName.trim(), email: contact.email.trim(), phone: contact.phone.trim() }); }}>
      <h2 className="text-base font-semibold">Thông tin liên hệ cho {count} dịch vụ đã chọn</h2>
      <p className="text-sm text-[#656F81]">Thông tin này được gửi cho nhà cung cấp và dùng để gửi email xác nhận.</p>
      {field('fullName', 'Họ và tên')}
      {field('email', 'Email', 'email')}
      {field('phone', 'Số điện thoại', 'tel')}
      <ErrorNote message={error} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primaryButton} disabled={busy}>{busy ? 'Đang giữ chỗ…' : 'Giữ chỗ và thanh toán'}</button>
        <button type="button" className={secondaryButton} onClick={onCancel} disabled={busy}>Quay lại</button>
      </div>
    </form>
  );
}
