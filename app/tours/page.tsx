'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Compass, Search } from 'lucide-react';
import { tourApi } from '@/lib/api/tours';
import { fromToday, isPastDay } from '@/lib/booking/bookable-date';
import { vietnamToday } from '@/lib/booking/stay-lifecycle';
import { formatVnd } from '@/lib/api/travel-request';
import type { Page, TourSummary } from '@/types/travel';
import CityPicker, { type PickedCity } from '@/components/travel/CityPicker';
import TravelShell, { ErrorNote, StateMessage, card, errorText, formatDate, inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

function TourSearch() {
  const router = useRouter();
  const params = useSearchParams();
  const cityId = params.get('city'), cityName = params.get('cityName');
  const [city, setCity] = useState<PickedCity | null>(cityId && cityName ? { id: cityId, name: cityName } : null);
  const today = vietnamToday();
  const qFrom = params.get('from') ? fromToday(params.get('from')) : undefined;
  const qTo = isPastDay(params.get('to')) ? undefined : params.get('to') ?? undefined;
  const [from, setFrom] = useState(qFrom ?? '');
  const [to, setTo] = useState(qTo ?? '');
  const page = Math.max(0, Number(params.get('page') ?? 0) || 0);
  const requestKey = cityId ? `${cityId}|${qFrom ?? ''}|${qTo ?? ''}|${page}` : null;
  const [loaded, setLoaded] = useState<{ key: string; result: Page<TourSummary> | null; error: string | null } | null>(null);
  const loading = requestKey !== null && loaded?.key !== requestKey;
  const result = loading ? null : loaded?.result ?? null;
  const error = loading ? null : loaded?.error ?? null;

  useEffect(() => {
    if (!requestKey || !cityId) return;
    tourApi.search({ destinationCityId: cityId, from: qFrom, to: qTo, page, size: 12 })
      .then(found => setLoaded({ key: requestKey, result: found, error: null }))
      .catch(e => setLoaded({ key: requestKey, result: null, error: errorText(e) }));
  }, [requestKey, cityId, qFrom, qTo, page]);

  function go(nextPage = 0) {
    if (!city || isPastDay(from) || isPastDay(to)) return;
    const search = new URLSearchParams({ city: city.id, cityName: city.name });
    if (from) search.set('from', from);
    if (to) search.set('to', to);
    if (nextPage) search.set('page', String(nextPage));
    router.push(`/tours?${search}`);
  }

  const pages = result ? Math.ceil(result.totalItems / result.size) : 0;

  return (
    <TravelShell wide>
      <h1 className="flex items-center gap-2 text-2xl font-semibold"><Compass className="h-6 w-6 text-[#0057FF]" />Tour và trải nghiệm</h1>
      <p className="mt-1 text-sm text-[#656F81]">Tour do các đơn vị lữ hành địa phương tổ chức, đã được Checkinn duyệt.</p>

      <form className={`${card} mt-5 grid gap-3 md:grid-cols-[1fr_10rem_10rem_auto] md:items-end`} onSubmit={e => { e.preventDefault(); go(); }}>
        <CityPicker label="Điểm đến" value={city} onChange={setCity} />
        <div>
          <label htmlFor="tour-from" className="mb-1 block text-sm font-medium text-[#383E48]">Từ ngày</label>
          <input id="tour-from" type="date" min={today} value={from} onChange={e => setFrom(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="tour-to" className="mb-1 block text-sm font-medium text-[#383E48]">Đến ngày</label>
          <input id="tour-to" type="date" value={to} min={from || today} onChange={e => setTo(e.target.value)} className={inputClass} />
        </div>
        <button type="submit" className={`${primaryButton} h-[38px]`} disabled={!city}><Search className="h-4 w-4" />Tìm tour</button>
      </form>

      <div className="mt-6">
        <ErrorNote message={error} />
        {loading && <p className="text-sm text-[#656F81]">Đang tìm tour…</p>}
        {!loading && result && result.items.length === 0 && (
          <StateMessage title="Chưa có tour phù hợp" detail="Thử đổi khoảng ngày hoặc chọn điểm đến khác." />
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {!loading && result?.items.map(t => (
            <Link key={t.id} href={`/tours/${t.id}`} className="overflow-hidden rounded-2xl border border-[#DDDFE3] bg-white transition-colors hover:border-[#0057FF]">
              {t.coverImageUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={t.coverImageUrl} alt="" className="h-40 w-full object-cover" />
                : <div className="flex h-40 items-center justify-center bg-[#F1F5FF]"><Compass className="h-8 w-8 text-[#B8C7E8]" /></div>}
              <div className="space-y-1 p-4">
                <p className="text-xs font-semibold uppercase text-[#656F81]">{t.destinationCityName} · {t.durationDays} ngày</p>
                <p className="font-semibold">{t.title}</p>
                {t.operatorName && <p className="text-xs text-[#656F81]">{t.operatorName}</p>}
                <p className="pt-1 text-sm">Từ <strong className="text-[#0057FF]">{formatVnd(t.priceFrom)}</strong>/khách</p>
                <p className="text-xs text-[#656F81]">Khởi hành: {t.nextStartDates.map(formatDate).join(', ')}</p>
              </div>
            </Link>
          ))}
        </div>
        {pages > 1 && (
          <nav className="mt-4 flex justify-center gap-2" aria-label="Phân trang">
            <button className={secondaryButton} disabled={page === 0} onClick={() => go(page - 1)}>Trước</button>
            <span className="self-center text-sm text-[#656F81]">Trang {page + 1}/{pages}</span>
            <button className={secondaryButton} disabled={page + 1 >= pages} onClick={() => go(page + 1)}>Sau</button>
          </nav>
        )}
      </div>
    </TravelShell>
  );
}

export default function ToursPage() {
  return <Suspense><TourSearch /></Suspense>;
}
