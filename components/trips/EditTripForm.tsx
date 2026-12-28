'use client';

import { useState } from 'react';
import { ErrorNote, card, inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';
import { PAST_DATE_MESSAGE, isPastDay } from '@/lib/booking/bookable-date';
import { vietnamToday } from '@/lib/booking/stay-lifecycle';
import { datesBetween } from '@/lib/trips/flow';
import type { TripDetail, TripInput } from '@/types/trip';

const MAX_DAYS = 30;

/** Both callbacks resolve to an error text, or null when they worked. */
export default function EditTripForm({ trip, onSave, onDelete, onClose }: {
  trip: TripDetail; onSave: (input: TripInput) => Promise<string | null>; onDelete: () => Promise<string | null>; onClose: () => void;
}) {
  const [values, setValues] = useState<TripInput>({ title: trip.title, destination: trip.destination, startDate: trip.startDate, endDate: trip.endDate });
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (field: keyof TripInput) => (e: React.ChangeEvent<HTMLInputElement>) => setValues(current => ({ ...current, [field]: e.target.value }));

  const ordered = values.startDate !== '' && values.endDate >= values.startDate;
  const tooLong = ordered && datesBetween(values.startDate, values.endDate).length > MAX_DAYS;
  // A trip that has already started keeps its own dates; only a newly chosen date has to be today or later.
  const movedToPast = (['startDate', 'endDate'] as const).some(field => values[field] !== trip[field] && isPastDay(values[field]));
  const valid = values.title.trim() !== '' && values.destination.trim() !== '' && ordered && !tooLong && !movedToPast;

  async function run(action: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    const failure = await action();
    if (failure) { setError(failure); setBusy(false); }
  }

  return (
    <form className={`${card} mt-4 space-y-4`} aria-label="Sửa chuyến đi"
      onSubmit={e => { e.preventDefault(); if (valid && !busy) void run(() => onSave({ ...values, title: values.title.trim(), destination: values.destination.trim() })); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">Tên chuyến đi<input className={`${inputClass} mt-1 font-normal`} maxLength={200} value={values.title} onChange={set('title')} /></label>
        <label className="text-sm font-medium">Điểm đến<input className={`${inputClass} mt-1 font-normal`} maxLength={200} value={values.destination} onChange={set('destination')} /></label>
        <label className="text-sm font-medium">Ngày đi<input type="date" className={`${inputClass} mt-1 font-normal`} min={isPastDay(trip.startDate) ? trip.startDate : vietnamToday()} value={values.startDate} onChange={set('startDate')} /></label>
        <label className="text-sm font-medium">Ngày về<input type="date" className={`${inputClass} mt-1 font-normal`} min={values.startDate || undefined} value={values.endDate} onChange={set('endDate')} /></label>
      </div>
      <p className="text-xs text-[#656F81]">Mỗi mục giữ nguyên ngày của nó. Muốn bỏ một ngày, hãy chuyển hoặc xóa các mục của ngày đó trước.</p>
      {movedToPast && <p role="alert" className="text-sm text-[#B42318]">{PAST_DATE_MESSAGE}</p>}
      {tooLong && <p role="alert" className="text-sm text-[#B42318]">Chuyến đi chỉ được kéo dài tối đa {MAX_DAYS} ngày.</p>}
      <ErrorNote message={error} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button type="submit" className={primaryButton} disabled={!valid || busy}>Lưu thay đổi</button>
          <button type="button" className={secondaryButton} disabled={busy} onClick={onClose}>Đóng</button>
        </div>
        {confirming ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Xóa hẳn chuyến đi này?</span>
            <button type="button" className="rounded-lg bg-[#B42318] px-3 py-2 font-medium text-white disabled:opacity-40" disabled={busy} onClick={() => run(onDelete)}>Xóa</button>
            <button type="button" className={secondaryButton} disabled={busy} onClick={() => setConfirming(false)}>Không</button>
          </div>
        ) : <button type="button" className="text-sm text-[#B42318] underline" disabled={busy} onClick={() => setConfirming(true)}>Xóa chuyến đi</button>}
      </div>
    </form>
  );
}
