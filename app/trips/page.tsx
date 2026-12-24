'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, MapPinned, Plus, Sparkles } from 'lucide-react';
import { tripApi } from '@/lib/api/trips';
import type { TripSummary } from '@/types/trip';
import RequireLogin from '@/components/trips/RequireLogin';
import { ErrorNote, StateMessage, card, errorText, formatDate, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

function TripList({ token }: { token: string }) {
  const [trips, setTrips] = useState<TripSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    tripApi.list(token).then(page => setTrips(page.items)).catch(e => setError(errorText(e)));
  }, [token]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><MapPinned className="h-6 w-6 text-[#0057FF]" />Chuyến đi của tôi</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/trips/plan" className={secondaryButton}><Sparkles className="h-4 w-4" />Gợi ý lịch trình</Link>
          <Link href="/trips/new" className={primaryButton}><Plus className="h-4 w-4" />Tạo chuyến đi</Link>
        </div>
      </div>
      <div className="mt-5 space-y-3">
        <ErrorNote message={error} />
        {!trips && !error && <p className="text-sm text-[#656F81]">Đang tải chuyến đi…</p>}
        {trips?.length === 0 && (
          <StateMessage title="Bạn chưa có chuyến đi nào" detail="Tạo lịch trình theo ngày rồi đặt khách sạn, xe khách và tour trong một lần thanh toán."
            action={<Link href="/trips/new" className={primaryButton}>Tạo chuyến đi đầu tiên</Link>} />
        )}
        {trips?.map(trip => (
          <Link key={trip.id} href={`/trips/${trip.id}`} className={`${card} flex flex-wrap items-center justify-between gap-3 transition-colors hover:border-[#0057FF]`}>
            <div>
              <p className="text-lg font-semibold">{trip.title}</p>
              <p className="text-sm text-[#656F81]">{trip.destination}</p>
              <p className="mt-1 flex items-center gap-1 text-sm text-[#656F81]"><CalendarDays className="h-4 w-4" />
                {formatDate(trip.startDate)} – {formatDate(trip.endDate)} · {trip.dayCount} ngày</p>
            </div>
            <p className="text-sm text-[#383E48]">{trip.itemCount} mục · {trip.sellableItemCount} dịch vụ có thể đặt</p>
          </Link>
        ))}
      </div>
    </>
  );
}

export default function TripsPage() {
  return <RequireLogin>{({ token }) => <TripList token={token} />}</RequireLogin>;
}
