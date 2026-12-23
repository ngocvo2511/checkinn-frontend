'use client';

import { useState, type ReactNode } from 'react';
import { DndContext, DragOverlay, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type Collision, type CollisionDetection } from '@dnd-kit/core';
import { GripVertical } from 'lucide-react';

/** Where a dragged row would land: a day, and a position counted without the row itself. */
export interface DropTarget { dayKey: string; index: number }
export interface DragState { draggedId: string | null; target: DropTarget | null }

const dayTarget = (dayKey: string) => `day:${dayKey}`;

// The handle is hidden from screen readers, and the default messages are English ones with raw ids.
const silent = { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined };

/** The day under the pointer, and the position given by how many of its other rows lie above the pointer. */
const dropTarget: CollisionDetection = args => {
  const pointer = args.pointerCoordinates;
  const day = pointerWithin(args).find(hit => String(hit.id).startsWith('day:'));
  if (!pointer || !day) return [];
  const above = args.droppableContainers.filter(({ id, data }) => {
    const rect = args.droppableRects.get(id);
    return rect && data.current?.rowId !== undefined && data.current.rowId !== args.active.id
      && dayTarget(data.current.dayKey) === day.id && rect.top + rect.height / 2 < pointer.y;
  });
  return [{ id: day.id, data: { index: above.length } }];
};

export const useDayDrop = (dayKey: string) => useDroppable({ id: dayTarget(dayKey) }).setNodeRef;

export function useDragRow(dayKey: string, rowId: string, disabled: boolean) {
  const { setNodeRef: boxRef, listeners, isDragging } = useDraggable({ id: rowId, disabled });
  const { setNodeRef: rowRef } = useDroppable({ id: `row:${rowId}`, data: { dayKey, rowId } });
  return { boxRef, rowRef, isDragging, listeners };
}

/** Pointer only: each page offers the same moves from the keyboard. */
export function DragHandle({ listeners, disabled }: { listeners: ReturnType<typeof useDragRow>['listeners']; disabled: boolean }) {
  return (
    <span {...listeners} aria-hidden="true" data-testid="drag-handle" title="Kéo để đổi thứ tự hoặc chuyển ngày"
      className={`-ml-1 flex w-6 shrink-0 touch-none select-none items-center justify-center self-stretch rounded-lg text-[#98A1B2] ${disabled ? 'opacity-30' : 'cursor-grab hover:bg-[#F1F2F3] active:cursor-grabbing'}`}><GripVertical className="h-5 w-5" /></span>
  );
}

export const DropLine = () => <li aria-hidden="true" data-testid="drop-line" className="my-1 h-1 rounded-full bg-[#0057FF]" />;

export default function DragBoard({ dayKeys, nameOf, onDrop, children }: {
  dayKeys: string[]; nameOf: (rowId: string) => string; onDrop: (rowId: string, dayKey: string, index: number) => void; children: (state: DragState) => ReactNode;
}) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  // A small distance first, so that a tap on the handle does not start a drag.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const targetOf = (collisions: Collision[] | null): DropTarget | null => {
    const hit = collisions?.[0];
    const dayKey = dayKeys.find(key => dayTarget(key) === hit?.id);
    return dayKey ? { dayKey, index: hit?.data?.index as number } : null;
  };
  const end = () => { setDraggedId(null); setTarget(null); };

  return (
    <DndContext sensors={sensors} collisionDetection={dropTarget} accessibility={{ announcements: silent }}
      onDragStart={event => setDraggedId(String(event.active.id))}
      onDragMove={({ collisions }) => {
        const next = targetOf(collisions);
        setTarget(current => current?.dayKey === next?.dayKey && current?.index === next?.index ? current : next);
      }}
      onDragCancel={end}
      onDragEnd={({ active, collisions }) => {
        const dropped = targetOf(collisions);
        end();
        if (dropped) onDrop(String(active.id), dropped.dayKey, dropped.index);
      }}>
      {children({ draggedId, target })}
      <DragOverlay dropAnimation={null}>
        {draggedId && (
          <div className="flex items-center gap-3 rounded-xl border border-[#0057FF] bg-white p-3 shadow-lg">
            <GripVertical className="h-5 w-5 shrink-0 text-[#0057FF]" /><span className="truncate font-semibold">{nameOf(draggedId)}</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
