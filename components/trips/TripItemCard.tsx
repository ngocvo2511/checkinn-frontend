'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, BedDouble, Bus, MapPin, Mountain, Pencil, StickyNote, Trash2 } from 'lucide-react';
import { formatVnd } from '@/lib/api/travel-request';
import { isCheckoutEligible, isSellableItem } from '@/lib/trips/flow';
import type { TripDay, TripItem, TripItemUpdate } from '@/types/trip';
import { DragHandle, useDragRow } from '@/components/trips/DragBoard';
import EditItemForm from '@/components/trips/EditItemForm';
import { formatDate, formatTime } from '@/components/travel/TravelShell';

function describe(item: TripItem): { icon: typeof MapPin; title: string; detail: string } {
  switch (item.type) {
    case 'PLACE': return { icon: MapPin, title: item.title ?? item.display.name, detail: item.display.address ?? '' };
    case 'NOTE': return { icon: StickyNote, title: item.title ?? 'Ghi chú', detail: item.note ?? '' };
    case 'HOTEL_STAY': {
      const s = item.selection;
      return { icon: BedDouble, title: `${item.display.hotelName} · ${item.display.roomTypeName}`,
        detail: `${formatDate(s.checkInDate)} → ${formatDate(s.checkOutDate)} · ${s.quantity} phòng · ${s.adults + s.children} khách` };
    }
    case 'BUS_DEPARTURE': {
      const d = item.display;
      return { icon: Bus, title: `${d.originCityName} → ${d.destinationCityName}`,
        detail: `${formatTime(d.departureAt)} · ghế ${item.selection.seatCodes.join(', ')} · ${formatVnd(d.seatPrice * item.selection.seatCodes.length)}` };
    }
    case 'TOUR_DEPARTURE': {
      const d = item.display;
      return { icon: Mountain, title: d.tourTitle, detail: `${formatDate(d.startDate)} · ${item.selection.slots} khách · ${formatVnd(d.unitPrice * item.selection.slots)}` };
    }
  }
}

export default function TripItemCard({ item, days, selected, canMoveUp, canMoveDown, busy, onSelect, onMove, onDelete, onRequired, onEdit }: {
  item: TripItem;
  days: TripDay[];
  selected: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  busy: boolean;
  onSelect: (checked: boolean) => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
  onRequired: (required: boolean) => void;
  onEdit: (update: TripItemUpdate) => Promise<string | null>;
}) {
  const [editing, setEditing] = useState(false);
  const { boxRef, rowRef, listeners, isDragging } = useDragRow(item.dayId, item.id, busy || editing);
  const { icon: Icon, title, detail } = describe(item);
  const sellable = isSellableItem(item);
  return (
    <li ref={rowRef} className={`rounded-xl border border-[#DDDFE3] bg-white p-3 ${isDragging ? 'opacity-40' : ''}`} data-testid={`item-${item.type}`}>
      <div ref={boxRef} className="flex flex-wrap items-start gap-3">
      <DragHandle listeners={listeners} disabled={busy || editing} />
      {sellable && (
        <input type="checkbox" className="mt-1 h-4 w-4" aria-label={`Chọn ${title} để đặt`} checked={selected}
          disabled={!isCheckoutEligible(item)} onChange={e => onSelect(e.target.checked)} />
      )}
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#0057FF]" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        {item.plannedStart && item.plannedEnd && <p className="text-sm font-medium text-[#0057FF]">{item.plannedStart} – {item.plannedEnd}</p>}
        {detail && <p className="text-sm text-[#656F81]">{detail}</p>}
        {item.note && item.type !== 'NOTE' && <p className="whitespace-pre-line text-sm text-[#383E48]">{item.note}</p>}
        {sellable && (
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={item.required} disabled={busy} onChange={e => onRequired(e.target.checked)} />Bắt buộc
            </label>
            {item.activeOrderId && (
              <Link href={`/orders/${item.activeOrderId}/checkout`} className="rounded-full bg-[#FFF4E5] px-2.5 py-0.5 text-xs font-semibold text-[#9A5B00]">
                Đang nằm trong một đơn
              </Link>
            )}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={`Sửa ${title}`} aria-expanded={editing} disabled={busy} onClick={() => setEditing(open => !open)} className="rounded p-1.5 hover:bg-[#F1F2F3] disabled:opacity-30"><Pencil className="h-4 w-4" /></button>
        <button type="button" aria-label="Chuyển lên" disabled={!canMoveUp || busy} onClick={() => onMove(-1)} className="rounded p-1.5 hover:bg-[#F1F2F3] disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
        <button type="button" aria-label="Chuyển xuống" disabled={!canMoveDown || busy} onClick={() => onMove(1)} className="rounded p-1.5 hover:bg-[#F1F2F3] disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
        <button type="button" aria-label="Xóa mục" disabled={busy} onClick={onDelete} className="rounded p-1.5 text-[#B42318] hover:bg-[#FDECEC] disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
      </div>
      </div>
      {editing && <EditItemForm item={item} days={days} onSave={onEdit} onClose={() => setEditing(false)} />}
    </li>
  );
}
