'use client';

import { useState } from 'react';
import { BedDouble, Bus, Mountain } from 'lucide-react';
import { formatVnd } from '@/lib/api/travel-request';
import { canReplace, DROP_BLOCK_TEXT, dropBlock, FAILURE_TEXT, vietnamDate } from '@/lib/trips/flow';
import type { LegReplacement, LegState, OrderDetail, OrderLeg } from '@/types/order';
import { BusSelectionForm, HotelSelectionForm, TourSelectionForm } from '@/components/trips/SelectionForms';
import { formatDate, formatTime, secondaryButton } from '@/components/travel/TravelShell';

export const STATE_LABEL: Record<LegState, [string, string]> = {
  PENDING: ['Đang giữ chỗ…', 'bg-[#F1F5FF] text-[#0B2E68]'],
  HELD: ['Đã giữ chỗ', 'bg-[#E7F6EC] text-[#1E7B3A]'],
  HOLD_FAILED: ['Không giữ được chỗ', 'bg-[#FDECEC] text-[#B42318]'],
  DROPPED: ['Đã bỏ khỏi đơn', 'bg-[#F1F2F3] text-[#383E48]'],
  RELEASED: ['Đã nhả chỗ', 'bg-[#F1F2F3] text-[#383E48]'],
  CONFIRMED: ['Đã xác nhận', 'bg-[#E7F6EC] text-[#1E7B3A]'],
  CONFIRM_FAILED: ['Không xác nhận được', 'bg-[#FDECEC] text-[#B42318]'],
  CANCELLED: ['Đã hủy', 'bg-[#F1F2F3] text-[#383E48]'],
};

export function describeLeg(leg: OrderLeg): { icon: typeof Bus; title: string; detail: string } {
  switch (leg.type) {
    case 'HOTEL': {
      const s = leg.selection;
      return { icon: BedDouble, title: `${leg.display.hotelName} · ${leg.display.roomTypeName}`,
        detail: `${formatDate(s.checkInDate)} → ${formatDate(s.checkOutDate)} · ${s.quantity} phòng` };
    }
    case 'BUS':
      return { icon: Bus, title: `${leg.display.originCityName} → ${leg.display.destinationCityName}`,
        detail: `${formatDate(vietnamDate(leg.display.departureAt))} ${formatTime(leg.display.departureAt)} · ghế ${leg.selection.seatCodes.join(', ')}` };
    case 'TOUR':
      return { icon: Mountain, title: leg.display.tourTitle, detail: `${formatDate(leg.display.startDate)} · ${leg.selection.slots} khách` };
  }
}

function defaultDate(leg: OrderLeg): string {
  if (leg.type === 'HOTEL') return leg.selection.checkInDate;
  if (leg.type === 'BUS') return vietnamDate(leg.display.departureAt);
  return leg.display.startDate;
}

export default function LegCard({ order, leg, busy, onReplace, onDrop }: {
  order: OrderDetail;
  leg: OrderLeg;
  busy: boolean;
  onReplace: (legId: string, replacement: LegReplacement) => Promise<boolean>;
  onDrop: (legId: string) => Promise<boolean>;
}) {
  const { icon: Icon, title, detail } = describeLeg(leg);
  const [replacing, setReplacing] = useState(false);
  const [label, tone] = leg.state === 'PENDING' && leg.pendingAction === null ? ['Đang chờ xử lý…', STATE_LABEL.PENDING[1]] : STATE_LABEL[leg.state];
  const failed = leg.state === 'HOLD_FAILED' && order.state === 'NEEDS_REPLACEMENT';
  const block = failed ? dropBlock(order, leg) : null;
  const replaceable = canReplace(order, leg);
  const submit = async (replacement: LegReplacement) => { if (await onReplace(leg.id, replacement)) setReplacing(false); };
  const date = defaultDate(leg);

  return (
    <li className="rounded-xl border border-[#DDDFE3] bg-white p-4" data-testid={`leg-${leg.type}`} data-state={leg.state}>
      <div className="flex flex-wrap items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#0057FF]" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{title}</p>
          <p className="text-sm text-[#656F81]">{detail}</p>
          <p className="mt-1 text-xs text-[#656F81]">{leg.required ? 'Bắt buộc' : 'Không bắt buộc'}</p>
        </div>
        <div className="text-right">
          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
          {leg.totalPrice !== null && <p className="mt-1 text-sm font-semibold">{formatVnd(leg.allocation?.netAmount ?? leg.totalPrice)}</p>}
        </div>
      </div>

      {leg.state === 'HOLD_FAILED' && (
        <p className="mt-3 text-sm text-[#B42318]">{(leg.failureCode && FAILURE_TEXT[leg.failureCode]) ?? 'Không giữ được chỗ cho dịch vụ này.'}</p>
      )}

      {failed && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryButton} disabled={busy || !replaceable} onClick={() => setReplacing(open => !open)}>Chọn dịch vụ thay thế</button>
            {!leg.required && (
              <button type="button" className={secondaryButton} disabled={busy || block !== null} onClick={() => void onDrop(leg.id)}>Bỏ dịch vụ này</button>
            )}
          </div>
          <p className="text-xs text-[#656F81]">Còn {order.replacementsRemaining} lần thay thế.</p>
          {!replaceable && <p className="text-xs text-[#B42318]">Đã dùng hết lượt thay thế. {leg.required ? 'Hãy hủy đơn để đặt lại.' : 'Bạn có thể bỏ dịch vụ không bắt buộc hoặc hủy đơn.'}</p>}
          {block && <p className="text-xs text-[#656F81]" role="note">{DROP_BLOCK_TEXT[block]}</p>}
          {replacing && replaceable && (
            <div className="rounded-xl border border-[#B8C7E8] bg-[#F8FAFF] p-3">
              {leg.type === 'HOTEL' && <HotelSelectionForm defaultDate={date} initial={leg.selection} busy={busy} submitLabel="Thay bằng lựa chọn này" onSubmit={selection => submit({ selection })} />}
              {leg.type === 'BUS' && <BusSelectionForm defaultDate={date} busy={busy} submitLabel="Thay bằng chuyến này" onSubmit={selection => submit({ selection })} />}
              {leg.type === 'TOUR' && <TourSelectionForm defaultDate={date} busy={busy} submitLabel="Thay bằng tour này" onSubmit={selection => submit({ selection })} />}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
