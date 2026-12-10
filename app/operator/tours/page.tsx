'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { tourApi } from '@/lib/api/tours';
import { formatVnd } from '@/lib/api/travel-request';
import type { OperatorTourDeparture, Tour, TourInput, TourPolicyCode } from '@/types/travel';
import CityPicker, { type PickedCity } from '@/components/travel/CityPicker';
import ReviewList from '@/components/travel/ReviewList';
import OperatorProfileCard from '@/components/travel/OperatorProfileCard';
import {
  ErrorNote, StatusBadge, card, errorText, formatDate, inputClass, primaryButton, secondaryButton,
} from '@/components/travel/TravelShell';

const lines = (text: string) => text.split('\n').map(line => line.trim()).filter(Boolean);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEPARTURE_LABELS: Record<OperatorTourDeparture['status'], string> = {
  OPEN: 'Đang nhận khách', GUARANTEED: 'Chắc chắn khởi hành', CANCELLED: 'Đã hủy',
};

function TourForm({ initial, onSubmit, submitLabel }: {
  initial?: Tour;
  onSubmit: (input: TourInput) => Promise<void>;
  submitLabel: string;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [city, setCity] = useState<PickedCity | null>(initial ? { id: initial.destinationCityId, name: initial.destinationCityName } : null);
  const [days, setDays] = useState(String(initial?.durationDays ?? 1));
  const [included, setIncluded] = useState(initial?.includedItems.join('\n') ?? '');
  const [excluded, setExcluded] = useState(initial?.excludedItems.join('\n') ?? '');
  const [places, setPlaces] = useState(initial?.placeIds.join('\n') ?? '');
  const [images, setImages] = useState(initial?.imageUrls.join('\n') ?? '');
  const [policy, setPolicy] = useState<TourPolicyCode>(initial?.policyCode ?? 'TOUR_FLEX');
  const [busy, setBusy] = useState(false);
  const placeIds = lines(places);
  const placesValid = placeIds.every(id => UUID.test(id));
  const key = initial?.id ?? 'new';

  return (
    <form className="grid gap-3 md:grid-cols-2" onSubmit={async e => {
      e.preventDefault();
      if (!city) return;
      setBusy(true);
      try {
        await onSubmit({
          title: title.trim(), description: description.trim() || undefined, destinationCityId: city.id, durationDays: Number(days),
          includedItems: lines(included), excludedItems: lines(excluded), placeIds, imageUrls: lines(images), policyCode: policy,
        });
      } finally { setBusy(false); }
    }}>
      <div className="md:col-span-2">
        <label htmlFor={`title-${key}`} className="mb-1 block text-sm font-medium">Tên tour</label>
        <input id={`title-${key}`} value={title} maxLength={200} onChange={e => setTitle(e.target.value)} className={inputClass} required />
      </div>
      <CityPicker label="Điểm đến" value={city} onChange={setCity} />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`days-${key}`} className="mb-1 block text-sm font-medium">Số ngày</label>
          <input id={`days-${key}`} type="number" min={1} max={30} value={days} onChange={e => setDays(e.target.value)} className={inputClass} required />
        </div>
        <div>
          <label htmlFor={`policy-${key}`} className="mb-1 block text-sm font-medium">Chính sách hủy</label>
          <select id={`policy-${key}`} value={policy} onChange={e => setPolicy(e.target.value as TourPolicyCode)} className={inputClass}>
            <option value="TOUR_FLEX">Linh hoạt (7 ngày / 2 ngày)</option>
            <option value="TOUR_STRICT">Nghiêm ngặt (14 ngày)</option>
          </select>
        </div>
      </div>
      <div className="md:col-span-2">
        <label htmlFor={`desc-${key}`} className="mb-1 block text-sm font-medium">Mô tả</label>
        <textarea id={`desc-${key}`} rows={3} value={description} maxLength={5000} onChange={e => setDescription(e.target.value)} className={inputClass} />
      </div>
      <div>
        <label htmlFor={`inc-${key}`} className="mb-1 block text-sm font-medium">Bao gồm (mỗi dòng một mục)</label>
        <textarea id={`inc-${key}`} rows={3} value={included} onChange={e => setIncluded(e.target.value)} className={inputClass} />
      </div>
      <div>
        <label htmlFor={`exc-${key}`} className="mb-1 block text-sm font-medium">Không bao gồm</label>
        <textarea id={`exc-${key}`} rows={3} value={excluded} onChange={e => setExcluded(e.target.value)} className={inputClass} />
      </div>
      <div>
        <label htmlFor={`img-${key}`} className="mb-1 block text-sm font-medium">Ảnh (URL https, mỗi dòng một ảnh, tối đa 6)</label>
        <textarea id={`img-${key}`} rows={2} value={images} onChange={e => setImages(e.target.value)} className={inputClass} />
      </div>
      <div>
        <label htmlFor={`places-${key}`} className="mb-1 block text-sm font-medium">Mã điểm tham quan (tùy chọn, mỗi dòng một mã)</label>
        <textarea id={`places-${key}`} rows={2} value={places} onChange={e => setPlaces(e.target.value)} className={inputClass} />
        {!placesValid && <p className="mt-1 text-xs text-[#B42318]">Mỗi dòng phải là một mã địa điểm hợp lệ.</p>}
      </div>
      <div className="md:col-span-2">
        <button className={primaryButton} disabled={busy || !city || !title.trim() || !placesValid}>{submitLabel}</button>
      </div>
    </form>
  );
}

