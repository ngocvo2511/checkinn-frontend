'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { tripApi } from '@/lib/api/trips';
import { PAST_DATE_MESSAGE, isPastDay } from '@/lib/booking/bookable-date';
import { vietnamToday } from '@/lib/booking/stay-lifecycle';
import { datesBetween } from '@/lib/trips/flow';
import RequireLogin from '@/components/trips/RequireLogin';
import { ErrorNote, card, errorText, inputClass, primaryButton } from '@/components/travel/TravelShell';

const MAX_DAYS = 30;

function NewTrip({ token }: { token: string }) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const days = startDate && endDate && endDate >= startDate ? datesBetween(startDate, endDate).length : 0;
  const tooLong = startDate && endDate && endDate >= startDate && days > MAX_DAYS;
  const past = isPastDay(startDate);
  const valid = title.trim() && destination.trim() && days > 0 && !tooLong && !past;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const trip = await tripApi.create(token, { title: title.trim(), destination: destination.trim(), startDate, endDate });
      router.push(`/trips/${trip.id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <>
      <Link href="/trips" className="inline-flex items-center gap-1 text-sm text-[#0057FF]"><ArrowLeft className="h-4 w-4" />Chuyến đi của tôi</Link>
      <h1 className="mt-2 text-2xl font-semibold">Tạo chuyến đi</h1>
      <p className="mt-1 text-sm text-[#656F81]">Muốn có sẵn điểm tham quan và giờ giấc? <Link href="/trips/plan" className="font-medium text-[#0057FF]">Để hệ thống gợi ý lịch trình</Link></p>
      <form onSubmit={submit} className={`${card} mt-4 space-y-4`}>
        <div>
          <label htmlFor="trip-title" className="mb-1 block text-sm font-medium">Tên chuyến đi</label>
          <input id="trip-title" className={inputClass} maxLength={200} value={title} onChange={e => setTitle(e.target.value)} placeholder="Ví dụ: Sa Pa cuối tuần" />
        </div>
        <div>
          <label htmlFor="trip-destination" className="mb-1 block text-sm font-medium">Điểm đến</label>
          <input id="trip-destination" className={inputClass} maxLength={200} value={destination} onChange={e => setDestination(e.target.value)} placeholder="Ví dụ: Lào Cai" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="trip-start" className="mb-1 block text-sm font-medium">Ngày đi</label>
            <input id="trip-start" type="date" className={inputClass} min={vietnamToday()} value={startDate}
              onChange={e => { setStartDate(e.target.value); if (endDate && endDate < e.target.value) setEndDate(e.target.value); }} />
          </div>
          <div>
            <label htmlFor="trip-end" className="mb-1 block text-sm font-medium">Ngày về</label>
            <input id="trip-end" type="date" className={inputClass} min={startDate || vietnamToday()} value={endDate} onChange={e => setEndDate(e.target.value)} />
          </div>
        </div>
        {past && <p role="alert" className="text-sm text-[#B42318]">{PAST_DATE_MESSAGE}</p>}
        {days > 0 && !tooLong && !past && <p className="text-sm text-[#656F81]">Chuyến đi gồm {days} ngày, mỗi ngày là một mục trong lịch trình.</p>}
        {tooLong && <p role="alert" className="text-sm text-[#B42318]">Chuyến đi chỉ được kéo dài tối đa {MAX_DAYS} ngày.</p>}
        <ErrorNote message={error} />
        <button type="submit" className={primaryButton} disabled={!valid || busy}>{busy ? 'Đang tạo…' : 'Tạo chuyến đi'}</button>
      </form>
    </>
  );
}

export default function NewTripPage() {
  return <RequireLogin>{({ token }) => <NewTrip token={token} />}</RequireLogin>;
}
