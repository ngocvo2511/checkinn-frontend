'use client';

import { useEffect, useState } from 'react';
import { orderApi } from '@/lib/api/orders';
import { formatVnd, TravelApiError } from '@/lib/api/travel-request';
import { describeQuote } from '@/lib/orders/detail';
import type { OrderDetail, RefundQuote } from '@/types/order';
import { ErrorNote, errorText, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

export type CancelScope = { kind: 'ORDER' } | { kind: 'LEG'; legId: string };

/** Fetches the refund estimate, shows it, and only cancels after the guest confirms the amount they saw. */
export default function CancelPanel({ token, orderId, scope, onCancelled, onClose, onLogin, onStale }: {
  token: string;
  orderId: string;
  scope: CancelScope;
  onCancelled: (order: OrderDetail) => void;
  onClose: () => void;
  onLogin: () => void;
  /** The order changed under the guest (or the quote could not be read); the parent should re-read it. */
  onStale: () => void;
}) {
  const [quote, setQuote] = useState<RefundQuote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const legId = scope.kind === 'LEG' ? scope.legId : null;

  useEffect(() => {
    let active = true;
    const load = legId ? orderApi.legRefundQuote(token, orderId, legId) : orderApi.refundQuote(token, orderId);
    load.then(q => { if (active) setQuote(q); })
      .catch(e => {
        if (!active) return;
        if (e instanceof TravelApiError && e.code === 'UNAUTHORIZED') { onLogin(); return; }
        setError(errorText(e));
        onStale();
      });
    return () => { active = false; };
  }, [token, orderId, legId, onLogin, onStale]);

  async function confirm() {
    if (!quote) return;
    const view = describeQuote(quote);
    const expected = view.total;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const input = { expectedRefundAmount: expected };
      const updated = legId ? await orderApi.cancelLeg(token, orderId, legId, input) : await orderApi.cancel(token, orderId, input);
      onCancelled(updated);
    } catch (e) {
      if (e instanceof TravelApiError && e.code === 'UNAUTHORIZED') { onLogin(); return; }
      if (e instanceof TravelApiError && e.serverCode === 'REFUND_QUOTE_CHANGED') {
        try {
          setQuote(legId ? await orderApi.legRefundQuote(token, orderId, legId) : await orderApi.refundQuote(token, orderId));
          setNotice('Số tiền hoàn đã thay đổi. Hãy xem lại số tiền mới trước khi xác nhận.');
        } catch (reload) { setError(errorText(reload)); onStale(); }
      } else {
        setError(errorText(e));
        if (e instanceof TravelApiError && (e.serverCode === 'LEG_NOT_CANCELLABLE' || e.serverCode === 'ORDER_NOT_CANCELLABLE' || e.serverCode === 'PAYMENT_IN_PROGRESS')) onStale();
      }
    } finally { setBusy(false); }
  }

  const view = quote ? describeQuote(quote) : null;
  const label = scope.kind === 'ORDER' ? 'Xác nhận hủy đơn' : 'Xác nhận hủy dịch vụ';
  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-[#F5C26B] bg-[#FFF4E5] p-4" role="alertdialog" aria-label={label} data-testid="cancel-panel">
      {!quote && !error && <p className="text-sm" role="status">Đang tính số tiền hoàn…</p>}
      {view && (
        <div className="space-y-1 text-sm">
          <p className="font-semibold">Số tiền hoàn dự kiến: <span data-testid="quote-amount">{formatVnd(view.total)}</span></p>
          <p data-testid="quote-points">Điểm thưởng được hoàn lại: {view.points.toLocaleString('vi-VN')} điểm</p>
          <p className="text-xs text-[#656F81]">Đây là ước tính theo chính sách của nhà cung cấp. Số tiền thực hoàn có thể thấp hơn nếu nhà cung cấp áp dụng khác, và sẽ hiển thị trong mục Hoàn tiền.</p>
          {view.blocked.map(b => <p key={b.legId} className="text-xs text-[#B42318]">{b.text}</p>)}
          {!view.cancellable && <p className="text-[#B42318]">Không có dịch vụ nào có thể hủy lúc này.</p>}
        </div>
      )}
      {notice && <p role="status" className="text-sm font-medium text-[#9A5B00]">{notice}</p>}
      <ErrorNote message={error} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primaryButton} disabled={busy || !view?.cancellable} onClick={() => void confirm()}>{label}</button>
        <button type="button" className={secondaryButton} disabled={busy} onClick={onClose}>Giữ lại</button>
      </div>
    </div>
  );
}
