'use client';

import { useRouter } from 'next/navigation';
import { DRAFT_OPENED_EVENT, MEAL_LABELS, REASON_LABELS, duration, loadDraft, storeDraft } from '@/lib/trips/itinerary';
import type { ItineraryDraft } from '@/types/itinerary';

const tabStorage = () => { try { return window.sessionStorage; } catch { return null; } };
const day = (value: string) => { const [y, m, d] = value.split('-'); return `${d}/${m}/${y}`; };

/** Hands the draft to the plan page of this account. Edits already made there are replaced only after a confirmation. */
export function OpenItinerary({ draft, userId, active }: { draft: ItineraryDraft; userId: string; active: boolean }) {
  const router = useRouter();
  const open = () => {
    const storage = tabStorage();
    const edited = loadDraft(storage, userId);
    if (edited && JSON.stringify(edited) !== JSON.stringify(draft)
      && !window.confirm('Bản nháp đang có ở trang Gợi ý lịch trình sẽ được thay bằng lịch trình này. Tiếp tục?')) return;
    if (!storeDraft(storage, userId, draft)) return;
    window.dispatchEvent(new Event(DRAFT_OPENED_EVENT));
    router.push('/trips/plan');
  };
  return <button type="button" disabled={!active} onClick={open} className="rounded-lg bg-[#0057FF] px-3 py-2 text-sm font-medium text-white disabled:opacity-40">Mở để chỉnh và lưu</button>;
}

export default function AgentItineraryCard({ draft, userId, active }: { draft: ItineraryDraft; userId: string; active: boolean }) {
  const { plan } = draft;
  const stops = plan.days.flatMap(d => d.stops);
  const assumed = stops.some(s => s.hoursSource === 'ASSUMED');
  const estimated = stops.some(s => s.travelEstimated) || plan.days.some(d => d.returnTravelEstimated);
  return (
    <article className="space-y-2 rounded-xl border border-[#DDDFE3] bg-white p-3 text-sm" data-testid="agent-itinerary-card" aria-label="Lịch trình gợi ý">
      <p className="font-semibold">{plan.base.label || 'Lịch trình gợi ý'} · {plan.days.length} ngày</p>
      {plan.days.map((d, i) => (
        <details key={d.date} open={i === 0}>
          <summary className="cursor-pointer font-medium">Ngày {i + 1} · {day(d.date)} · {d.stops.filter(s => s.kind === 'SIGHT').length} điểm</summary>
          <ol className="mt-1 space-y-1">
            {d.stops.map(s => (
              <li key={s.placeId} className="flex gap-2">
                <span className="shrink-0 tabular-nums text-slate-600">{s.start}–{s.end}</span>
                <span className="min-w-0 break-words">{s.mealType ? `${MEAL_LABELS[s.mealType]}: ` : ''}{s.name}{s.hoursSource === 'ASSUMED' && <span className="text-xs text-slate-600"> (giờ mở cửa giả định)</span>}</span>
              </li>
            ))}
            {d.stops.length === 0 && <li className="text-slate-600">Chưa có điểm nào.</li>}
          </ol>
          <p className="mt-1 text-xs text-slate-600">Di chuyển {duration(d.travelMinutes)}</p>
        </details>
      ))}
      {plan.unscheduled.map(p => <p key={p.placeId} className="text-xs text-amber-900">Chưa xếp được {p.name}: {REASON_LABELS[p.reason]}.</p>)}
      {assumed && <p className="text-xs text-slate-600">Giờ mở cửa giả định cần được kiểm tra trước khi đi.</p>}
      {estimated && <p className="text-xs text-slate-600">Một số thời gian di chuyển là ước lượng.</p>}
      <OpenItinerary draft={draft} userId={userId} active={active} />
      <p className="text-xs text-slate-600">Trợ lý không tự lưu chuyến đi. Dữ liệu địa điểm © những người đóng góp OpenStreetMap.</p>
    </article>
  );
}
