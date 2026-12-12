import type { BookingResponse } from "@/lib/api/booking";
import { priceSummary } from "@/lib/booking/price-summary";

const money = (value: number) => `${value.toLocaleString("vi-VN")} VND`;

export default function PriceBreakdown({ booking }: { booking: BookingResponse }) {
  const s = priceSummary(booking);
  return (
    <dl className="space-y-2 text-sm" aria-label="Chi tiết giá">
      <div className="flex items-center justify-between text-[#6B7280]">
        <dt>{money(s.unitPrice)} × {s.nights} đêm × {s.rooms} phòng</dt>
        <dd className="text-[#0F172A] font-semibold">{money(s.roomSubtotal)}</dd>
      </div>
      {s.pointsDiscount > 0 && (
        <div className="flex items-center justify-between text-[#6B7280]">
          <dt>Giảm bằng điểm (−{s.usedPoints.toLocaleString("vi-VN")} điểm)</dt>
          <dd className="text-[#0F172A] font-semibold">−{money(s.pointsDiscount)}</dd>
        </div>
      )}
      <div className="flex items-center justify-between pt-2 border-t border-[#E5E7EB]">
        <dt className="text-base font-semibold text-[#0F172A]">Tổng cộng</dt>
        <dd className="text-lg font-bold text-[#DC2626]">{money(s.total)}</dd>
      </div>
    </dl>
  );
}
