'use client';

import { useRef, useState } from 'react';
import { bookingApi, type BookingResponse, type CancellationPreview } from '@/lib/api/booking';
import { canGuestCancel, cancelErrorMessage, freeCancellationLabel } from '@/lib/booking/stay-lifecycle';
import { PREVIEW_UNAVAILABLE_NOTE, cancellationPreviewSummary } from '@/lib/booking/cancellation-preview';

interface Props {
  booking: Pick<BookingResponse, 'id' | 'status' | 'freeCancellationUntil' | 'paidAmount'>;
  onCancelled: () => void;
}

type PreviewState = { kind: 'loading' } | { kind: 'ready'; preview: CancellationPreview } | { kind: 'unavailable' };

export default function CancelBookingControl({ booking, onCancelled }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState>({ kind: 'loading' });
  // Each opening gets its own sequence: a late preview for an earlier opening never replaces the current one.
  const sequence = useRef(0);

  if (!canGuestCancel(booking.status)) return null;
  const label = freeCancellationLabel(booking.freeCancellationUntil, booking);

  const openDialog = () => {
    const n = ++sequence.current;
    setError(null); setPreview({ kind: 'loading' }); setOpen(true);
    bookingApi.getCancellationPreview(booking.id)
      .then(value => { if (sequence.current === n) setPreview({ kind: 'ready', preview: value }); })
      .catch(() => { if (sequence.current === n) setPreview({ kind: 'unavailable' }); });
  };
  const close = () => { sequence.current++; setOpen(false); };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await bookingApi.cancelBooking(booking.id);
      close();
      onCancelled();
    } catch (err) {
      setError(cancelErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const summary = preview.kind === 'ready' ? cancellationPreviewSummary(preview.preview) : null;
  const confirmable = preview.kind === 'unavailable' || (summary?.confirmable ?? false);

  return (
    <div className="flex flex-col gap-1 lg:items-end">
      {label && <p className="text-xs text-[#4B5563]" data-testid="free-cancellation">{label}</p>}
      <button
        type="button"
        onClick={openDialog}
        className="rounded-lg border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 whitespace-nowrap"
      >
        Hủy đặt phòng
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/30 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby={`cancel-title-${booking.id}`} className="w-full max-w-md rounded-2xl bg-white p-6 text-left shadow-2xl">
            <h2 id={`cancel-title-${booking.id}`} className="text-lg font-semibold text-[#0F172A]">Hủy đặt phòng?</h2>
            <div className="mt-2 space-y-1 text-sm text-[#4B5563]" data-testid="cancellation-preview">
              {preview.kind === 'loading' && <p role="status">Đang kiểm tra điều kiện hủy…</p>}
              {summary?.lines.map(line => <p key={line}>{line}</p>)}
              {preview.kind === 'unavailable' && <><p>{label ?? 'Bạn có chắc muốn hủy đặt phòng này?'}</p><p className="text-amber-800">{PREVIEW_UNAVAILABLE_NOTE}</p></>}
            </div>
            {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
            <div className="mt-5 flex gap-3">
              <button type="button" disabled={busy} onClick={close} className="flex-1 rounded-lg border border-[#E5E7EB] px-4 py-2 text-sm font-semibold text-[#0F172A]">
                Giữ đặt phòng
              </button>
              <button type="button" disabled={busy || !confirmable} onClick={() => void confirm()} className="flex-1 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:bg-gray-400">
                {busy ? 'Đang hủy...' : 'Xác nhận hủy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
