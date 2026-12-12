'use client';

import { useState } from 'react';
import { bookingApi, type BookingResponse } from '@/lib/api/booking';
import { canGuestCancel, cancelErrorMessage, freeCancellationLabel } from '@/lib/booking/stay-lifecycle';

interface Props {
  booking: Pick<BookingResponse, 'id' | 'status' | 'freeCancellationUntil' | 'paidAmount'>;
  onCancelled: () => void;
}

export default function CancelBookingControl({ booking, onCancelled }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canGuestCancel(booking.status)) return null;
  const label = freeCancellationLabel(booking.freeCancellationUntil, booking);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await bookingApi.cancelBooking(booking.id);
      setOpen(false);
      onCancelled();
    } catch (err) {
      setError(cancelErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-1 lg:items-end">
      {label && <p className="text-xs text-[#4B5563]" data-testid="free-cancellation">{label}</p>}
      <button
        type="button"
        onClick={() => { setError(null); setOpen(true); }}
        className="rounded-lg border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 whitespace-nowrap"
      >
        Hủy đặt phòng
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/30 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby={`cancel-title-${booking.id}`} className="w-full max-w-md rounded-2xl bg-white p-6 text-left shadow-2xl">
            <h2 id={`cancel-title-${booking.id}`} className="text-lg font-semibold text-[#0F172A]">Hủy đặt phòng?</h2>
            <p className="mt-2 text-sm text-[#4B5563]">{label ?? 'Bạn có chắc muốn hủy đặt phòng này?'}</p>
            {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
            <div className="mt-5 flex gap-3">
              <button type="button" disabled={busy} onClick={() => setOpen(false)} className="flex-1 rounded-lg border border-[#E5E7EB] px-4 py-2 text-sm font-semibold text-[#0F172A]">
                Giữ đặt phòng
              </button>
              <button type="button" disabled={busy} onClick={() => void confirm()} className="flex-1 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:bg-gray-400">
                {busy ? 'Đang hủy...' : 'Xác nhận hủy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
