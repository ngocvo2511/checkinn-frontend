'use client';

import { Fragment, useState } from 'react';
import { ArrowDown, ArrowUp, Lock, LockOpen, Plus, Trash2, UtensilsCrossed } from 'lucide-react';
import PlacePicker from '@/components/community/PlacePicker';
import { DragHandle, DropLine, useDayDrop, useDragRow } from '@/components/trips/DragBoard';
import { card, formatDate } from '@/components/travel/TravelShell';
import { MEAL_LABELS, THEME_LABELS, VIOLATION_LABELS, duration, photoCreditUrl } from '@/lib/trips/itinerary';
import type { ItineraryDay, ItineraryStop } from '@/types/itinerary';

const iconButton = 'rounded-lg p-2 text-[#656F81] hover:bg-[#F1F2F3] disabled:opacity-30';
const badge = 'inline-flex rounded-full bg-[#F1F2F3] px-2 py-0.5 text-xs text-[#383E48]';

export interface DayActions {
  move: (placeId: string, delta: -1 | 1) => void;
  moveToDay: (placeId: string, date: string) => void;
  remove: (placeId: string) => void;
  toggleLock: (placeId: string) => void;
  add: (date: string, place: { id: string; category: string }) => void;
}

function travelText(minutes: number, estimated: boolean): string {
  return `Di chuyển ${duration(minutes)}${estimated ? ' (ước tính)' : ''}`;
}

