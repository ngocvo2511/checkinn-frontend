'use client';

import { useState } from 'react';
import { orderApi } from '@/lib/api/orders';
import { formatVnd } from '@/lib/api/travel-request';
import { adminActionTargets, PAYMENT_RESOLUTION_TEXT, validateAdminNote } from '@/lib/orders/admin';
import { PAYMENT_RESOLUTIONS, type OrderDetail, type PaymentResolution } from '@/types/order';
import { ErrorNote, errorText, inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

interface Props {
  order: OrderDetail;
  token: string;
  onResolved: () => void;
}

export default function AdminResolvePanel({ order, token, onResolved }: Props) {
  const targets = adminActionTargets(order);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (!targets.reviewPaymentIds.length && !targets.failedRefunds.length && !targets.canRedriveLoyalty && !targets.canAcknowledge) return null;

  async function run(work: (note: string) => Promise<string>, needsNote: boolean) {
    let text = '';
    if (needsNote) {
      const checked = validateAdminNote(note);
      if (!checked.ok) { setError(checked.message); return; }
      text = checked.value;
    }
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const message = await work(text);
      if (!message) return;
      setDone(message);
      setNote('');
      onResolved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const cleared = (reviewCleared: boolean) => (reviewCleared ? ' Đơn đã được bỏ khỏi danh sách cần xử lý.' : ' Đơn vẫn còn nguyên nhân khác cần xử lý.');

  return (
    <section className="mt-4 space-y-3 rounded-2xl border border-[#DDDFE3] bg-white p-5" aria-label="Xử lý đơn" data-testid="admin-resolve">
      <h2 className="text-lg font-semibold text-[#1F2226]">Xử lý đơn</h2>
      <label className="block text-sm text-[#383E48]">
        Ghi chú (bắt buộc cho thanh toán và ghi nhận)
        <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={2} className={`${inputClass} mt-1 w-full`} />
      </label>
      <ErrorNote message={error} />
      {done && <p role="status" className="text-sm text-[#067647]">{done}</p>}

      {targets.reviewPaymentIds.map(paymentId => (
        <div key={paymentId} className="flex flex-wrap items-center gap-2" data-testid="resolve-payment">
          <span className="text-sm">Thanh toán đang chờ kiểm tra</span>
          {PAYMENT_RESOLUTIONS.map((resolution: PaymentResolution) => (
            <button key={resolution} type="button" disabled={busy} className={resolution === 'CONFIRM_PAID' ? primaryButton : secondaryButton}
              onClick={() => void run(async text => {
                const payment = order.payments.find(p => p.id === paymentId);
                const prompt = `${PAYMENT_RESOLUTION_TEXT[resolution]} cho khoản thanh toán ${payment ? formatVnd(payment.amount) : ''}? Thao tác không thể hoàn tác.`;
                if (!window.confirm(prompt)) return '';
                const r = await orderApi.admin.resolvePayment(token, order.id, paymentId, { resolution, note: text });
                return `${PAYMENT_RESOLUTION_TEXT[resolution]} thành công.${cleared(r.reviewCleared)}`;
              }, true)}>
              {PAYMENT_RESOLUTION_TEXT[resolution]}
            </button>
          ))}
        </div>
      ))}

      {targets.failedRefunds.map(refund => (
        <div key={refund.id} className="flex flex-wrap items-center gap-2" data-testid="reexecute-refund">
          <span className="text-sm">Một yêu cầu hoàn tiền đã thất bại</span>
          <button type="button" disabled={busy} className={primaryButton}
            onClick={() => void run(async () => {
              const r = await orderApi.admin.reexecuteRefund(token, order.id, refund.id, refund.executionNo);
              return `Đã chạy lại hoàn tiền (lần ${r.executionNo}).${cleared(r.reviewCleared)}`;
            }, false)}>
            Chạy lại hoàn tiền
          </button>
        </div>
      ))}

      {targets.canRedriveLoyalty && (
        <div className="flex flex-wrap items-center gap-2" data-testid="redrive-loyalty">
          <span className="text-sm">Điểm thưởng bị kẹt</span>
          <button type="button" disabled={busy} className={secondaryButton}
            onClick={() => void run(async () => {
              const r = await orderApi.admin.redriveLoyalty(token, order.id);
              return `Đã chạy lại ${r.commands.length} lệnh điểm thưởng.${cleared(r.reviewCleared)}`;
            }, false)}>
            Chạy lại điểm thưởng
          </button>
        </div>
      )}

      {targets.canAcknowledge && (
        <div className="flex flex-wrap items-center gap-2" data-testid="acknowledge-attention">
          <button type="button" disabled={busy} className={secondaryButton}
            onClick={() => void run(async text => {
              const r = await orderApi.admin.acknowledgeAttention(token, order.id, text);
              return `Đã ghi nhận.${cleared(r.reviewCleared)}`;
            }, true)}>
            Ghi nhận đã xử lý
          </button>
        </div>
      )}
    </section>
  );
}
