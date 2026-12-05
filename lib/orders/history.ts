import type { OrderSummary } from '../../types/order.ts';

export interface HistoryBooking {
  id: string;
  createdAt: string;
  bookingMode?: string | null;
  orderId?: string | null;
}

export type HistoryEntry<B extends HistoryBooking = HistoryBooking> =
  | { type: 'BOOKING'; id: string; at: number; booking: B }
  | { type: 'ORDER'; id: string; at: number; order: OrderSummary };

/** Bookings created by an order are shown under that order, never as a second row. */
export const isOrderBacked = (booking: HistoryBooking): boolean =>
  booking.bookingMode === 'ORDER_BACKED' || (typeof booking.orderId === 'string' && booking.orderId.length > 0);

const ZONE = /(Z|[+-]\d{2}:?\d{2})$/i;

/** Booking-service sends local times without a zone; they are Asia/Ho_Chi_Minh. Order times carry Z. */
const time = (iso: string): number => {
  const at = Date.parse(ZONE.test(iso) ? iso : `${iso}+07:00`);
  return Number.isNaN(at) ? 0 : at;
};

export function mergeHistory<B extends HistoryBooking>(bookings: readonly B[], orders: readonly OrderSummary[]): Array<HistoryEntry<B>> {
  const entries: Array<HistoryEntry<B>> = [
    ...bookings.filter(b => !isOrderBacked(b)).map(booking => ({ type: 'BOOKING' as const, id: booking.id, at: time(booking.createdAt), booking })),
    ...orders.map(order => ({ type: 'ORDER' as const, id: order.id, at: time(order.createdAt), order })),
  ];
  return entries.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
}
