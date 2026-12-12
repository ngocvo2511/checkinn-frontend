import type { BookingResponse } from '../api/booking.ts';

export interface PriceSummary {
  unitPrice: number;
  nights: number;
  rooms: number;
  roomSubtotal: number;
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

export function priceSummary(booking: BookingResponse): PriceSummary {
  const item = booking.items?.[0];
  const unitPrice = Number(item?.unitPrice ?? 0);
  const rooms = Number(item?.quantity ?? 1);
  const nights = stayNights(booking.checkInDate, booking.checkOutDate);
  const total = Number(booking.totalAmount);
  const pointsDiscount = Number(booking.pointsDiscountAmount ?? 0);
  return {
    unitPrice, nights, rooms,
    roomSubtotal: unitPrice * nights * rooms,
    usedPoints: Number(booking.usedPoints ?? 0),
    pointsDiscount,
    total,
  };
}
