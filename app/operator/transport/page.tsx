'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { transportApi } from '@/lib/api/transport';
import { formatVnd } from '@/lib/api/travel-request';
import type { BusRoute, OperatorBusDeparture, SeatLayout, SeatMap, Vehicle } from '@/types/travel';
import CityPicker, { type PickedCity } from '@/components/travel/CityPicker';
import OperatorProfileCard from '@/components/travel/OperatorProfileCard';
import ReviewList from '@/components/travel/ReviewList';
import SeatMapView from '@/components/travel/SeatMapView';
import {
  ErrorNote, StatusBadge, card, errorText, formatDateTime, inputClass, primaryButton, secondaryButton,
} from '@/components/travel/TravelShell';

/** datetime-local values are entered in Vietnam time and sent as instants. */
const vietnamInstant = (local: string) => new Date(`${local}:00+07:00`).toISOString();

function RouteForm({ initial, onSubmit, submitLabel }: {
  initial?: BusRoute;
  onSubmit: (origin: PickedCity, destination: PickedCity, description: string) => Promise<void>;
  submitLabel: string;
}) {
  const [origin, setOrigin] = useState<PickedCity | null>(initial ? { id: initial.originCityId, name: initial.originCityName } : null);
  const [destination, setDestination] = useState<PickedCity | null>(initial ? { id: initial.destinationCityId, name: initial.destinationCityName } : null);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [busy, setBusy] = useState(false);
  return (
    <form className="grid gap-3 md:grid-cols-[1fr_1fr_1.5fr_auto] md:items-end" onSubmit={async e => {
      e.preventDefault();
      if (!origin || !destination) return;
      setBusy(true);
      try { await onSubmit(origin, destination, description.trim()); if (!initial) { setOrigin(null); setDestination(null); setDescription(''); } }
      finally { setBusy(false); }
    }}>
      <CityPicker label="Điểm đi" value={origin} onChange={setOrigin} />
      <CityPicker label="Điểm đến" value={destination} onChange={setDestination} />
      <div>
        <label htmlFor={`route-desc-${initial?.id ?? 'new'}`} className="mb-1 block text-sm font-medium">Mô tả</label>
        <input id={`route-desc-${initial?.id ?? 'new'}`} value={description} maxLength={2000} onChange={e => setDescription(e.target.value)} className={inputClass} />
      </div>
      <button className={primaryButton} disabled={busy || !origin || !destination || origin.id === destination.id}>{submitLabel}</button>
    </form>
  );
}

function RouteReviews({ token, routeId }: { token: string; routeId: string }) {
  const load = useCallback((page: number) => transportApi.reviews.operatorList(token, routeId, { page }), [token, routeId]);
  return <div className="mt-3"><ReviewList load={load} title="Đánh giá của khách (xem trước, mọi trạng thái)" /></div>;
}

