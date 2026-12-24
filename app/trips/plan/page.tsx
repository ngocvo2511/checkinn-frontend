'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import RequireLogin from '@/components/trips/RequireLogin';
import ExportButtons from '@/components/trips/ExportButtons';
import PlanBoard from '@/components/trips/plan/PlanBoard';
import type { DayActions } from '@/components/trips/plan/PlanDay';
import PlanForm from '@/components/trips/plan/PlanForm';
import PlanMap from '@/components/trips/plan/PlanMap';
import StaySuggestions, { type StayChoice } from '@/components/trips/StaySuggestions';
import { ErrorNote, card, errorText, formatDate, inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';
import { itineraryApi } from '@/lib/api/itineraries';
import { tripApi } from '@/lib/api/trips';
import { exportItinerary } from '@/lib/trips/export';
import {
  DRAFT_OPENED_EVENT, REASON_LABELS, addPlace, clearDraft, createSaveAttempt, duration, exclude, hasViolations, include, loadDraft, moveStop, moveToDay, mustVisitOf, orderOf, placeStop,
  previewDays, removeStop, storeDraft, toggleLock, tripInput,
} from '@/lib/trips/itinerary';
import { hasStay, startFrom, stayDates, stayItem, withStay } from '@/lib/trips/stays';
import type { Itinerary, ItineraryDraft, OrderedDay, PlannedStay, PlanRequest } from '@/types/itinerary';

const tabStorage = () => { try { return window.sessionStorage; } catch { return null; } };

const warningText = (warning: Itinerary['warnings'][number]): string => {
  if (warning.code === 'FEW_CANDIDATES') return 'Khu vực này có ít điểm phù hợp nên lịch trình ngắn hơn nhịp độ bạn chọn.';
  const meal = warning.code === 'LUNCH_NOT_PLANNED' ? 'bữa trưa' : 'bữa tối';
  return `Chưa xếp được ${meal}${warning.date ? ` ngày ${formatDate(warning.date)}` : ''}.`;
};

function PlanTrip({ token, userId }: { token: string; userId: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<ItineraryDraft | null>(() => loadDraft(tabStorage(), userId));
  const [editingForm, setEditingForm] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const [busy, setBusy] = useState<'plan' | 'evaluate' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<OrderedDay[] | null>(null);
  const [saveAttempt] = useState(() => createSaveAttempt(() => crypto.randomUUID()));

  const locked = useMemo(() => new Set(draft?.request.lockedPlaceIds ?? []), [draft]);

  function keep(next: ItineraryDraft) {
    setDraft(next);
    storeDraft(tabStorage(), userId, next);
  }

  async function run(kind: 'plan' | 'evaluate', request: PlanRequest, call: () => Promise<Itinerary>, stay?: PlannedStay) {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      keep({ request, plan: await call(), ...(stay ? { stay } : {}) });
      setEditingForm(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
      setPendingOrder(null);
    }
  }

  const plan = (asked: PlanRequest) => {
    const { request, stay } = withStay(draft, asked);
    return run('plan', request, () => itineraryApi.plan(token, request), stay);
  };
  const evaluate = (request: PlanRequest, days: OrderedDay[], stay = draft?.stay) => {
    if (busy) return;
    setPendingOrder(days);
    void run('evaluate', request, () => itineraryApi.evaluate(token, request, days), stay);
  };

  if (!draft || editingForm) {
    return (
      <>
        <Link href="/trips" className="inline-flex items-center gap-1 text-sm text-[#0057FF]"><ArrowLeft className="h-4 w-4" />Chuyến đi của tôi</Link>
        <h1 className="mt-2 text-2xl font-semibold">Gợi ý lịch trình</h1>
        <p className="mb-4 mt-1 text-sm text-[#656F81]">Hệ thống chọn và xếp điểm tham quan theo giờ mở cửa và thời gian di chuyển. Bạn xem và chỉnh lại trước khi lưu.</p>
        <div className="space-y-3">
          <ErrorNote message={error} />
          <PlanForm initial={draft?.request ?? null} initialMustVisit={draft ? mustVisitOf(draft) : []} busy={busy !== null} onSubmit={plan} />
          {draft && <button type="button" className={secondaryButton} onClick={() => { setEditingForm(false); setError(null); }}>Quay lại bản nháp</button>}
        </div>
      </>
    );
  }

  const { request, plan: itinerary, stay } = draft;
  const order = orderOf(itinerary);
  const label = itinerary.base.label?.trim() || 'Chuyến đi';
  const shownTitle = title ?? `${label} ${itinerary.days.length} ngày`;
  const nights = stayDates(itinerary);
  const empty = itinerary.days.every(day => day.stops.length === 0);

  const actions: DayActions = {
    move: (placeId, delta) => evaluate(request, moveStop(order, placeId, delta)),
    moveToDay: (placeId, date) => evaluate(request, moveToDay(order, placeId, date)),
    remove: placeId => evaluate(exclude(request, placeId), removeStop(order, placeId)),
    toggleLock: placeId => keep({ ...draft, request: toggleLock(request, placeId) }),
    add: (date, place) => {
      const next = addPlace(order, date, place);
      if (next === order) setError('Địa điểm này đã có trong lịch trình hoặc lịch trình đã đủ điểm.');
      else evaluate(include(request, place), next);
    },
  };

  const drop = (placeId: string, date: string, index: number) => {
    const next = placeStop(order, placeId, date, index);
    if (next !== order) evaluate(request, next);
  };

  const chooseStay = (choice: StayChoice, point: { latitude: number; longitude: number } | null) => {
    const previousBase = stay?.previousBase ?? request.base;
    evaluate(startFrom(request, point ?? previousBase), order, { ...choice, previousBase });
  };
  const removeStay = () => {
    if (!stay) return;
    const next = startFrom(request, stay.previousBase);
    void run('evaluate', next, () => itineraryApi.evaluate(token, next, order));
  };

  async function save() {
    if (busy || !shownTitle.trim() || empty) return;
    setBusy('save');
    setError(null);
    try {
      const trip = await tripApi.createFromItinerary(token, saveAttempt(tripInput(itinerary, shownTitle.trim(), label)));
      let stayMissing = false;
      if (stay && !hasStay(trip, stay)) {
        // The trip is saved by now, so a room that cannot be added is reported there instead of failing the save.
        try { await tripApi.addItem(token, trip.id, trip.days[0].id, stayItem(stay)); } catch { stayMissing = true; }
      }
      clearDraft(tabStorage());
      router.push(`/trips/${trip.id}${stayMissing ? '?stay=missing' : ''}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(null);
    }
  }

  return (
    <>
      <Link href="/trips" className="inline-flex items-center gap-1 text-sm text-[#0057FF]"><ArrowLeft className="h-4 w-4" />Chuyến đi của tôi</Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Lịch trình gợi ý: {label}</h1>
          <p className="text-sm text-[#656F81]">{formatDate(itinerary.startDate)} – {formatDate(itinerary.endDate)} · {itinerary.totals.sights} điểm tham quan · di chuyển {duration(itinerary.totals.travelMinutes)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondaryButton} disabled={busy !== null} onClick={() => { setEditingForm(true); setError(null); }}>Đổi yêu cầu</button>
          <button type="button" className={secondaryButton} disabled={busy !== null} onClick={() => plan(request)}><RefreshCw className="h-4 w-4" />{busy === 'plan' ? 'Đang lập lại…' : 'Lập lại'}</button>
        </div>
      </div>
      <p className="mt-2 text-xs text-[#656F81]">Kéo <span className="font-semibold" aria-hidden="true">⠿</span> để đổi thứ tự hoặc chuyển điểm sang ngày khác. Bấm ổ khóa để giữ một điểm khi lập lại. Bản nháp chưa được lưu vào chuyến đi của bạn.</p>
      <div className="mt-3 space-y-2" aria-live="polite">
        <ErrorNote message={error} />
        {busy === 'evaluate' && <p role="status" className="text-sm text-[#656F81]">Đang tính lại giờ…</p>}
        {itinerary.warnings.map(warning => <p key={`${warning.code}-${warning.date}`} className="rounded-xl bg-[#FFF4E5] px-3 py-2 text-sm text-[#9A5B00]">{warningText(warning)}</p>)}
        {itinerary.unscheduled.length > 0 && (
          <div className="rounded-xl bg-[#FFF4E5] px-3 py-2 text-sm text-[#9A5B00]">
            <p className="font-medium">Chưa xếp được:</p>
            <ul className="list-inside list-disc">{itinerary.unscheduled.map(place => <li key={place.placeId}>{place.name}: {REASON_LABELS[place.reason]}</li>)}</ul>
          </div>
        )}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <PlanBoard days={pendingOrder ? previewDays(itinerary, pendingOrder) : itinerary.days} locked={locked} busy={busy !== null} stale={pendingOrder !== null} actions={actions} onDrop={drop} />
        <div className="space-y-4">
          <PlanMap plan={itinerary} baseName={stay?.hotelName} />
          {/* The start point moves to the hotel once one is chosen; the searched city must not change with it. */}
          <StaySuggestions checkIn={nights.checkIn} checkOut={nights.checkOut} center={stay?.previousBase ?? itinerary.base} stops={itinerary.days.flatMap(d => d.stops)}
            stay={stay} stayHint="Khi lưu, khách sạn được thêm vào chuyến đi để bạn đặt. Hiện chưa giữ phòng." busy={busy !== null} onChoose={chooseStay} onRemove={removeStay} />
          <section className={`${card} space-y-3`} aria-label="Lưu chuyến đi">
            <div>
              <label htmlFor="plan-title" className="mb-1 block text-sm font-medium">Tên chuyến đi</label>
              <input id="plan-title" className={inputClass} maxLength={200} value={shownTitle} onChange={e => setTitle(e.target.value)} />
            </div>
            {hasViolations(itinerary) && <p className="text-sm text-[#B42318]">Lịch trình còn điểm chưa hợp lý. Bạn vẫn có thể lưu và sửa sau.</p>}
            <button type="button" className={`${primaryButton} w-full`} disabled={busy !== null || !shownTitle.trim() || empty} onClick={save}>{busy === 'save' ? 'Đang lưu…' : 'Lưu thành chuyến đi'}</button>
            <div className="border-t border-[#E8E9F1] pt-3">
              <p className="mb-2 text-sm font-medium">Xuất file</p>
              <ExportButtons disabled={busy !== null || empty} build={() => exportItinerary(itinerary, shownTitle.trim() || label, label, stay)} />
            </div>
          </section>
        </div>
      </div>
      <p className="mt-6 text-xs text-[#656F81]">
        Dữ liệu địa điểm và giờ mở cửa © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">những người đóng góp OpenStreetMap</a>. Giờ mở cửa có thể thay đổi, hãy kiểm tra trước khi đi.
      </p>
    </>
  );
}

export default function PlanTripPage() {
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    const reopen = () => setOpened(count => count + 1);
    window.addEventListener(DRAFT_OPENED_EVENT, reopen);
    return () => window.removeEventListener(DRAFT_OPENED_EVENT, reopen);
  }, []);
  return <RequireLogin wide>{({ token, userId }) => <PlanTrip key={`${userId}:${opened}`} token={token} userId={userId} />}</RequireLogin>;
}
