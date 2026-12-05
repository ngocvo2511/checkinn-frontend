'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, CalendarDays, Plus, ShoppingCart } from 'lucide-react';
import { tripApi } from '@/lib/api/trips';
import { orderApi, newIdempotencyKey } from '@/lib/api/orders';
import { userApi } from '@/lib/api/users';
import { TravelApiError } from '@/lib/api/travel-request';
import { checkoutItemIds, createCheckoutAttempt, isCheckoutEligible, isSellableItem, moveId } from '@/lib/trips/flow';
import type { OrderContact } from '@/types/order';
import type { TripDetail, TripItem, TripItemInput } from '@/types/trip';
import RequireLogin from '@/components/trips/RequireLogin';
import AddItemPanel from '@/components/trips/AddItemPanel';
import CheckoutPanel from '@/components/trips/CheckoutPanel';
import TripItemCard from '@/components/trips/TripItemCard';
import { ErrorNote, StateMessage, card, errorText, formatDate, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

type Session = { token: string; userId: string; fullName: string; email: string };

function TripBuilder({ session, tripId }: { session: Session; tripId: string }) {
  const { token } = session;
  const router = useRouter();
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  // Held here so it survives the form closing and reopening; a resubmit with the same input then reuses its key.
  const [contact, setContact] = useState<OrderContact>({ fullName: session.fullName, email: session.email, phone: '' });
  const attempt = useRef(createCheckoutAttempt(newIdempotencyKey));

  const reload = useCallback(async () => {
    try {
      const fresh = await tripApi.get(token, tripId);
      setTrip(fresh);
      setSelected(current => {
        const eligible = new Set(fresh.days.flatMap(d => d.items).filter(isCheckoutEligible).map(i => i.id));
        return new Set([...current].filter(id => eligible.has(id)));
      });
    } catch (e) {
      if (e instanceof TravelApiError && e.code === 'NOT_FOUND') setMissing(true);
      else setError(errorText(e));
    }
  }, [token, tripId]);

  useEffect(() => { void reload(); }, [reload]);

  useEffect(() => {
    let current = true;
    userApi.getOwnProfile(token).then(profile => {
      if (current && profile.phone) setContact(c => (c.phone ? c : { ...c, phone: profile.phone!.replace(/[\s.-]/g, '') }));
    }).catch(() => { /* Prefill is a convenience; the guest can type the number. */ });
    return () => { current = false; };
  }, [token]);

  async function mutate(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try { await action(); await reload(); } catch (e) { setError(errorText(e)); await reload(); } finally { setBusy(false); }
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
    mutate(() => tripApi.reorderDay(token, tripId, dayId, moveId(dayItems.map(i => i.id), id, delta)));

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
      </div>
      <div className="mt-4"><ErrorNote message={error} /></div>

      <ol className="mt-4 space-y-4">
        {trip.days.map(day => (
          <li key={day.id} className={card} aria-label={`Ngày ${day.dayIndex + 1}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Ngày {day.dayIndex + 1} <span className="font-normal text-[#656F81]">· {formatDate(day.date)}</span></h2>
              <button type="button" className={secondaryButton} onClick={() => { setAddError(null); setOpenDay(openDay === day.id ? null : day.id); }}>
                <Plus className="h-4 w-4" />Thêm vào ngày
              </button>
            </div>
            {day.items.length === 0 && <p className="mt-3 text-sm text-[#656F81]">Chưa có mục nào trong ngày này.</p>}
            <ul className="mt-3 space-y-2">
              {day.items.map((item, index) => (
                <TripItemCard key={item.id} item={item} busy={busy} selected={selected.has(item.id)}
                  canMoveUp={index > 0} canMoveDown={index < day.items.length - 1}
                  onSelect={checked => setSelected(current => { const next = new Set(current); if (checked) next.add(item.id); else next.delete(item.id); return next; })}
                  onMove={delta => reorder(day.items, day.id, item.id, delta)}
                  onDelete={() => mutate(() => tripApi.removeItem(token, tripId, item.id))}
                  onRequired={required => mutate(() => tripApi.updateItem(token, tripId, item.id, { version: item.version, required }))} />
              ))}
            </ul>
            {openDay === day.id && <AddItemPanel date={day.date} error={addError} onAdd={input => addItem(day.id, input)} onClose={() => setOpenDay(null)} />}
          </li>
        ))}
      </ol>

      <div className="sticky bottom-0 mt-6 space-y-3 border-t border-[#DDDFE3] bg-[#F7F8FA] py-4">
        {checkingOut ? (
          <CheckoutPanel contact={contact} onChange={setContact} count={chosen.length} busy={busy} error={checkoutError}
            onSubmit={checkout} onCancel={() => { setCheckingOut(false); setCheckoutError(null); }} />
        ) : (
          <>
            <ErrorNote message={checkoutError} />
            <div className="flex flex-wrap items-center justify-between gap-3">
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
  return <RequireLogin>{session => <TripBuilder session={session} tripId={id} />}</RequireLogin>;
}
