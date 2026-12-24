'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import type { Itinerary } from '@/types/itinerary';

const Inner = dynamic(() => import('./PlanMapInner'), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-sm text-[#656F81]">Đang tải bản đồ…</div>,
});

const chip = (active: boolean) => `rounded-full px-3 py-1 text-xs font-medium ${active ? 'bg-[#0057FF] text-white' : 'bg-white text-[#383E48] hover:bg-[#F1F2F3]'}`;

export default function PlanMap({ plan, baseName }: { plan: Itinerary; baseName?: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const date = plan.days.some(day => day.date === selected) ? selected : null;
  return (
    <section aria-label="Bản đồ lịch trình">
      <div className="mb-2 flex flex-wrap gap-2">
        <button type="button" aria-pressed={date === null} className={chip(date === null)} onClick={() => setSelected(null)}>Tất cả</button>
        {plan.days.map((day, i) => <button key={day.date} type="button" aria-pressed={date === day.date} className={chip(date === day.date)} onClick={() => setSelected(day.date)}>Ngày {i + 1}</button>)}
      </div>
      <div className="h-[320px] overflow-hidden rounded-2xl border border-[#DDDFE3] bg-[#F1F2F3] lg:h-[480px]" data-testid="plan-map"><Inner plan={plan} date={date} baseName={baseName} /></div>
      <p className="mt-1 text-xs text-[#656F81]">Đường nối chỉ thể hiện thứ tự các điểm, không phải đường đi thực tế.</p>
    </section>
  );
}
