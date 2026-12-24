'use client';

import DragBoard from '@/components/trips/DragBoard';
import PlanDay, { type DayActions } from '@/components/trips/plan/PlanDay';
import type { ItineraryDay } from '@/types/itinerary';

export default function PlanBoard({ days, locked, busy, stale, actions, onDrop }: {
  days: ItineraryDay[]; locked: ReadonlySet<string>; busy: boolean; stale: boolean; actions: DayActions; onDrop: (placeId: string, date: string, index: number) => void;
}) {
  const dates = days.map(day => day.date);
  return (
    <DragBoard dayKeys={dates} onDrop={onDrop} nameOf={id => days.flatMap(day => day.stops).find(stop => stop.placeId === id)?.name ?? ''}>
      {({ draggedId, target }) => (
        <div className="space-y-4">
          {days.map((day, i) => (
            <PlanDay key={day.date} day={day} index={i} dates={dates} locked={locked} busy={busy} stale={stale} actions={actions}
              draggedId={draggedId} dropIndex={target?.dayKey === day.date ? target.index : null} />
          ))}
        </div>
      )}
    </DragBoard>
  );
}
