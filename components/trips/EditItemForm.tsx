'use client';

import { useState } from 'react';
import { ErrorNote, formatDate, inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';
import { PAST_DATE_MESSAGE, fromToday, isPastDay } from '@/lib/booking/bookable-date';
import { addDays } from '@/lib/trips/flow';
import type { HotelStaySelection, TripDay, TripItem, TripItemUpdate } from '@/types/trip';

const label = 'text-xs text-[#656F81]';
const field = `${inputClass} mt-0.5 text-[#1F2226]`;
const COUNTS = [['quantity', 'Phòng', 1], ['adults', 'Người lớn', 1], ['children', 'Trẻ em', 0]] as const;

/** onSave resolves to an error text, or null when it worked. */
export default function EditItemForm({ item, days, onSave, onClose }: {
  item: TripItem; days: TripDay[]; onSave: (update: TripItemUpdate) => Promise<string | null>; onClose: () => void;
}) {
  const [title, setTitle] = useState(item.title ?? '');
  const [note, setNote] = useState(item.note ?? '');
  const [start, setStart] = useState(item.plannedStart ?? '');
  const [end, setEnd] = useState(item.plannedEnd ?? '');
  const [dayId, setDayId] = useState(item.dayId);
  const [stay, setStay] = useState<HotelStaySelection | null>(item.type === 'HOTEL_STAY' && item.activeOrderId === null ? item.selection : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // An unchanged stay that is already past must not block edits to the rest of the item.
  const plannedCheckIn = item.type === 'HOTEL_STAY' ? item.selection.checkInDate : null;
  const firstCheckIn = isPastDay(plannedCheckIn) ? plannedCheckIn! : fromToday(days[0].date);
  const hasTimes = item.type === 'PLACE' && (start !== '' || end !== '');
  const cannotClear = item.type === 'PLACE' && !!item.plannedStart && start === '' && end === '';
  const problem = hasTimes && !(start !== '' && end > start) ? 'Giờ kết thúc phải sau giờ bắt đầu.'
    : cannotClear ? 'Hãy nhập cả giờ bắt đầu và giờ kết thúc.'
      : stay && !(stay.checkInDate !== '' && stay.checkOutDate > stay.checkInDate) ? 'Ngày trả phòng phải sau ngày nhận phòng.'
        : stay && stay.checkInDate !== plannedCheckIn && isPastDay(stay.checkInDate) ? PAST_DATE_MESSAGE
          : item.type === 'NOTE' && note.trim() === '' ? 'Ghi chú không được để trống.' : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (problem || busy) return;
    setBusy(true);
    setError(null);
    const failure = await onSave({
      version: item.version, title: title.trim(), note: note.trim(),
      ...(dayId !== item.dayId ? { dayId } : {}), ...(hasTimes ? { plannedStart: start, plannedEnd: end } : {}), ...(stay ? { selection: stay } : {}),
    });
    if (failure) { setError(failure); setBusy(false); } else onClose();
  }

  return (
    <form className="mt-3 w-full space-y-3 rounded-xl bg-[#F8FAFF] p-3" aria-label="Sửa mục" onSubmit={submit}>
      <div className="grid grid-cols-2 gap-3">
        <label className={`${label} col-span-2 sm:col-span-1`}>Ngày
          <select className={field} value={dayId} onChange={e => setDayId(e.target.value)}>
            {days.map(day => <option key={day.id} value={day.id}>Ngày {day.dayIndex + 1} · {formatDate(day.date)}</option>)}
          </select>
        </label>
        {(item.type === 'PLACE' || item.type === 'NOTE') && (
          <label className={`${label} col-span-2 sm:col-span-1`}>Tên hiển thị
            <input className={field} maxLength={200} value={title} placeholder={item.type === 'PLACE' ? item.display.name : 'Ghi chú'} onChange={e => setTitle(e.target.value)} />
          </label>
        )}
        {item.type === 'PLACE' && <>
          <label className={label}>Bắt đầu<input type="time" className={field} value={start} onChange={e => setStart(e.target.value)} /></label>
          <label className={label}>Kết thúc<input type="time" className={field} value={end} onChange={e => setEnd(e.target.value)} /></label>
        </>}
        {stay && <>
          <label className={label}>Nhận phòng<input type="date" className={field} min={firstCheckIn} max={days[days.length - 1].date} value={stay.checkInDate} onChange={e => setStay({ ...stay, checkInDate: e.target.value })} /></label>
          <label className={label}>Trả phòng<input type="date" className={field} min={stay.checkInDate || firstCheckIn} max={addDays(days[days.length - 1].date, 1)} value={stay.checkOutDate} onChange={e => setStay({ ...stay, checkOutDate: e.target.value })} /></label>
          {COUNTS.map(([key, text, min]) => (
            <label key={key} className={label}>{text}<input type="number" min={min} max={20} className={field} value={stay[key]}
              onChange={e => setStay({ ...stay, [key]: Math.min(20, Math.max(min, Math.trunc(Number(e.target.value)) || min)) })} /></label>
          ))}
        </>}
        <label className={`${label} col-span-2`}>Ghi chú<textarea className={field} rows={2} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></label>
      </div>
      {problem && <p className="text-xs text-[#B42318]">{problem}</p>}
      <ErrorNote message={error} />
      <div className="flex gap-2">
        <button type="submit" className={primaryButton} disabled={busy || problem !== null}>Lưu mục</button>
        <button type="button" className={secondaryButton} disabled={busy} onClick={onClose}>Đóng</button>
      </div>
    </form>
  );
}
