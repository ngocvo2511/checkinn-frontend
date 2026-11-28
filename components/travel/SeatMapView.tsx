'use client';

import type { Seat, SeatMap } from '@/types/travel';

const TONES: Record<Seat['status'], string> = {
  AVAILABLE: 'border-[#B8C7E8] bg-white text-[#1F2226] hover:border-[#0057FF]',
  UNAVAILABLE: 'cursor-not-allowed border-[#DDDFE3] bg-[#E9EBEE] text-[#9AA1AD]',
  HELD: 'cursor-not-allowed border-[#F5C26B] bg-[#FFF4E5] text-[#9A5B00]',
  SOLD: 'cursor-not-allowed border-[#DDDFE3] bg-[#D7DBE0] text-[#656F81]',
};

/**
 * Renders a fixed layout deck by deck. Selection is only offered when onToggle is given and the seat is free;
 * selecting never reserves anything, holds are taken by the order flow at checkout.
 */
export default function SeatMapView({ map, selected = [], onToggle, maxSelected = 10 }: {
  map: SeatMap;
  selected?: string[];
  onToggle?: (code: string) => void;
  maxSelected?: number;
}) {
  const decks = Array.from({ length: map.decks }, (_, i) => i + 1);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-6">
        {decks.map(deck => (
          <div key={deck}>
            {map.decks > 1 && <p className="mb-2 text-xs font-semibold uppercase text-[#656F81]">{deck === 1 ? 'Tầng dưới' : 'Tầng trên'}</p>}
            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${map.columns}, 2.75rem)` }}>
              {map.seats.filter(seat => seat.deck === deck).map(seat => {
                const isSelected = selected.includes(seat.code);
                const free = seat.status === 'AVAILABLE';
                const canPick = !!onToggle && free && (isSelected || selected.length < maxSelected);
                return (
                  <button key={seat.code} type="button" disabled={!canPick && !isSelected}
                    aria-pressed={onToggle ? isSelected : undefined}
                    aria-label={`Ghế ${seat.code}${free ? '' : ', không còn trống'}`}
                    style={{ gridColumn: seat.column, gridRow: seat.row }}
                    onClick={() => onToggle?.(seat.code)}
                    className={`h-10 rounded-lg border text-xs font-semibold transition-colors ${isSelected ? 'border-[#0057FF] bg-[#0057FF] text-white' : TONES[seat.status]} ${!onToggle && free ? 'cursor-default hover:border-[#B8C7E8]' : ''}`}>
                    {seat.code}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <ul className="flex flex-wrap gap-4 text-xs text-[#656F81]">
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-[#B8C7E8] bg-white" />Còn trống</li>
        {onToggle && <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-[#0057FF]" />Đang chọn</li>}
        {map.seats.some(s => s.status === 'UNAVAILABLE') && <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-[#E9EBEE]" />Không còn trống</li>}
        {map.seats.some(s => s.status === 'HELD') && <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-[#FFF4E5]" />Đang giữ chỗ</li>}
        {map.seats.some(s => s.status === 'SOLD') && <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-[#D7DBE0]" />Đã bán</li>}
      </ul>
    </div>
  );
}
