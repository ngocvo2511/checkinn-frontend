'use client';

import { useCallback, useEffect, useState } from 'react';
import AdminMenu from '@/components/admin/menu/AdminMenu';
import { useAuth } from '@/hooks/useAuth';
import { transportApi } from '@/lib/api/transport';
import { tourApi } from '@/lib/api/tours';
import type { BusRoute, Tour } from '@/types/travel';
import { ErrorNote, card, errorText, inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

function ReviewActions({ onApprove, onReject }: { onApprove: () => Promise<void>; onReject: (reason: string) => Promise<void> }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (work: () => Promise<void>) => { setBusy(true); try { await work(); } finally { setBusy(false); } };
  if (rejecting) {
    return (
      <form className="mt-2 flex w-full gap-2" onSubmit={e => { e.preventDefault(); void act(() => onReject(reason.trim())); }}>
        <input value={reason} onChange={e => setReason(e.target.value)} maxLength={1000} placeholder="Lý do từ chối (đối tác sẽ thấy)" className={inputClass} required />
        <button className={primaryButton} disabled={busy || !reason.trim()}>Từ chối</button>
        <button type="button" className={secondaryButton} onClick={() => setRejecting(false)}>Thôi</button>
      </form>
    );
  }
  return (
    <div className="flex gap-2">
      <button className={primaryButton} disabled={busy} onClick={() => act(onApprove)}>Duyệt</button>
      <button className={secondaryButton} disabled={busy} onClick={() => setRejecting(true)}>Từ chối</button>
    </div>
  );
}

export default function TravelApprovalsPage() {
  const { user } = useAuth();
  const token = user?.role === 'ADMIN' ? user.token : '';
  const [routes, setRoutes] = useState<BusRoute[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    if (!token) return Promise.resolve();
    return Promise.allSettled([transportApi.admin.pendingRoutes(token), tourApi.admin.pendingTours(token)]).then(([r, t]) => {
      if (r.status === 'fulfilled') setRoutes(r.value.items);
      if (t.status === 'fulfilled') setTours(t.value.items);
      const failed = [r, t].find(x => x.status === 'rejected');
      setError(failed && failed.status === 'rejected' ? errorText(failed.reason) : null);
    });
  }, [token]);
  useEffect(() => { void reload(); }, [reload]);

  const run = async (work: () => Promise<unknown>) => {
    try { await work(); await reload(); } catch (e) { setError(errorText(e)); }
  };

  return (
    <div className="min-h-screen bg-[#F9F9F9]">
      <AdminMenu />
      <main className="ml-[280px] px-8 py-6">
        <div className="max-w-5xl space-y-5">
          <div>
            <h1 className="text-2xl font-semibold text-[#1F2226]">Duyệt tuyến xe và tour</h1>
            <p className="mt-1 text-sm text-[#656F81]">Chỉ tuyến và tour đã duyệt mới xuất hiện cho khách. Đối tác thấy lý do khi bị từ chối.</p>
          </div>
          <ErrorNote message={error} />

          <section className={card}>
            <h2 className="text-base font-semibold">Tuyến xe chờ duyệt ({routes.length})</h2>
            {routes.length === 0 && <p className="mt-2 text-sm text-[#656F81]">Không có tuyến nào chờ duyệt.</p>}
            <ul className="mt-3 divide-y divide-[#EEF0F2]">
              {routes.map(r => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold">{r.originCityName} – {r.destinationCityName}</p>
                    {r.description && <p className="text-sm text-[#656F81]">{r.description}</p>}
                  </div>
                  <ReviewActions onApprove={() => run(() => transportApi.admin.approveRoute(token, r.id))}
                    onReject={reason => run(() => transportApi.admin.rejectRoute(token, r.id, reason))} />
                </li>
              ))}
            </ul>
          </section>

          <section className={card}>
            <h2 className="text-base font-semibold">Tour chờ duyệt ({tours.length})</h2>
            {tours.length === 0 && <p className="mt-2 text-sm text-[#656F81]">Không có tour nào chờ duyệt.</p>}
            <ul className="mt-3 divide-y divide-[#EEF0F2]">
              {tours.map(t => (
                <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="max-w-2xl">
                    <p className="font-semibold">{t.title}</p>
                    <p className="text-xs text-[#656F81]">{t.destinationCityName} · {t.durationDays} ngày · {t.policyCode === 'TOUR_STRICT' ? 'Hủy nghiêm ngặt' : 'Hủy linh hoạt'}</p>
                    {t.description && <p className="mt-1 line-clamp-3 text-sm text-[#383E48]">{t.description}</p>}
                    {t.imageUrls.length > 0 && <p className="mt-1 text-xs text-[#656F81]">{t.imageUrls.length} ảnh · {t.placeIds.length} điểm tham quan</p>}
                  </div>
                  <ReviewActions onApprove={() => run(() => tourApi.admin.approveTour(token, t.id))}
                    onReject={reason => run(() => tourApi.admin.rejectTour(token, t.id, reason))} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}