function StopRow({ stop, number, first, last, dates, date, locked, busy, stale, actions }: {
  stop: ItineraryStop; number: number; first: boolean; last: boolean; dates: string[]; date: string; locked: boolean; busy: boolean; stale: boolean; actions: DayActions;
}) {
  const credit = photoCreditUrl(stop.coverImageUrl);
  const { boxRef, rowRef, listeners, isDragging } = useDragRow(date, stop.placeId, busy);
  return (
    <li data-testid="plan-stop" ref={rowRef} className={isDragging ? 'opacity-40' : ''}>
      <p className={`py-1 pl-10 text-xs text-[#656F81] ${stale ? 'invisible' : ''}`}>
        {travelText(stop.travelMinutes, stop.travelEstimated)}
        {stop.waitMinutes > 0 && ` · chờ mở cửa ${duration(stop.waitMinutes)}`}
        {stop.freeMinutes > 0 && ` · thời gian tự do ${duration(stop.freeMinutes)}`}
      </p>
      <div ref={boxRef} className={`flex gap-3 rounded-xl border p-3 ${stop.violations.length > 0 ? 'border-[#B42318] bg-[#FFF8F7]' : 'border-[#E8E9F1]'}`}>
        <DragHandle listeners={listeners} disabled={busy} />
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0057FF] text-xs font-semibold text-white">{number}</span>
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-medium text-[#0057FF] ${stale ? 'opacity-30' : ''}`}>{stop.start} – {stop.end}</p>
          <p className="font-semibold">{stop.name}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {stop.kind === 'MEAL'
              ? <span className={badge}><UtensilsCrossed className="mr-1 h-3.5 w-3.5" />{stop.mealType ? MEAL_LABELS[stop.mealType] : 'Bữa ăn'}</span>
              : stop.theme && <span className={badge}>{THEME_LABELS[stop.theme]}</span>}
            {stop.hoursSource === 'ASSUMED' && <span className="inline-flex rounded-full bg-[#FFF4E5] px-2 py-0.5 text-xs text-[#9A5B00]">Giờ mở cửa ước tính</span>}
          </div>
          {stop.violations.map(violation => <p key={violation} role="alert" className="mt-1 text-sm text-[#B42318]">{VIOLATION_LABELS[violation]}</p>)}
          {stop.descriptionUrl && <a href={stop.descriptionUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs text-[#0057FF] underline">Tìm hiểu thêm</a>}
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <button type="button" className={iconButton} disabled={busy || first} aria-label={`Đưa ${stop.name} lên trước`} onClick={() => actions.move(stop.placeId, -1)}><ArrowUp className="h-4 w-4" /></button>
            <button type="button" className={iconButton} disabled={busy || last} aria-label={`Đưa ${stop.name} xuống sau`} onClick={() => actions.move(stop.placeId, 1)}><ArrowDown className="h-4 w-4" /></button>
            {stop.kind === 'SIGHT' && (
              <button type="button" className={`${iconButton} ${locked ? 'text-[#0057FF]' : ''}`} disabled={busy} aria-pressed={locked} aria-label={`Giữ ${stop.name} khi lập lại`} onClick={() => actions.toggleLock(stop.placeId)}>
                {locked ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}
              </button>
            )}
            <button type="button" className={iconButton} disabled={busy} aria-label={`Bỏ ${stop.name}`} onClick={() => actions.remove(stop.placeId)}><Trash2 className="h-4 w-4" /></button>
            {dates.length > 1 && (
              <select aria-label={`Chuyển ${stop.name} sang ngày khác`} className="rounded-lg border border-[#DDDFE3] bg-white px-2 py-1 text-xs" disabled={busy} value={date} onChange={e => actions.moveToDay(stop.placeId, e.target.value)}>
                {dates.map((d, i) => <option key={d} value={d}>Ngày {i + 1}</option>)}
              </select>
            )}
          </div>
        </div>
        {stop.coverImageUrl && credit && (
          <figure className="hidden w-28 shrink-0 sm:block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={stop.coverImageUrl} alt={stop.name} loading="lazy" className="h-20 w-28 rounded-lg object-cover" />
            <figcaption className="mt-0.5 text-[10px] text-[#656F81]"><a href={credit} target="_blank" rel="noopener noreferrer" className="underline">Ảnh: Wikimedia Commons</a></figcaption>
          </figure>
        )}
      </div>
    </li>
  );
}

export default function PlanDay({ day, index, dates, locked, busy, stale, dropIndex, draggedId, actions }: {
  day: ItineraryDay; index: number; dates: string[]; locked: ReadonlySet<string>; busy: boolean; actions: DayActions;
  /** The stops are already in the new order but still carry the old times. */
  stale: boolean;
  /** Where a dragged stop would land, counted without that stop; null when it is not over this day. */
  dropIndex: number | null;
  draggedId: string | null;
}) {
  const [adding, setAdding] = useState(false);
  const setNodeRef = useDayDrop(day.date);
  const others = day.stops.filter(stop => stop.placeId !== draggedId);
  return (
    <section ref={setNodeRef} className={`${card} ${dropIndex !== null ? 'ring-2 ring-[#0057FF]' : ''}`} aria-label={`Ngày ${index + 1}`} data-testid="plan-day">
      <h2 className="font-semibold">Ngày {index + 1} · {formatDate(day.date)}</h2>
      {day.stops.length > 0 && <p className={`text-xs text-[#656F81] ${stale ? 'invisible' : ''}`}>{day.startTime} – {day.endTime} · di chuyển {duration(day.travelMinutes)}{day.waitMinutes > 0 ? ` · chờ ${duration(day.waitMinutes)}` : ''}</p>}
      {day.violations.map(violation => <p key={violation} role="alert" className="mt-1 text-sm text-[#B42318]">{VIOLATION_LABELS[violation]}</p>)}
      {day.stops.length === 0 ? <p className="mt-2 text-sm text-[#656F81]">Chưa có điểm nào trong ngày này.</p> : (
        <ol className="mt-1">
          {day.stops.map((stop, i) => (
            <Fragment key={stop.placeId}>
              {dropIndex !== null && others[dropIndex] === stop && <DropLine />}
              <StopRow stop={stop} number={i + 1} first={i === 0} last={i === day.stops.length - 1} dates={dates} date={day.date}
                locked={locked.has(stop.placeId)} busy={busy} stale={stale} actions={actions} />
            </Fragment>
          ))}
          {dropIndex !== null && dropIndex >= others.length && <DropLine />}
          <li className={`py-1 pl-10 text-xs text-[#656F81] ${stale ? 'invisible' : ''}`}>{travelText(day.returnTravelMinutes, day.returnTravelEstimated)} để về lại điểm xuất phát</li>
        </ol>
      )}
      {adding ? (
        <div className="mt-2">
          <PlacePicker value={null} inputId={`plan-add-${index}`} label={`Tìm địa điểm cho ngày ${index + 1}`} disabled={busy} failureMessage="Chưa tìm được địa điểm lúc này. Vui lòng thử lại."
            onChange={place => { if (place) { setAdding(false); actions.add(day.date, { id: place.id, category: place.category ?? '' }); } }} />
          <button type="button" className="mt-1 text-xs text-[#656F81] underline" onClick={() => setAdding(false)}>Đóng</button>
        </div>
      ) : <button type="button" disabled={busy} className="mt-2 inline-flex items-center gap-1 text-sm text-[#0057FF] disabled:opacity-40" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Thêm địa điểm</button>}
    </section>
  );
}
