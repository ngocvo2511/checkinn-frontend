'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, CalendarDays, Clock, Pencil, Plus, ShoppingCart } from 'lucide-react';
import { cityApi } from '@/lib/api/cities';
import { hotelApi } from '@/lib/api/hotels';
import { itineraryApi } from '@/lib/api/itineraries';
import { getPlacesByIds } from '@/lib/api/place-catalog';
import { tripApi } from '@/lib/api/trips';
import { orderApi, newIdempotencyKey } from '@/lib/api/orders';
import { userApi } from '@/lib/api/users';
import { TravelApiError } from '@/lib/api/travel-request';
import { exportTrip } from '@/lib/trips/export';
import { addDays, checkoutItemIds, createCheckoutAttempt, isCheckoutEligible, isSellableItem, moveId } from '@/lib/trips/flow';
import { centerOf, isPlace, isTimed, itemName, placeItem, searchedNights, staysOf, timeOverlaps, timingRequest, timingResult } from '@/lib/trips/saved';
import { cityByName, pointOf } from '@/lib/trips/stays';
import type { OrderContact } from '@/types/order';
import type { PlaceSummary } from '@/types/place';
import type { TripDay, TripDetail, TripItem, TripItemInput, TripItemUpdate } from '@/types/trip';
import RequireLogin from '@/components/trips/RequireLogin';
import AddItemPanel from '@/components/trips/AddItemPanel';
import ExportButtons from '@/components/trips/ExportButtons';
import CheckoutPanel from '@/components/trips/CheckoutPanel';
import DragBoard, { DropLine, useDayDrop } from '@/components/trips/DragBoard';
import EditTripForm from '@/components/trips/EditTripForm';
import StaySuggestions, { type StayChoice } from '@/components/trips/StaySuggestions';
import TripItemCard from '@/components/trips/TripItemCard';
import { ErrorNote, StateMessage, card, errorText, formatDate, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

const NO_PLACES: ReadonlyMap<string, PlaceSummary> = new Map();
const RETIME_FAILED = 'Thay đổi đã được lưu, nhưng chưa tính lại được giờ. Bấm "Tính giờ" ở ngày đó để thử lại.';
const todayInVietnam = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

function DaySection({ day, over, children }: { day: TripDay; over: boolean; children: React.ReactNode }) {
  const dropRef = useDayDrop(day.id);
  return <li ref={dropRef} className={`${card} ${over ? 'ring-2 ring-[#0057FF]' : ''}`} aria-label={`Ngày ${day.dayIndex + 1}`} data-testid="trip-day">{children}</li>;
}

type Session = { token: string; userId: string; fullName: string; email: string };

function TripBuilder({ session, tripId }: { session: Session; tripId: string }) {
  const { token } = session;
  const router = useRouter();
  const stayMissing = useSearchParams().get('stay') === 'missing';
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [editingTrip, setEditingTrip] = useState(false);
  const [preview, setPreview] = useState<TripDay[] | null>(null);
  const [problems, setProblems] = useState<Record<string, string[]>>({});
  const [places, setPlaces] = useState<ReadonlyMap<string, PlaceSummary> | null>(null);
  // Held here so it survives the form closing and reopening; a resubmit with the same input then reuses its key.
  const [contact, setContact] = useState<OrderContact>({ fullName: session.fullName, email: session.email, phone: '' });
  const attempt = useRef(createCheckoutAttempt(newIdempotencyKey));

  const reload = useCallback(async () => {
    try {
      const fresh = await tripApi.get(token, tripId);
      setTrip(fresh);
      setPreview(null);
      setSelected(current => {
        const eligible = new Set(fresh.days.flatMap(d => d.items).filter(isCheckoutEligible).map(i => i.id));
        return new Set([...current].filter(id => eligible.has(id)));
      });
      return fresh;
    } catch (e) {
      setPreview(null);
      if (e instanceof TravelApiError && e.code === 'NOT_FOUND') setMissing(true);
      else setError(errorText(e));
      return null;
    }
  }, [token, tripId]);

  useEffect(() => { void reload(); }, [reload]);

  const placeKey = trip ? JSON.stringify([...new Set(trip.days.flatMap(d => d.items).filter(isPlace).map(i => i.selection.placeId))].sort()) : null;
  useEffect(() => {
    if (placeKey === null) return;
    let current = true;
    getPlacesByIds(JSON.parse(placeKey)).then(found => { if (current) setPlaces(found); }, () => { if (current) setPlaces(NO_PLACES); });
    return () => { current = false; };
  }, [placeKey]);
  const stops = useMemo(() => [...(places ?? NO_PLACES).values()], [places]);
  const center = useMemo(() => centerOf(stops), [stops]);

  useEffect(() => {
    let current = true;
    userApi.getOwnProfile(token).then(profile => {
      if (current && profile.phone) setContact(c => (c.phone ? c : { ...c, phone: profile.phone!.replace(/[\s.-]/g, '') }));
    }).catch(() => { /* Prefill is a convenience; the guest can type the number. */ });
    return () => { current = false; };
  }, [token]);

  async function startPoint(fresh: TripDetail, day: TripDay, known: ReadonlyMap<string, PlaceSummary>) {
    const stay = staysOf(fresh).find(({ selection: s }) => s.checkInDate <= day.date && day.date <= s.checkOutDate);
    const hotel = stay && pointOf(await hotelApi.getHotelById(stay.selection.hotelId).then(h => h.address, () => null));
    if (hotel) return hotel;
    const city = await cityApi.getAllCities().then(all => cityByName(all, fresh.destination), () => null);
    return pointOf(city) ?? centerOf([...known.values()]);
  }

  /** The server drops the planned times of a reordered day, so they are worked out again and stored. */
  async function retime(fresh: TripDetail, dayIds: string[]) {
    const days = fresh.days.filter(day => dayIds.includes(day.id) && day.items.some(isPlace));
    if (days.length === 0) return;
    try {
      const known = await getPlacesByIds(days.flatMap(day => day.items).filter(isPlace).map(item => item.selection.placeId));
      for (const day of days) {
        const point = await startPoint(fresh, day, known);
        const asked = point && timingRequest(day, { latitude: point.latitude, longitude: point.longitude, label: fresh.destination }, known);
        if (!asked) throw new Error(RETIME_FAILED);
        const result = timingResult(day, await itineraryApi.evaluate(token, asked.request, asked.days));
        for (const { itemId, update } of result.updates) await tripApi.updateItem(token, tripId, itemId, update);
        setProblems(current => ({ ...current, [day.id]: result.problems }));
      }
    } catch {
      setError(RETIME_FAILED);
    }
    await reload();
  }

  /** Resolves to an error text, or null when the change was stored. */
  async function change(action: () => Promise<unknown>, retimed: string[] = []): Promise<string | null> {
    setBusy(true);
    setError(null);
    try {
      await action();
      const fresh = await reload();
      if (fresh) await retime(fresh, retimed);
      return null;
    } catch (e) {
      await reload();
      return errorText(e);
    } finally {
      setBusy(false);
    }
  }

  async function mutate(action: () => Promise<unknown>, retimed: string[] = []) {
    const failure = await change(action, retimed);
    if (failure) setError(failure);
  }

  function drop(itemId: string, dayId: string, index: number) {
    if (!trip || busy) return;
    const next = placeItem(trip.days, itemId, dayId, index);
    if (next === trip.days) return;
    const from = trip.days.find(day => day.items.some(item => item.id === itemId))!;
    const item = from.items.find(i => i.id === itemId)!;
    const moved = from.id !== dayId;
    const target = next.find(day => day.id === dayId)!;
    const wasTimed = trip.days.filter(day => (day.id === from.id || day.id === dayId) && isTimed(day));
    setPreview(next);
    void mutate(async () => {
      if (moved) await tripApi.updateItem(token, tripId, itemId, { version: item.version, dayId });
      // A moved item is appended to its new day by the server.
      if (!moved || index < target.items.length - 1) await tripApi.reorderDay(token, tripId, dayId, target.items.map(i => i.id));
    }, wasTimed.length > 0 ? [...new Set([from.id, dayId])] : []);
  }

  const forgetProblems = (dayId: string) => setProblems(current => ({ ...current, [dayId]: [] }));

  const editItem = (item: TripItem, update: TripItemUpdate) => {
    forgetProblems(item.dayId);
    const from = trip!.days.find(day => day.id === item.dayId)!;
    const moved = update.dayId !== undefined && isPlace(item) && !!item.plannedStart;
    return change(() => tripApi.updateItem(token, tripId, item.id, update), moved ? [from.id, update.dayId!] : []);
  };

  async function chooseStay(choice: StayChoice) {
    if (!trip) return;
    const stays = staysOf(trip);
    const selection = { hotelId: choice.hotelId, roomTypeId: choice.roomTypeId, checkInDate: choice.checkIn, checkOutDate: choice.checkOut, quantity: choice.rooms, adults: choice.adults, children: choice.children };
    await mutate(async () => {
      const stored = stays.length === 1
        ? await tripApi.updateItem(token, tripId, stays[0].id, { version: stays[0].version, selection })
        : await tripApi.addItem(token, tripId, (trip.days.find(day => day.date === choice.checkIn) ?? trip.days[0]).id, { type: 'HOTEL_STAY', required: true, selection });
      // Choosing a room here means to book it, so it is ticked for checkout.
      setSelected(current => new Set([...current, stored.id]));
    });
  }

  async function addItem(dayId: string, input: TripItemInput) {
    setAddError(null);
    try {
      await tripApi.addItem(token, tripId, dayId, input);
      setOpenDay(null);
      await reload();
    } catch (e) { setAddError(errorText(e)); }
  }

  const reorder = (dayItems: TripItem[], dayId: string, id: string, delta: -1 | 1) =>
    mutate(() => tripApi.reorderDay(token, tripId, dayId, moveId(dayItems.map(i => i.id), id, delta)), dayItems.some(i => isPlace(i) && i.plannedStart) ? [dayId] : []);

  async function checkout(contact: OrderContact) {
    if (!trip) return;
    const itemIds = checkoutItemIds(trip.days, selected);
    setBusy(true);
    setCheckoutError(null);
    try {
      const order = await orderApi.checkout(token, { tripId: trip.id, itemIds, contact }, attempt.current.keyFor({ tripId: trip.id, itemIds, contact }));
      attempt.current.reset();
      router.push(`/orders/${order.id}/checkout`);
    } catch (e) {
      const code = e instanceof TravelApiError ? e.serverCode : null;
      // The server rejected this key with different input, so the next attempt must start a new one.
      if (code === 'IDEMPOTENCY_CONFLICT') attempt.current.reset();
      if (code === 'ITEM_IN_ACTIVE_ORDER') { setCheckingOut(false); await reload(); }
      setCheckoutError(errorText(e));
      setBusy(false);
    }
  }

  if (missing) {
    return <StateMessage title="Không tìm thấy chuyến đi" detail="Chuyến đi không tồn tại hoặc không thuộc về bạn."
      action={<Link href="/trips" className={secondaryButton}>Về danh sách</Link>} />;
  }
  if (!trip) return error ? <ErrorNote message={error} /> : <p className="text-sm text-[#656F81]">Đang tải lịch trình…</p>;

  const chosen = checkoutItemIds(trip.days, selected);
  const days = preview ?? trip.days;
  const nights = searchedNights(trip, addDays(trip.startDate, 1));
  const stays = staysOf(trip);
  const onlyStay = stays.length === 1 ? stays[0] : undefined;
  const ordered = stays.some(stay => stay.activeOrderId !== null);
  const suggesting = places !== null && !ordered && nights.checkIn >= todayInVietnam();
  const sellableCount = trip.days.flatMap(d => d.items).filter(isSellableItem).length;

  return (
    <>
      <Link href="/trips" className="inline-flex items-center gap-1 text-sm text-[#0057FF]"><ArrowLeft className="h-4 w-4" />Chuyến đi của tôi</Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{trip.title}</h1>
          <p className="mt-1 flex items-center gap-1 text-sm text-[#656F81]"><CalendarDays className="h-4 w-4" />
            {trip.destination} · {formatDate(trip.startDate)} – {formatDate(trip.endDate)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondaryButton} aria-expanded={editingTrip} disabled={busy} onClick={() => setEditingTrip(open => !open)}><Pencil className="h-4 w-4" />Sửa chuyến đi</button>
          <ExportButtons build={() => exportTrip(trip)} disabled={trip.itemCount === 0} />
        </div>
      </div>
      {editingTrip && (
        <EditTripForm trip={trip} onClose={() => setEditingTrip(false)}
          onSave={async input => {
            // A new start date drops every planned time on the server.
            const failure = await change(() => tripApi.update(token, tripId, { ...input, version: trip.version }), input.startDate === trip.startDate ? [] : trip.days.filter(isTimed).map(day => day.id));
            if (!failure) setEditingTrip(false);
            return failure;
          }}
          onDelete={async () => {
            try { await tripApi.remove(token, tripId); } catch (e) { return errorText(e); }
            router.push('/trips');
            return null;
          }} />
      )}
      <div className="mt-4 space-y-2">
        <ErrorNote message={error} />
        {stayMissing && !trip.days.some(day => day.items.some(item => item.type === 'HOTEL_STAY')) && (
          <ErrorNote message={'Chuyến đi đã được lưu, nhưng chưa thêm được khách sạn bạn chọn. Hãy chọn lại ở mục "Gợi ý chỗ ở".'} />
        )}
      </div>

      <p className="mt-3 text-xs text-[#656F81]">Kéo <span className="font-semibold" aria-hidden="true">⠿</span> để đổi thứ tự hoặc chuyển mục sang ngày khác. Bấm bút chì để sửa giờ, ngày và ghi chú.</p>
      {busy && <p role="status" className="mt-2 text-sm text-[#656F81]">Đang lưu…</p>}
      <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
      <DragBoard dayKeys={days.map(day => day.id)} onDrop={drop} nameOf={id => { const item = days.flatMap(d => d.items).find(i => i.id === id); return item ? itemName(item) : ''; }}>
      {({ draggedId, target }) => (
      <ol className="space-y-4">
        {days.map(day => {
          const dropIndex = target?.dayKey === day.id ? target.index : null;
          const warnings = [...(preview ? [] : timeOverlaps(day)), ...(problems[day.id] ?? [])];
          const others = day.items.filter(item => item.id !== draggedId);
          return (
          <DaySection key={day.id} day={day} over={dropIndex !== null}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Ngày {day.dayIndex + 1} <span className="font-normal text-[#656F81]">· {formatDate(day.date)}</span></h2>
              <div className="flex flex-wrap gap-2">
                {day.items.some(isPlace) && (
                  <button type="button" className={secondaryButton} disabled={busy} title="Tính giờ tham quan theo thứ tự, giờ mở cửa và thời gian di chuyển"
                    onClick={() => mutate(async () => undefined, [day.id])}><Clock className="h-4 w-4" />Tính giờ</button>
                )}
                <button type="button" className={secondaryButton} onClick={() => { setAddError(null); setOpenDay(openDay === day.id ? null : day.id); }}>
                  <Plus className="h-4 w-4" />Thêm vào ngày
                </button>
              </div>
            </div>
            {warnings.length > 0 && (
              <ul className="mt-3 list-inside list-disc rounded-xl bg-[#FFF4E5] px-3 py-2 text-sm text-[#9A5B00]">{warnings.map(text => <li key={text}>{text}</li>)}</ul>
            )}
            {day.items.length === 0 && <p className="mt-3 text-sm text-[#656F81]">Chưa có mục nào trong ngày này.</p>}
            <ul className="mt-3 space-y-2">
              {day.items.map((item, index) => (
                <Fragment key={item.id}>
                {dropIndex !== null && others[dropIndex] === item && <DropLine />}
                <TripItemCard item={item} days={trip.days} busy={busy} selected={selected.has(item.id)}
                  canMoveUp={index > 0} canMoveDown={index < day.items.length - 1}
                  onSelect={checked => setSelected(current => { const next = new Set(current); if (checked) next.add(item.id); else next.delete(item.id); return next; })}
                  onMove={delta => reorder(day.items, day.id, item.id, delta)}
                  onDelete={() => { forgetProblems(day.id); void mutate(() => tripApi.removeItem(token, tripId, item.id)); }}
                  onRequired={required => mutate(() => tripApi.updateItem(token, tripId, item.id, { version: item.version, required }))}
                  onEdit={update => editItem(item, update)} />
                </Fragment>
              ))}
              {dropIndex !== null && dropIndex >= others.length && <DropLine />}
            </ul>
            {openDay === day.id && <AddItemPanel date={day.date} error={addError} onAdd={input => addItem(day.id, input)} onClose={() => setOpenDay(null)} />}
          </DaySection>
          );
        })}
      </ol>
      )}
      </DragBoard>
      {suggesting && (
        <StaySuggestions checkIn={nights.checkIn} checkOut={nights.checkOut} center={center} destination={trip.destination} stops={stops} busy={busy}
          stay={onlyStay && { ...onlyStay.selection, hotelName: onlyStay.display.hotelName, roomTypeName: onlyStay.display.roomTypeName, checkIn: onlyStay.selection.checkInDate, checkOut: onlyStay.selection.checkOutDate, rooms: onlyStay.selection.quantity, totalPerNight: null }}
          stayHint="Đã có trong chuyến đi, chưa giữ phòng. Chọn nơi khác bên dưới để thay."
          onChoose={chooseStay} onRemove={() => { if (onlyStay) void mutate(() => tripApi.removeItem(token, tripId, onlyStay.id)); }} />
      )}
      </div>

      <div className="sticky bottom-0 mt-6 space-y-3 border-t border-[#DDDFE3] bg-[#F7F8FA] py-4">
        {checkingOut ? (
          <CheckoutPanel contact={contact} onChange={setContact} count={chosen.length} busy={busy} error={checkoutError}
            onSubmit={checkout} onCancel={() => { setCheckingOut(false); setCheckoutError(null); }} />
        ) : (
          <>
            <ErrorNote message={checkoutError} />
            {/* Left-aligned, because the chat button floats over the right end of this bar. */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <p className="text-sm text-[#383E48]">
              {sellableCount === 0 ? 'Thêm khách sạn, xe khách hoặc tour để đặt cả chuyến trong một lần thanh toán.'
                : `Đã chọn ${chosen.length}/${sellableCount} dịch vụ để đặt.`}
            </p>
            <button type="button" className={primaryButton} disabled={chosen.length === 0}
              onClick={() => { setCheckoutError(null); setCheckingOut(true); }}><ShoppingCart className="h-4 w-4" />Đặt gói chuyến đi</button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

export default function TripPage() {
  const { id } = useParams<{ id: string }>();
  return <RequireLogin wide>{session => <TripBuilder session={session} tripId={id} />}</RequireLogin>;
}
