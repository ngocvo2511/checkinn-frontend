'use client';

import { useEffect, useState } from 'react';
import { loyaltyApi } from '@/lib/api/booking';
import { formatVnd } from '@/lib/api/travel-request';
import { usePointsQuote } from '@/hooks/usePointsQuote';
import type { OrderDetail } from '@/types/order';
import { inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

/** The quote is a preview only: reserving points is done by the server when the guest applies them. */
export default function PointsPanel({ order, userId, busy, canApply, onApply, onRemove }: {
  order: OrderDetail;
  userId: string;
  busy: boolean;
  canApply: boolean;
  onApply: (points: number) => void;
  onRemove: () => void;
}) {
  const [available, setAvailable] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [points, setPoints] = useState(0);
  const applied = order.points?.state === 'HELD' ? order.points : null;
  const quote = usePointsQuote(userId, order.grossAmount, applied ? 0 : points);

  useEffect(() => {
    let current = true;
    loyaltyApi.getUserPoints(userId)
      .then(data => { if (current) setAvailable(Math.max(0, Math.trunc(data.availablePoints))); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [userId, order.points?.points, order.points?.state]);

  if (applied) {
    return (
      <section className="rounded-2xl border border-[#DDDFE3] bg-white p-5" aria-label="Điểm thưởng">
        <p className="text-sm">Đang dùng <strong>{applied.points.toLocaleString('vi-VN')} điểm</strong>, giảm <strong>{formatVnd(applied.discountAmount)}</strong>.</p>
        <button type="button" className={`${secondaryButton} mt-3`} disabled={busy} onClick={onRemove}>Bỏ dùng điểm</button>
      </section>
    );
  }
  if (!canApply) {
    return <p className="rounded-2xl border border-[#DDDFE3] bg-white p-4 text-sm text-[#656F81]">Bạn có thể dùng điểm sau khi tất cả dịch vụ đã được giữ chỗ.</p>;
  }
  if (failed) return <p role="alert" className="text-sm text-[#B42318]">Không tải được thông tin điểm. Bạn vẫn có thể thanh toán không dùng điểm.</p>;
  if (available === null) return <p className="text-sm text-[#656F81]">Đang tải thông tin điểm…</p>;
  if (available <= 0) return null;

  const ready = quote.status === 'ready' && quote.quote;
  return (
    <section className="space-y-3 rounded-2xl border border-[#DDDFE3] bg-white p-5" aria-label="Điểm thưởng">
      <h2 className="text-base font-semibold">Dùng điểm thưởng ({available.toLocaleString('vi-VN')} điểm khả dụng)</h2>
      <div className="flex flex-wrap gap-2">
        <label htmlFor="order-points" className="sr-only">Số điểm muốn dùng</label>
        <input id="order-points" type="number" min={0} max={available} step={1} value={points} className={`${inputClass} max-w-[10rem]`}
          onChange={e => { const n = Math.trunc(Number(e.target.value)); setPoints(Number.isFinite(n) ? Math.min(available, Math.max(0, n)) : 0); }} />
        <button type="button" className={secondaryButton} onClick={() => setPoints(available)}>Dùng tối đa</button>
      </div>
      {quote.status === 'loading' && <p role="status" className="text-sm text-[#656F81]">Đang tính giảm giá…</p>}
      {quote.status === 'error' && <p role="alert" className="text-sm text-[#B42318]">{quote.error} <button type="button" className="underline" onClick={quote.retry}>Thử lại</button></p>}
      {ready && quote.quote && (
        <p className="text-sm" data-testid="points-preview">
          Dùng {quote.quote.pointsToUse.toLocaleString('vi-VN')} điểm, giảm {formatVnd(quote.quote.discountAmount)}.
          Còn phải trả khoảng <strong>{formatVnd(order.grossAmount - quote.quote.discountAmount)}</strong>.
        </p>
      )}
      <p className="text-xs text-[#656F81]">Điểm chỉ được giữ cho đơn này sau khi bạn bấm áp dụng; số giảm cuối cùng do hệ thống xác nhận.</p>
      <button type="button" className={primaryButton} disabled={busy || !ready} onClick={() => quote.quote && onApply(quote.quote.pointsToUse)}>Áp dụng điểm</button>
    </section>
  );
}
