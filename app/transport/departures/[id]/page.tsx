'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Clock } from 'lucide-react';
import { transportApi } from '@/lib/api/transport';
import { formatVnd } from '@/lib/api/travel-request';
import type { BusDeparture, SeatMap } from '@/types/travel';
import ReviewList from '@/components/travel/ReviewList';
import SeatMapView from '@/components/travel/SeatMapView';
import TravelShell, { ErrorNote, StateMessage, card, errorText, formatDateTime, secondaryButton } from '@/components/travel/TravelShell';

const POLICY_TEXT: Record<string, string> = {
  BUS_STANDARD: 'Hoàn 100% khi hủy trước giờ khởi hành từ 24 giờ, 50% khi hủy trước từ 4 giờ, sau đó không hoàn tiền.',
};

export default function DeparturePage() {
  const { id } = useParams<{ id: string }>();
  const [departure, setDeparture] = useState<BusDeparture | null>(null);
  const [map, setMap] = useState<SeatMap | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    Promise.all([transportApi.departure(id), transportApi.seatMap(id)])
      .then(([d, m]) => { setDeparture(d); setMap(m); })
      .catch(e => (e?.code === 'NOT_FOUND' ? setMissing(true) : setError(errorText(e))));
  }, [id]);

  const toggle = (code: string) =>
    setSelected(current => current.includes(code) ? current.filter(c => c !== code) : [...current, code]);

  const routeId = departure?.routeId;
  const loadReviews = useCallback((page: number) => transportApi.reviews.list(routeId ?? '', { page }), [routeId]);

  if (missing) {
    return <TravelShell><StateMessage title="Chuyến không còn mở bán" detail="Chuyến có thể đã khởi hành, bị hủy hoặc chưa được công bố."
      action={<Link href="/transport" className={secondaryButton}>Tìm chuyến khác</Link>} /></TravelShell>;
  }

  return (
    <TravelShell>
      <Link href="/transport" className="inline-flex items-center gap-1 text-sm text-[#0057FF]"><ArrowLeft className="h-4 w-4" />Tìm chuyến khác</Link>
      <ErrorNote message={error} />
      {departure && map && (
        <div className="mt-4 grid gap-5 md:grid-cols-[1fr_18rem]">
          <section className={card}>
            <p className="text-xs font-semibold uppercase text-[#656F81]">{departure.operatorName ?? 'Nhà xe'} · {departure.layoutName}</p>
            <h1 className="mt-1 text-2xl font-semibold">{departure.originCityName} – {departure.destinationCityName}</h1>
            <p className="mt-1 flex items-center gap-1 text-sm text-[#656F81]"><Clock className="h-4 w-4" />
              {formatDateTime(departure.departureAt)} → {formatDateTime(departure.arrivalAt)}
            </p>
            <h2 className="mb-3 mt-6 text-base font-semibold">Chọn ghế</h2>
            <SeatMapView map={map} selected={selected} onToggle={toggle} />
          </section>
          <aside className={`${card} h-fit space-y-3`}>
            <p className="text-sm text-[#656F81]">Giá mỗi ghế</p>
            <p className="text-2xl font-semibold text-[#0057FF]">{formatVnd(departure.seatPrice)}</p>
            <p className="text-sm">Đã chọn: <strong>{selected.length ? selected.join(', ') : 'chưa có'}</strong></p>
            <p className="text-sm">Tạm tính: <strong>{formatVnd(departure.seatPrice * selected.length)}</strong></p>
            <p className="rounded-xl bg-[#F1F5FF] px-3 py-2 text-xs text-[#2B3037]">
              Ghế được giữ khi bạn đặt gói chuyến đi. Việc chọn ở đây chưa giữ chỗ.
            </p>
            <p className="text-xs text-[#656F81]">{POLICY_TEXT[departure.policyCode] ?? 'Chính sách hủy theo quy định của nhà xe.'}</p>
          </aside>
        </div>
      )}
      {departure && map && <div className="mt-5"><ReviewList load={loadReviews} title="Đánh giá về tuyến này" /></div>}
    </TravelShell>
  );
}
