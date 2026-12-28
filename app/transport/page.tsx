'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Bus, Search } from 'lucide-react';
import { transportApi } from '@/lib/api/transport';
import { fromToday, isPastDay } from '@/lib/booking/bookable-date';
import { vietnamToday } from '@/lib/booking/stay-lifecycle';
import { formatVnd } from '@/lib/api/travel-request';
import type { BusDeparture, Page } from '@/types/travel';
import CityPicker, { type PickedCity } from '@/components/travel/CityPicker';
import TravelShell, { ErrorNote, StateMessage, card, errorText, formatTime, inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

function picked(id: string | null, name: string | null): PickedCity | null {
  return id && name ? { id, name } : null;
}

function TransportSearch() {
  const router = useRouter();
  const params = useSearchParams();
  const [origin, setOrigin] = useState(picked(params.get('from'), params.get('fromName')));
  const [destination, setDestination] = useState(picked(params.get('to'), params.get('toName')));
  const [date, setDate] = useState(fromToday(params.get('date')));
  const page = Math.max(0, Number(params.get('page') ?? 0) || 0);
  const from = params.get('from'), to = params.get('to'), day = params.get('date') ? fromToday(params.get('date')) : null;
  const requestKey = from && to && day ? `${from}|${to}|${day}|${page}` : null;
  const [loaded, setLoaded] = useState<{ key: string; result: Page<BusDeparture> | null; error: string | null } | null>(null);
  const loading = requestKey !== null && loaded?.key !== requestKey;
  const result = loading ? null : loaded?.result ?? null;
  const error = loading ? null : loaded?.error ?? null;

  useEffect(() => {
    if (!requestKey || !from || !to || !day) return;
    transportApi.search({ originCityId: from, destinationCityId: to, date: day, page, size: 10 })
      .then(found => setLoaded({ key: requestKey, result: found, error: null }))
      .catch(e => setLoaded({ key: requestKey, result: null, error: errorText(e) }));
  }, [requestKey, from, to, day, page]);

  function go(nextPage = 0) {
    if (!origin || !destination || !date || isPastDay(date)) return;
    const search = new URLSearchParams({ from: origin.id, fromName: origin.name, to: destination.id, toName: destination.name, date });
    if (nextPage) search.set('page', String(nextPage));
    router.push(`/transport?${search}`);
  }

  const swap = () => { setOrigin(destination); setDestination(origin); };
  const pages = result ? Math.ceil(result.totalItems / result.size) : 0;

  return (
    <TravelShell>
      <h1 className="flex items-center gap-2 text-2xl font-semibold"><Bus className="h-6 w-6 text-[#0057FF]" />Vé xe khách liên tỉnh</h1>
      <p className="mt-1 text-sm text-[#656F81]">Tìm chuyến theo điểm đi, điểm đến và ngày khởi hành. Bạn chọn ghế cụ thể và thanh toán cùng gói chuyến đi.</p>

      <form className={`${card} mt-5 grid gap-3 md:grid-cols-[1fr_auto_1fr_10rem_auto] md:items-end`} onSubmit={e => { e.preventDefault(); go(); }}>
        <CityPicker label="Điểm đi" value={origin} onChange={setOrigin} />
        <button type="button" onClick={swap} className={`${secondaryButton} h-[38px]`} aria-label="Đổi chiều"><ArrowRight className="h-4 w-4" /></button>
        <CityPicker label="Điểm đến" value={destination} onChange={setDestination} />
        <div>
          <label htmlFor="transport-date" className="mb-1 block text-sm font-medium text-[#383E48]">Ngày đi</label>
          <input id="transport-date" type="date" min={vietnamToday()} value={date} onChange={e => setDate(e.target.value)} className={inputClass} />
        </div>
        <button type="submit" className={`${primaryButton} h-[38px]`} disabled={!origin || !destination || !date || origin.id === destination.id}>
          <Search className="h-4 w-4" />Tìm chuyến
        </button>
      </form>

      <div className="mt-6 space-y-3">
        <ErrorNote message={error} />
        {loading && <p className="text-sm text-[#656F81]">Đang tìm chuyến…</p>}
        {!loading && result && result.items.length === 0 && (
          <StateMessage title="Chưa có chuyến phù hợp" detail="Thử chọn ngày khác hoặc tuyến khác." />
        )}
        {!loading && result?.items.map(d => (
          <Link key={d.id} href={`/transport/departures/${d.id}`} className={`${card} flex flex-wrap items-center justify-between gap-4 transition-colors hover:border-[#0057FF]`}>
            <div>
              <p className="text-xs font-semibold uppercase text-[#656F81]">{d.operatorName ?? 'Nhà xe'} · {d.layoutName}</p>
              <p className="mt-1 text-lg font-semibold">{formatTime(d.departureAt)} <span className="text-[#656F81]">→</span> {formatTime(d.arrivalAt)}</p>
              <p className="text-sm text-[#656F81]">{d.originCityName} – {d.destinationCityName}</p>
            </div>
            <div className="text-right">
              <p className="text-lg font-semibold text-[#0057FF]">{formatVnd(d.seatPrice)}</p>
              <p className={`text-sm ${d.availableSeats > 0 ? 'text-[#1E7B3A]' : 'text-[#B42318]'}`}>
                {d.availableSeats > 0 ? `Còn ${d.availableSeats}/${d.seatCapacity} chỗ` : 'Hết chỗ'}
              </p>
            </div>
          </Link>
        ))}
        {pages > 1 && (
          <nav className="flex justify-center gap-2" aria-label="Phân trang">
            <button className={secondaryButton} disabled={page === 0} onClick={() => go(page - 1)}>Trước</button>
            <span className="self-center text-sm text-[#656F81]">Trang {page + 1}/{pages}</span>
            <button className={secondaryButton} disabled={page + 1 >= pages} onClick={() => go(page + 1)}>Sau</button>
          </nav>
        )}
      </div>
    </TravelShell>
  );
}

export default function TransportPage() {
  return <Suspense><TransportSearch /></Suspense>;
}
