'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Check, X } from 'lucide-react';
import { tourApi } from '@/lib/api/tours';
import { formatVnd } from '@/lib/api/travel-request';
import type { PublicTour } from '@/types/travel';
import ReviewList from '@/components/travel/ReviewList';
import TravelShell, { ErrorNote, StateMessage, card, errorText, formatDate, secondaryButton } from '@/components/travel/TravelShell';

const POLICY_TEXT: Record<string, string> = {
  TOUR_FLEX: 'Linh hoạt: hoàn 100% khi hủy trước ngày khởi hành từ 7 ngày, 50% từ 2 ngày, sau đó không hoàn tiền.',
  TOUR_STRICT: 'Nghiêm ngặt: hoàn 100% khi hủy trước ngày khởi hành từ 14 ngày, sau đó không hoàn tiền.',
};

export default function TourPage() {
  const { id } = useParams<{ id: string }>();
  const [tour, setTour] = useState<PublicTour | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    tourApi.tour(id).then(setTour).catch(e => (e?.code === 'NOT_FOUND' ? setMissing(true) : setError(errorText(e))));
  }, [id]);

  const loadReviews = useCallback((page: number) => tourApi.reviews.list(id, { page }), [id]);

  if (missing) {
    return <TravelShell><StateMessage title="Tour không còn mở bán" detail="Tour có thể đã ngừng hoạt động hoặc chưa được công bố."
      action={<Link href="/tours" className={secondaryButton}>Xem tour khác</Link>} /></TravelShell>;
  }

  return (
    <TravelShell wide>
      <Link href="/tours" className="inline-flex items-center gap-1 text-sm text-[#0057FF]"><ArrowLeft className="h-4 w-4" />Tour khác</Link>
      <ErrorNote message={error} />
      {tour && (
        <div className="mt-4 space-y-5">
          {tour.imageUrls.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-3">
              {tour.imageUrls.slice(0, 3).map(url => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={url} src={url} alt="" className="h-48 w-full rounded-2xl object-cover" />
              ))}
            </div>
          )}
          <section className={card}>
            <p className="text-xs font-semibold uppercase text-[#656F81]">{tour.destinationCityName} · {tour.durationDays} ngày{tour.operatorName ? ` · ${tour.operatorName}` : ''}</p>
            <h1 className="mt-1 text-2xl font-semibold">{tour.title}</h1>
            {tour.description && <p className="mt-3 whitespace-pre-line text-sm text-[#383E48]">{tour.description}</p>}
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <ul className="space-y-1 text-sm">
                <li className="font-semibold">Bao gồm</li>
                {tour.includedItems.map(item => <li key={item} className="flex gap-2"><Check className="h-4 w-4 text-[#1E7B3A]" />{item}</li>)}
              </ul>
              <ul className="space-y-1 text-sm">
                <li className="font-semibold">Không bao gồm</li>
                {tour.excludedItems.map(item => <li key={item} className="flex gap-2"><X className="h-4 w-4 text-[#B42318]" />{item}</li>)}
              </ul>
            </div>
            <p className="mt-4 text-xs text-[#656F81]">{POLICY_TEXT[tour.policyCode] ?? 'Chính sách hủy theo quy định của đơn vị tổ chức.'}</p>
          </section>

          <section className={card}>
            <h2 className="text-base font-semibold">Lịch khởi hành</h2>
            {tour.departures.length === 0 && <p className="mt-2 text-sm text-[#656F81]">Hiện chưa có lịch khởi hành mở bán.</p>}
            <ul className="mt-3 divide-y divide-[#EEF0F2]">
              {tour.departures.map(d => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold">{formatDate(d.startDate)}</p>
                    <p className="text-xs text-[#656F81]">
                      Nhận khách đến hết {formatDate(d.cutoffDate)} · tối thiểu {d.minGroupSize} khách
                      {d.guaranteed && <span className="ml-1 font-semibold text-[#1E7B3A]">· Chắc chắn khởi hành</span>}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-[#0057FF]">{formatVnd(d.price)}</p>
                    <p className={`text-xs ${d.availableSlots > 0 ? 'text-[#1E7B3A]' : 'text-[#B42318]'}`}>
                      {d.availableSlots > 0 ? `Còn ${d.availableSlots}/${d.capacity} chỗ` : 'Hết chỗ'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-3 rounded-xl bg-[#F1F5FF] px-3 py-2 text-xs text-[#2B3037]">
              Nếu không đủ số khách tối thiểu khi hết hạn nhận khách, tour được hủy và bạn được hoàn tiền đầy đủ.
            </p>
          </section>
          <ReviewList load={loadReviews} />
        </div>
      )}
    </TravelShell>
  );
}