function TourReviews({ token, tourId }: { token: string; tourId: string }) {
  const load = useCallback((page: number) => tourApi.reviews.operatorList(token, tourId, { page }), [token, tourId]);
  return <div className="mt-3"><ReviewList load={load} title="Đánh giá của khách (xem trước, mọi trạng thái)" /></div>;
}

function TourDepartures({ token, tour }: { token: string; tour: Tour }) {
  const [departures, setDepartures] = useState<OperatorTourDeparture[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [startDate, setStartDate] = useState('');
  const [cutoffDate, setCutoffDate] = useState('');
  const [price, setPrice] = useState('');
  const [capacity, setCapacity] = useState('20');
  const [minGroup, setMinGroup] = useState('6');
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const reload = useCallback(() => tourApi.operator.departures(token, tour.id).then(setDepartures).catch(e => setError(errorText(e))), [token, tour.id]);
  useEffect(() => { void reload(); }, [reload]);

  const run = async (work: () => Promise<unknown>) => {
    setError(null);
    try { await work(); await reload(); } catch (e) { setError(errorText(e)); }
  };

  return (
    <div className="mt-3 space-y-3 rounded-xl bg-[#F7F8FA] p-3">
      <ErrorNote message={error} />
      {tour.status === 'APPROVED' ? (
        <form className="grid gap-2 md:grid-cols-[1fr_1fr_9rem_6rem_6rem_auto] md:items-end" onSubmit={e => {
          e.preventDefault();
          void run(async () => {
            await tourApi.operator.createDeparture(token, { tourId: tour.id, startDate, cutoffDate, price: Number(price), capacity: Number(capacity), minGroupSize: Number(minGroup) });
            setStartDate(''); setCutoffDate('');
          });
        }}>
          <div><label className="mb-1 block text-xs font-medium" htmlFor={`start-${tour.id}`}>Ngày khởi hành</label>
            <input id={`start-${tour.id}`} type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className={inputClass} required /></div>
          <div><label className="mb-1 block text-xs font-medium" htmlFor={`cut-${tour.id}`}>Hạn nhận khách</label>
            <input id={`cut-${tour.id}`} type="date" value={cutoffDate} max={startDate || undefined} onChange={e => setCutoffDate(e.target.value)} className={inputClass} required /></div>
          <div><label className="mb-1 block text-xs font-medium" htmlFor={`tprice-${tour.id}`}>Giá/khách (₫)</label>
            <input id={`tprice-${tour.id}`} type="number" min={1000} step={1000} value={price} onChange={e => setPrice(e.target.value)} className={inputClass} required /></div>
          <div><label className="mb-1 block text-xs font-medium" htmlFor={`cap-${tour.id}`}>Sức chứa</label>
            <input id={`cap-${tour.id}`} type="number" min={1} max={500} value={capacity} onChange={e => setCapacity(e.target.value)} className={inputClass} required /></div>
          <div><label className="mb-1 block text-xs font-medium" htmlFor={`min-${tour.id}`}>Tối thiểu</label>
            <input id={`min-${tour.id}`} type="number" min={1} max={Number(capacity) || 500} value={minGroup} onChange={e => setMinGroup(e.target.value)} className={inputClass} required /></div>
          <button className={primaryButton} disabled={!startDate || !cutoffDate || !price}>Thêm lịch</button>
        </form>
      ) : <p className="text-xs text-[#656F81]">Tour cần được duyệt trước khi thêm lịch khởi hành.</p>}

      {departures.length === 0 && <p className="text-xs text-[#656F81]">Chưa có lịch khởi hành.</p>}
      <ul className="divide-y divide-[#DDDFE3]">
        {departures.map(d => (
          <li key={d.id} className="py-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{formatDate(d.startDate)} · {formatVnd(d.price)} · hạn {formatDate(d.cutoffDate)}</span>
              <span className="text-xs text-[#656F81]">Đã đặt {d.bookedSlots} · giữ {d.heldSlots} / {d.capacity} (tối thiểu {d.minGroupSize})</span>
              <span className={`text-xs font-semibold ${d.status === 'CANCELLED' ? 'text-[#B42318]' : d.status === 'GUARANTEED' ? 'text-[#1E7B3A]' : 'text-[#383E48]'}`}>
                {DEPARTURE_LABELS[d.status]}{d.cancelReason ? `: ${d.cancelReason}` : ''}
              </span>
              {d.status !== 'CANCELLED' && <button className={secondaryButton} onClick={() => { setCancelling(d.id); setReason(''); }}>Hủy lịch</button>}
            </div>
            {cancelling === d.id && (
              <form className="mt-2 flex gap-2" onSubmit={e => { e.preventDefault(); void run(async () => { await tourApi.operator.cancelDeparture(token, d.id, reason.trim()); setCancelling(null); }); }}>
                <input value={reason} onChange={e => setReason(e.target.value)} maxLength={1000} placeholder="Lý do hủy (khách sẽ được hoàn tiền đầy đủ)" className={inputClass} required />
                <button className={primaryButton} disabled={!reason.trim()}>Xác nhận hủy</button>
                <button type="button" className={secondaryButton} onClick={() => setCancelling(null)}>Thôi</button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function OperatorToursPage() {
  const { user } = useAuth();
  const token = user?.token ?? '';
  const [tours, setTours] = useState<Tour[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const reload = useCallback(() => {
    if (!token) return Promise.resolve();
    return tourApi.operator.tours(token).then(setTours).catch(e => setError(errorText(e)));
  }, [token]);
  useEffect(() => { void reload(); }, [reload]);

  const run = async (work: () => Promise<unknown>) => {
    setError(null);
    try { await work(); await reload(); } catch (e) { setError(errorText(e)); }
  };

  const loadProfile = useCallback(() => tourApi.operator.profile(token), [token]);
  const saveProfile = useCallback((input: { displayName: string; hotline?: string }) => tourApi.operator.saveProfile(token, input), [token]);

  if (!token) return null;
  return (
    <div className="space-y-5">
      <OperatorProfileCard load={loadProfile} save={saveProfile} label="tour" />
      <ErrorNote message={error} />
      <section className={card}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Tour</h2>
          <button className={secondaryButton} onClick={() => setCreating(!creating)}>{creating ? 'Đóng' : 'Thêm tour'}</button>
        </div>
        {creating && <div className="mt-3"><TourForm submitLabel="Tạo tour" onSubmit={input => run(async () => { await tourApi.operator.createTour(token, input); setCreating(false); })} /></div>}
        <ul className="mt-4 space-y-3">
          {tours.map(t => (
            <li key={t.id} className="rounded-xl border border-[#EEF0F2] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{t.title} <StatusBadge status={t.status} />{!t.active && <span className="ml-2 text-xs text-[#B42318]">Tạm ẩn</span>}</p>
                  <p className="text-xs text-[#656F81]">{t.destinationCityName} · {t.durationDays} ngày</p>
                  {t.rejectionReason && <p className="text-xs text-[#B42318]">Lý do từ chối: {t.rejectionReason}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(t.status === 'DRAFT' || t.status === 'REJECTED') && <>
                    <button className={secondaryButton} onClick={() => setEditing(editing === t.id ? null : t.id)}>Sửa</button>
                    <button className={primaryButton} onClick={() => run(() => tourApi.operator.submitTour(token, t.id))}>Gửi duyệt</button>
                  </>}
                  <button className={secondaryButton} onClick={() => run(() => tourApi.operator.setTourActive(token, t.id, !t.active))}>{t.active ? 'Tạm ẩn' : 'Hiện lại'}</button>
                  <button className={secondaryButton} onClick={() => setOpen(open === t.id ? null : t.id)}>{open === t.id ? 'Đóng' : 'Lịch khởi hành'}</button>
                </div>
              </div>
              {editing === t.id && <div className="mt-3"><TourForm initial={t} submitLabel="Lưu" onSubmit={input => run(async () => { await tourApi.operator.updateTour(token, t.id, input); setEditing(null); })} /></div>}
              {open === t.id && <TourReviews token={token} tourId={t.id} />}
              {open === t.id && <TourDepartures token={token} tour={t} />}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
