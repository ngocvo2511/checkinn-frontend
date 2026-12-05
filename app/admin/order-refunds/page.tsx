'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminOrderFrame from '@/components/orders/AdminOrderFrame';
import { useAuth } from '@/hooks/useAuth';
import { orderApi } from '@/lib/api/orders';
import { formatVnd } from '@/lib/api/travel-request';
import { adminOrderHref, MANUAL_REFUND_TEXT, validateExternalRef, validateFailureReason } from '@/lib/orders/admin';
import { REFUND_REASON_TEXT } from '@/lib/orders/detail';
import { MANUAL_REFUND_STATES, type AdminRefundItem, type ManualRefundState } from '@/types/order';
import { ErrorNote, card, errorText, formatDateTime, inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

function Decision({ onSucceed, onFail }: { onSucceed: (ref: string) => Promise<void>; onFail: (reason: string) => Promise<void> }) {
  const [mode, setMode] = useState<'SUCCEED' | 'FAIL' | null>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!mode) {
    return (
      <div className="flex gap-2">
        <button className={primaryButton} onClick={() => setMode('SUCCEED')}>Đã hoàn tiền</button>
        <button className={secondaryButton} onClick={() => setMode('FAIL')}>Không hoàn được</button>
      </div>
    );
  }
  const succeed = mode === 'SUCCEED';
  async function submit() {
    const checked = succeed ? validateExternalRef(text) : validateFailureReason(text);
    if (!checked.ok) { setProblem(checked.message); return; }
    setProblem(null);
    setBusy(true);
    try { await (succeed ? onSucceed(checked.value) : onFail(checked.value)); } finally { setBusy(false); }
  }
  return (
    <form className="flex w-full flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); void submit(); }}>
      <input value={text} onChange={e => setText(e.target.value)} className={`${inputClass} min-w-[200px] flex-1`} maxLength={succeed ? 200 : 500}
        aria-label={succeed ? 'Mã tham chiếu hoàn tiền' : 'Lý do thất bại'} placeholder={succeed ? 'Mã tham chiếu giao dịch hoàn tiền' : 'Lý do không hoàn được'} />
      <button className={primaryButton} disabled={busy}>{succeed ? 'Xác nhận đã hoàn' : 'Xác nhận thất bại'}</button>
      <button type="button" className={secondaryButton} disabled={busy} onClick={() => { setMode(null); setText(''); setProblem(null); }}>Thôi</button>
      {problem && <p role="alert" className="w-full text-sm text-[#B42318]">{problem}</p>}
    </form>
  );
}

export default function OrderRefundsPage() {
  const { user } = useAuth();
  const token = user?.role === 'ADMIN' ? user.token : '';
  const [state, setState] = useState<ManualRefundState>('PENDING');
  const [items, setItems] = useState<AdminRefundItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!token) return;
    let active = true;
    orderApi.admin.refunds(token, state)
      .then(page => { if (active) { setItems(page.items); setError(null); } })
      .catch(e => { if (active) setError(errorText(e)); })
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [token, state, refresh]);

  const run = async (work: () => Promise<unknown>) => {
    try { await work(); setRefresh(n => n + 1); } catch (e) { setError(errorText(e)); }
  };

  return (
    <AdminOrderFrame>
        <div className="max-w-5xl space-y-5">
          <div>
            <h1 className="text-2xl font-semibold text-[#1F2226]">Hoàn tiền đơn chuyến đi</h1>
            <p className="mt-1 text-sm text-[#656F81]">Hoàn tiền cho khách bằng cổng thanh toán, rồi ghi nhận kết quả tại đây. Khách sẽ được email khi hoàn tiền thành công.</p>
          </div>
          <div className="flex gap-2" role="tablist" aria-label="Trạng thái">
            {MANUAL_REFUND_STATES.map(s => (
              <button key={s} role="tab" aria-selected={state === s} className={state === s ? primaryButton : secondaryButton} onClick={() => { setLoaded(false); setState(s); }}>{MANUAL_REFUND_TEXT[s]}</button>
            ))}
          </div>
          <ErrorNote message={error} />
          <section className={card} aria-label="Danh sách hoàn tiền">
            {loaded && items.length === 0 && <p className="text-sm text-[#656F81]">Không có yêu cầu nào.</p>}
            <ul className="divide-y divide-[#EEF0F2]">
              {items.map(item => (
                <li key={item.requestId} className="space-y-2 py-3" data-testid="refund-request" data-state={item.state}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-lg font-semibold">{formatVnd(item.amount)}</p>
                      <p className="text-sm text-[#656F81]">{REFUND_REASON_TEXT[item.reason]} · {item.legId ? 'Một dịch vụ' : 'Toàn đơn'}</p>
                      <p className="text-xs text-[#656F81]">
                        Yêu cầu {formatDateTime(item.createdAt)}
                        {item.payment.paidAt ? ` · Khách đã trả ${formatVnd(item.payment.amount)} lúc ${formatDateTime(item.payment.paidAt)}` : ''}
                      </p>
                      {item.payment.providerTransactionNo && <p className="text-xs text-[#656F81]">Mã giao dịch VNPay: {item.payment.providerTransactionNo}</p>}
                      <Link href={adminOrderHref(item.orderId)} className="text-sm text-[#0057FF]">Xem đơn</Link>
                    </div>
                    <span className="rounded-full bg-[#F1F5FF] px-3 py-1 text-xs font-semibold text-[#0B2E68]">{MANUAL_REFUND_TEXT[item.state]}</span>
                  </div>
                  {item.state === 'PENDING' && (
                    <Decision onSucceed={ref => run(() => orderApi.admin.markRefundSucceeded(token, item.requestId, ref))}
                      onFail={reason => run(() => orderApi.admin.markRefundFailed(token, item.requestId, reason))} />
                  )}
                  {item.state === 'SUCCEEDED' && item.externalRef && <p className="text-sm">Mã tham chiếu: {item.externalRef}</p>}
                  {item.state === 'FAILED' && item.failureReason && <p className="text-sm text-[#B42318]">Lý do: {item.failureReason}</p>}
                </li>
              ))}
            </ul>
          </section>
        </div>
    </AdminOrderFrame>
  );
}
