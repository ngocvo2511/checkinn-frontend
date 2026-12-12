import type { BookingResponse } from '../api/booking.ts';

export interface PriceSummary {
  unitPrice: number;
  nights: number;
  rooms: number;
  itemCount: number;
  roomSubtotal: number;
  voucherDiscount: number;
  reconciled: boolean;
  usedPoints: number;
  pointsDiscount: number;
  total: number;
}

const DAY_MS = 86_400_000;

// Stored stays can be in the past, so nights come from the booking's own dates rather than a "bookable" check.
export function stayNights(checkIn?: string | null, checkOut?: string | null): number {
  if (!checkIn || !checkOut) return 1;
  const diff = Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / DAY_MS);
  return Number.isFinite(diff) && diff > 0 ? diff : 1;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : 0);

export function priceSummary(booking: BookingResponse): PriceSummary {
  const items = booking.items ?? [];
  const stay = stayNights(booking.checkInDate, booking.checkOutDate);
  const itemSubtotal = (item: BookingResponse['items'][number]) =>
    num(item.subtotal) > 0 ? num(item.subtotal) : num(item.unitPrice) * num(item.quantity) * (num(item.nights) > 0 ? num(item.nights) : stay);
  const roomSubtotal = items.reduce((sum, item) => sum + itemSubtotal(item), 0);
  const first = items[0];
  const single = items.length === 1 ? first : undefined;
  const voucherDiscount = Math.max(0, num(booking.voucherDiscount));
  const pointsDiscount = Math.max(0, num(booking.pointsDiscountAmount));
  const total = num(booking.totalAmount);
  return {
    unitPrice: num(single?.unitPrice),
    nights: single && num(single.nights) > 0 ? num(single.nights) : stay,
    rooms: single ? num(single.quantity) || 1 : 0,
    itemCount: items.length,
    roomSubtotal,
    voucherDiscount,
    usedPoints: num(booking.usedPoints),
    pointsDiscount,
    total,
    reconciled: items.length > 0 && roomSubtotal - voucherDiscount - pointsDiscount === total,
  };
}