function RouteDepartures({ token, route, vehicles }: { token: string; route: BusRoute; vehicles: Vehicle[] }) {
  const [departures, setDepartures] = useState<OperatorBusDeparture[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [vehicleId, setVehicleId] = useState('');
  const [departureAt, setDepartureAt] = useState('');
  const [arrivalAt, setArrivalAt] = useState('');
  const [price, setPrice] = useState('');
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [seatMap, setSeatMap] = useState<SeatMap | null>(null);

  const reload = useCallback(() => transportApi.operator.routeDepartures(token, route.id).then(setDepartures).catch(e => setError(errorText(e))), [token, route.id]);
  useEffect(() => { void reload(); }, [reload]);

  async function create() {
    setError(null);
    try {
      await transportApi.operator.createDeparture(token, {
        routeId: route.id, vehicleId, departureAt: vietnamInstant(departureAt), arrivalAt: vietnamInstant(arrivalAt), seatPrice: Number(price),
      });
      setDepartureAt(''); setArrivalAt('');
      await reload();
    } catch (e) { setError(errorText(e)); }
  }

  async function cancel(id: string) {
    setError(null);
    try { await transportApi.operator.cancelDeparture(token, id, reason.trim()); setCancelling(null); setReason(''); await reload(); }
    catch (e) { setError(errorText(e)); }
  }

  const activeVehicles = vehicles.filter(v => v.active);
  return (
    <div className="mt-3 space-y-3 rounded-xl bg-[#F7F8FA] p-3">
      <ErrorNote message={error} />
      {route.status === 'APPROVED' ? (
        <form className="grid gap-2 md:grid-cols-[1fr_1fr_1fr_9rem_auto] md:items-end" onSubmit={e => { e.preventDefault(); void create(); }}>
          <div>
            <label className="mb-1 block text-xs font-medium" htmlFor={`veh-${route.id}`}>Xe</label>
            <select id={`veh-${route.id}`} value={vehicleId} onChange={e => setVehicleId(e.target.value)} className={inputClass} required>
              <option value="">Chọn xe</option>
              {activeVehicles.map(v => <option key={v.id} value={v.id}>{v.plateLabel} · {v.layoutName}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium" htmlFor={`dep-${route.id}`}>Khởi hành</label>
            <input id={`dep-${route.id}`} type="datetime-local" value={departureAt} onChange={e => setDepartureAt(e.target.value)} className={inputClass} required />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium" htmlFor={`arr-${route.id}`}>Dự kiến đến</label>
            <input id={`arr-${route.id}`} type="datetime-local" value={arrivalAt} min={departureAt || undefined} onChange={e => setArrivalAt(e.target.value)} className={inputClass} required />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium" htmlFor={`price-${route.id}`}>Giá/ghế (₫)</label>
            <input id={`price-${route.id}`} type="number" min={1000} step={1000} value={price} onChange={e => setPrice(e.target.value)} className={inputClass} required />
          </div>
          <button className={primaryButton} disabled={!vehicleId || !departureAt || !arrivalAt || !price}>Thêm chuyến</button>
        </form>
      ) : <p className="text-xs text-[#656F81]">Tuyến cần được duyệt trước khi thêm chuyến.</p>}

      {departures.length === 0 && <p className="text-xs text-[#656F81]">Chưa có chuyến.</p>}
      <ul className="divide-y divide-[#DDDFE3]">
        {departures.map(d => (
          <li key={d.id} className="py-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{formatDateTime(d.departureAt)} → {formatDateTime(d.arrivalAt)} · {formatVnd(d.seatPrice)}</span>
              <span className="text-xs text-[#656F81]">Đã bán {d.soldSeats} · đang giữ {d.heldSeats} / {d.seatCapacity}</span>
              {d.status === 'CANCELLED'
                ? <span className="text-xs font-semibold text-[#B42318]">Đã hủy{d.cancelReason ? `: ${d.cancelReason}` : ''}</span>
                : (
                  <span className="flex gap-2">
                    <button className={secondaryButton} onClick={() => transportApi.operator.seatMap(token, d.id).then(setSeatMap).catch(e => setError(errorText(e)))}>Sơ đồ ghế</button>
                    <button className={secondaryButton} onClick={() => { setCancelling(d.id); setReason(''); }}>Hủy chuyến</button>
                  </span>
                )}
            </div>
            {cancelling === d.id && (
              <form className="mt-2 flex gap-2" onSubmit={e => { e.preventDefault(); void cancel(d.id); }}>
                <input value={reason} onChange={e => setReason(e.target.value)} maxLength={1000} placeholder="Lý do hủy (khách sẽ được hoàn tiền đầy đủ)" className={inputClass} required />
                <button className={primaryButton} disabled={!reason.trim()}>Xác nhận hủy</button>
                <button type="button" className={secondaryButton} onClick={() => setCancelling(null)}>Thôi</button>
              </form>
            )}
            {seatMap?.departureId === d.id && <div className="mt-3"><SeatMapView map={seatMap} /></div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function OperatorTransportPage() {
  const { user } = useAuth();
  const token = user?.token ?? '';
  const [routes, setRoutes] = useState<BusRoute[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [layouts, setLayouts] = useState<SeatLayout[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [plate, setPlate] = useState('');
  const [layoutCode, setLayoutCode] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const reload = useCallback(() => {
    if (!token) return Promise.resolve();
    return Promise.all([transportApi.operator.routes(token), transportApi.operator.vehicles(token)])
      .then(([r, v]) => { setRoutes(r); setVehicles(v); })
      .catch(e => setError(errorText(e)));
  }, [token]);

  useEffect(() => { void reload(); transportApi.layouts().then(setLayouts).catch(() => setLayouts([])); }, [reload]);

  const run = async (work: () => Promise<unknown>) => {
    setError(null);
    try { await work(); await reload(); } catch (e) { setError(errorText(e)); }
  };

  const loadProfile = useCallback(() => transportApi.operator.profile(token), [token]);
  const saveProfile = useCallback((input: { displayName: string; hotline?: string }) => transportApi.operator.saveProfile(token, input), [token]);

  if (!token) return null;
  return (
    <div className="space-y-5">
      <OperatorProfileCard load={loadProfile} save={saveProfile} label="tuyến" />
      <ErrorNote message={error} />

      <section className={card}>
        <h2 className="text-base font-semibold">Xe</h2>
        <form className="mt-3 grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end"
          onSubmit={e => { e.preventDefault(); void run(async () => { await transportApi.operator.createVehicle(token, { plateLabel: plate, layoutCode }); setPlate(''); }); }}>
          <div>
            <label htmlFor="plate" className="mb-1 block text-sm font-medium">Biển số</label>
            <input id="plate" value={plate} maxLength={30} onChange={e => setPlate(e.target.value)} className={inputClass} required />
          </div>
          <div>
            <label htmlFor="layout" className="mb-1 block text-sm font-medium">Sơ đồ ghế</label>
            <select id="layout" value={layoutCode} onChange={e => setLayoutCode(e.target.value)} className={inputClass} required>
              <option value="">Chọn loại xe</option>
              {layouts.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </div>
          <button className={primaryButton} disabled={!plate.trim() || !layoutCode}>Thêm xe</button>
        </form>
        <ul className="mt-3 divide-y divide-[#EEF0F2] text-sm">
          {vehicles.map(v => (
            <li key={v.id} className="flex items-center justify-between py-2">
              <span>{v.plateLabel} · {v.layoutName} ({v.capacity} chỗ){!v.active && <span className="ml-2 text-xs text-[#B42318]">Ngừng hoạt động</span>}</span>
              <button className={secondaryButton} onClick={() => run(() => transportApi.operator.updateVehicle(token, v.id, { active: !v.active }))}>
                {v.active ? 'Ngừng hoạt động' : 'Kích hoạt'}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <h2 className="text-base font-semibold">Tuyến</h2>
        <div className="mt-3">
          <RouteForm submitLabel="Thêm tuyến" onSubmit={(o, d, desc) =>
            run(() => transportApi.operator.createRoute(token, { originCityId: o.id, destinationCityId: d.id, description: desc || undefined }))} />
        </div>
        <ul className="mt-4 space-y-3">
          {routes.map(r => (
            <li key={r.id} className="rounded-xl border border-[#EEF0F2] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{r.originCityName} – {r.destinationCityName} <StatusBadge status={r.status} />
                    {!r.active && <span className="ml-2 text-xs text-[#B42318]">Tạm ẩn</span>}</p>
                  {r.rejectionReason && <p className="text-xs text-[#B42318]">Lý do từ chối: {r.rejectionReason}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(r.status === 'DRAFT' || r.status === 'REJECTED') && <>
                    <button className={secondaryButton} onClick={() => setEditing(editing === r.id ? null : r.id)}>Sửa</button>
                    <button className={primaryButton} onClick={() => run(() => transportApi.operator.submitRoute(token, r.id))}>Gửi duyệt</button>
                  </>}
                  <button className={secondaryButton} onClick={() => run(() => transportApi.operator.setRouteActive(token, r.id, !r.active))}>{r.active ? 'Tạm ẩn' : 'Hiện lại'}</button>
                  <button className={secondaryButton} onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? 'Đóng' : 'Chuyến'}</button>
                </div>
              </div>
              {editing === r.id && (
                <div className="mt-3">
                  <RouteForm initial={r} submitLabel="Lưu" onSubmit={(o, d, desc) =>
                    run(async () => { await transportApi.operator.updateRoute(token, r.id, { originCityId: o.id, destinationCityId: d.id, description: desc || undefined }); setEditing(null); })} />
                </div>
              )}
              {open === r.id && <RouteReviews token={token} routeId={r.id} />}
              {open === r.id && <RouteDepartures token={token} route={r} vehicles={vehicles} />}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
