'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import PlacePicker, { type PickedPlace } from '@/components/community/PlacePicker';
import { card, inputClass, primaryButton } from '@/components/travel/TravelShell';
import { PAST_DATE_MESSAGE, isPastDay } from '@/lib/booking/bookable-date';
import { vietnamToday } from '@/lib/booking/stay-lifecycle';
import { datesBetween } from '@/lib/trips/flow';
import { MAX_MUST_VISIT, MAX_PLAN_DAYS, PACE_LABELS, THEME_LABELS } from '@/lib/trips/itinerary';
import { PACES, THEMES, type ItineraryBase, type Pace, type PlanRequest, type Theme } from '@/types/itinerary';
import BasePicker from './BasePicker';

export default function PlanForm({ initial, initialMustVisit, busy, onSubmit }: {
  initial: PlanRequest | null;
  initialMustVisit: PickedPlace[];
  busy: boolean;
  onSubmit: (request: PlanRequest) => void;
}) {
  const [base, setBase] = useState<ItineraryBase | null>(initial?.base ?? null);
  const [startDate, setStartDate] = useState(initial?.startDate ?? '');
  const [endDate, setEndDate] = useState(initial?.endDate ?? '');
  const [dayStart, setDayStart] = useState(initial?.dayStart ?? '08:00');
  const [dayEnd, setDayEnd] = useState(initial?.dayEnd ?? '21:00');
  const [firstDayStart, setFirstDayStart] = useState(initial?.firstDayStart ?? '');
  const [lastDayEnd, setLastDayEnd] = useState(initial?.lastDayEnd ?? '');
  const [pace, setPace] = useState<Pace>(initial?.pace ?? 'BALANCED');
  const [interests, setInterests] = useState<Theme[]>(initial?.interests ?? []);
  const [meals, setMeals] = useState(initial?.meals ?? true);
  const [mustVisit, setMustVisit] = useState<PickedPlace[]>(initialMustVisit);

  const ordered = startDate !== '' && endDate !== '' && endDate >= startDate;
  const days = ordered ? datesBetween(startDate, endDate).length : 0;
  const tooLong = days > MAX_PLAN_DAYS;
  const badHours = dayStart !== '' && dayEnd !== '' && dayEnd <= dayStart;
  const past = isPastDay(startDate);
  const valid = base !== null && days > 0 && !tooLong && !past && dayStart !== '' && dayEnd !== '' && !badHours;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || busy) return;
    const mustVisitPlaceIds = mustVisit.map(place => place.id);
    // Edits made to the draft still apply when only the request changed, not when the trip goes somewhere else.
    const edits = initial && initial.base.latitude === base.latitude && initial.base.longitude === base.longitude
      ? { radiusKm: initial.radiusKm, lockedPlaceIds: initial.lockedPlaceIds, excludedPlaceIds: initial.excludedPlaceIds?.filter(id => !mustVisitPlaceIds.includes(id)) } : {};
    onSubmit({ ...edits, base, startDate, endDate, dayStart, dayEnd, pace, interests, meals, mustVisitPlaceIds,
      ...(firstDayStart ? { firstDayStart } : {}), ...(lastDayEnd ? { lastDayEnd } : {}) });
  }

  const toggle = (theme: Theme) => setInterests(current => current.includes(theme) ? current.filter(t => t !== theme) : [...current, theme]);

  return (
    <form onSubmit={submit} className={`${card} space-y-5`}>
      <div>
        <label htmlFor={base ? undefined : 'plan-base'} className="mb-1 block text-sm font-medium">Điểm đến hoặc nơi bạn ở</label>
        <BasePicker value={base} onChange={setBase} />
        <p className="mt-1 text-xs text-[#656F81]">Mỗi ngày bắt đầu và kết thúc tại điểm này.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="plan-start" className="mb-1 block text-sm font-medium">Ngày đi</label>
          <input id="plan-start" type="date" className={inputClass} min={vietnamToday()} value={startDate}
            onChange={e => { setStartDate(e.target.value); if (!endDate || endDate < e.target.value) setEndDate(e.target.value); }} />
        </div>
        <div>
          <label htmlFor="plan-end" className="mb-1 block text-sm font-medium">Ngày về</label>
          <input id="plan-end" type="date" className={inputClass} min={startDate || vietnamToday()} value={endDate} onChange={e => setEndDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="plan-day-start" className="mb-1 block text-sm font-medium">Bắt đầu mỗi ngày</label>
          <input id="plan-day-start" type="time" className={inputClass} value={dayStart} onChange={e => setDayStart(e.target.value)} />
        </div>
        <div>
          <label htmlFor="plan-day-end" className="mb-1 block text-sm font-medium">Kết thúc mỗi ngày</label>
          <input id="plan-day-end" type="time" className={inputClass} value={dayEnd} onChange={e => setDayEnd(e.target.value)} />
        </div>
        <div>
          <label htmlFor="plan-first-start" className="mb-1 block text-sm font-medium">Giờ đến ngày đầu <span className="font-normal text-[#656F81]">(nếu khác)</span></label>
          <input id="plan-first-start" type="time" className={inputClass} value={firstDayStart} onChange={e => setFirstDayStart(e.target.value)} />
        </div>
        <div>
          <label htmlFor="plan-last-end" className="mb-1 block text-sm font-medium">Giờ về ngày cuối <span className="font-normal text-[#656F81]">(nếu khác)</span></label>
          <input id="plan-last-end" type="time" className={inputClass} value={lastDayEnd} onChange={e => setLastDayEnd(e.target.value)} />
        </div>
      </div>
      {past && <p role="alert" className="text-sm text-[#B42318]">{PAST_DATE_MESSAGE}</p>}
      {tooLong && <p role="alert" className="text-sm text-[#B42318]">Lịch trình gợi ý chỉ hỗ trợ tối đa {MAX_PLAN_DAYS} ngày.</p>}
      {badHours && <p role="alert" className="text-sm text-[#B42318]">Giờ kết thúc phải sau giờ bắt đầu.</p>}
      <div>
        <label htmlFor="plan-pace" className="mb-1 block text-sm font-medium">Nhịp độ</label>
        <select id="plan-pace" className={inputClass} value={pace} onChange={e => setPace(e.target.value as Pace)}>
          {PACES.map(p => <option key={p} value={p}>{PACE_LABELS[p]}</option>)}
        </select>
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Bạn thích gì? <span className="font-normal text-[#656F81]">(không bắt buộc)</span></legend>
        <div className="flex flex-wrap gap-2">
          {THEMES.filter(theme => theme !== 'ATTRACTION').map(theme => (
            <button key={theme} type="button" aria-pressed={interests.includes(theme)} onClick={() => toggle(theme)}
              className={`rounded-full border px-3 py-1.5 text-sm ${interests.includes(theme) ? 'border-[#0057FF] bg-[#0057FF] text-white' : 'border-[#DDDFE3] bg-white text-[#383E48] hover:bg-[#F1F2F3]'}`}>
              {THEME_LABELS[theme]}
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <p className="mb-1 text-sm font-medium">Nơi nhất định phải đến <span className="font-normal text-[#656F81]">(không bắt buộc)</span></p>
        {mustVisit.length > 0 && (
          <ul className="mb-2 flex flex-wrap gap-2">
            {mustVisit.map(place => (
              <li key={place.id} className="inline-flex items-center gap-1 rounded-full bg-[#E8EFFC] py-1 pl-3 pr-1 text-sm text-[#0B2E68]">
                {place.name}
                <button type="button" aria-label={`Bỏ ${place.name}`} onClick={() => setMustVisit(current => current.filter(p => p.id !== place.id))} className="rounded-full p-1 hover:bg-white/60"><X className="h-3.5 w-3.5" /></button>
              </li>
            ))}
          </ul>
        )}
        {mustVisit.length < MAX_MUST_VISIT && (
          <PlacePicker value={null} inputId="plan-must-visit" label="Tìm nơi nhất định phải đến" failureMessage="Chưa tìm được địa điểm lúc này. Vui lòng thử lại."
            onChange={place => { if (place) setMustVisit(current => current.some(p => p.id === place.id) ? current : [...current, place]); }} />
        )}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={meals} onChange={e => setMeals(e.target.checked)} />Xếp cả bữa trưa và bữa tối
      </label>
      <button type="submit" className={primaryButton} disabled={!valid || busy}>{busy ? 'Đang lập lịch trình…' : 'Gợi ý lịch trình'}</button>
    </form>
  );
}
