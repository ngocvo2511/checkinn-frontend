'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { orderApi } from '@/lib/api/orders';
import { formatVnd, TravelApiError } from '@/lib/api/travel-request';
import {
  canCancelBeforePayment, currentLegs, isPaymentUnderReview, nextPollDelay, PAYMENT_REVIEW_NOTICE, pollFailure, safePaymentUrl,
} from '@/lib/trips/flow';
import { orderHref } from '@/lib/orders/detail';
import { loginHref } from '@/lib/community/login';
import type { LegReplacement, OrderDetail, OrderState } from '@/types/order';
import RequireLogin from '@/components/trips/RequireLogin';
import Countdown, { useNow } from '@/components/orders/Countdown';
import LegCard from '@/components/orders/LegCard';
import PointsPanel from '@/components/orders/PointsPanel';
import { ErrorNote, StateMessage, card, errorText, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

const POLL_MS = 2000;
const RETRY_MS = 5000;
const RELOAD_HINT = 'Không đọc được dữ liệu đơn.';

const STATE_NOTICE: Partial<Record<OrderState, { title: string; detail: string; tone: string }>> = {
  HOLDING: { title: 'Đang giữ chỗ các dịch vụ', detail: 'Hệ thống đang giữ chỗ với từng nhà cung cấp. Vui lòng chờ trong giây lát.', tone: 'bg-[#F1F5FF] text-[#0B2E68]' },
  AWAITING_PAYMENT: { title: 'Đã giữ chỗ tất cả dịch vụ', detail: 'Hãy thanh toán trước khi hết thời gian giữ chỗ. Bạn có thể dùng điểm thưởng để giảm giá trước khi thanh toán.', tone: 'bg-[#E7F6EC] text-[#1E7B3A]' },
  NEEDS_REPLACEMENT: { title: 'Cần xử lý dịch vụ không giữ được chỗ', detail: 'Hãy chọn dịch vụ thay thế, bỏ dịch vụ không bắt buộc hoặc hủy đơn. Các dịch vụ khác vẫn đang được giữ.', tone: 'bg-[#FFF4E5] text-[#9A5B00]' },
  PAID: { title: 'Đã nhận thanh toán', detail: 'Đang xác nhận các dịch vụ với nhà cung cấp.', tone: 'bg-[#F1F5FF] text-[#0B2E68]' },
  CONFIRMING: { title: 'Đang xác nhận dịch vụ', detail: 'Chúng tôi đang xác nhận từng dịch vụ. Trang sẽ tự cập nhật.', tone: 'bg-[#F1F5FF] text-[#0B2E68]' },
  CONFIRMED: { title: 'Đặt chỗ thành công', detail: 'Tất cả dịch vụ đã được xác nhận. Email xác nhận sẽ được gửi tới địa chỉ liên hệ của bạn.', tone: 'bg-[#E7F6EC] text-[#1E7B3A]' },
  PARTIALLY_CONFIRMED: { title: 'Đã xác nhận một phần', detail: 'Một dịch vụ không bắt buộc không xác nhận được; phần tiền tương ứng sẽ được hoàn lại.', tone: 'bg-[#FFF4E5] text-[#9A5B00]' },
  COMPENSATING: { title: 'Đang hủy đơn và hoàn tiền', detail: 'Một dịch vụ bắt buộc không xác nhận được, nên toàn bộ đơn được hủy và hoàn tiền.', tone: 'bg-[#FDECEC] text-[#B42318]' },
  REFUNDED: { title: 'Đơn đã được hoàn tiền', detail: 'Số tiền đã thanh toán được hoàn lại theo đơn này.', tone: 'bg-[#F1F2F3] text-[#383E48]' },
  EXPIRED: { title: 'Đơn đã hết hạn', detail: 'Thời gian giữ chỗ đã hết nên các dịch vụ được nhả lại. Nếu bạn đã thanh toán sau hạn, tiền sẽ được hoàn lại đầy đủ.', tone: 'bg-[#FDECEC] text-[#B42318]' },
  CANCELLED: { title: 'Đơn đã được hủy', detail: 'Các dịch vụ đã được nhả chỗ và điểm thưởng (nếu có) được hoàn lại.', tone: 'bg-[#F1F2F3] text-[#383E48]' },
  FAILED: { title: 'Đơn không thể hoàn tất', detail: 'Đã có lỗi khi xử lý đơn này. Bạn có thể đặt lại từ lịch trình.', tone: 'bg-[#FDECEC] text-[#B42318]' },
};

function Checkout({ token, userId, orderId }: { token: string; userId: string; orderId: string }) {
  const now = useNow();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [poll, setPoll] = useState(0);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function tick() {
      try {
        const fresh = await orderApi.get(token, orderId);
        if (!active) return;
        setOrder(fresh);
        setLoadError(null);
        const delay = nextPollDelay(fresh, Date.now(), POLL_MS);
        if (delay !== null) timer = setTimeout(tick, delay);
      } catch (e) {
        if (!active) return;
        if (e instanceof TravelApiError && e.code === 'NOT_FOUND') { setMissing(true); return; }
        const action = e instanceof TravelApiError ? pollFailure(e.code) : 'RETRY';
        if (action === 'LOGIN') { setNeedsLogin(true); return; }
        if (action === 'STOP') { setFatal(errorText(e) || RELOAD_HINT); return; }
        setLoadError(errorText(e));
        timer = setTimeout(tick, RETRY_MS);
      }
    }
    void tick();
    return () => { active = false; clearTimeout(timer); };
  }, [token, orderId, poll]);

  const act = useCallback(async (run: () => Promise<OrderDetail>): Promise<boolean> => {
    setBusy(true);
    setActionError(null);
    try {
      setOrder(await run());
      setPoll(p => p + 1);
      return true;
    } catch (e) {
      setActionError(errorText(e));
      setPoll(p => p + 1);
      return false;
    } finally { setBusy(false); }
  }, []);

  async function pay() {
    setBusy(true);
    setActionError(null);
    try {
      const start = await orderApi.startVnPay(token, orderId);
      const url = safePaymentUrl(start.paymentUrl);
      if (!url) throw new Error('Liên kết thanh toán không hợp lệ. Vui lòng thử lại.');
      window.location.assign(url);
    } catch (e) {
      setActionError(errorText(e));
      setPoll(p => p + 1);
      setBusy(false);
    }
  }

  if (needsLogin) {
    return <StateMessage title="Phiên đăng nhập đã hết hạn" detail="Hãy đăng nhập lại để tiếp tục theo dõi đơn."
      action={<Link href={loginHref(`/orders/${orderId}/checkout`)} className={primaryButton}>Đăng nhập</Link>} />;
  }
  if (fatal) {
    return <StateMessage title="Không tải được đơn" detail={fatal}
      action={<button type="button" className={primaryButton} onClick={() => { setFatal(null); setPoll(p => p + 1); }}>Tải lại</button>} />;
  }
  if (missing) {
    return <StateMessage title="Không tìm thấy đơn" detail="Đơn không tồn tại hoặc không thuộc về bạn." action={<Link href="/trips" className={secondaryButton}>Chuyến đi của tôi</Link>} />;
  }
  if (!order) return loadError ? <ErrorNote message={loadError} /> : <p className="text-sm text-[#656F81]">Đang tải đơn…</p>;

  const legs = currentLegs(order);
  const notice = STATE_NOTICE[order.state];
  const pendingLegs = legs.filter(l => l.state === 'PENDING').length;
  const heldLegs = legs.filter(l => l.state === 'HELD').length;
  const counting = ['HOLDING', 'NEEDS_REPLACEMENT', 'AWAITING_PAYMENT'].includes(order.state);
  const underReview = isPaymentUnderReview(order);
  const payable = order.state === 'AWAITING_PAYMENT' && !underReview && !legs.some(l => l.pendingAction !== null);
  const final = ['EXPIRED', 'CANCELLED', 'FAILED'].includes(order.state);
  const expired = counting && order.expiresAt !== null && Date.parse(order.expiresAt) <= now;

  return (
    <>
      <Link href={order.tripId ? `/trips/${order.tripId}` : '/trips'} className="inline-flex items-center gap-1 text-sm text-[#0057FF]"><ArrowLeft className="h-4 w-4" />Về lịch trình</Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold">{order.title}</h1>
        {counting && !underReview && <Countdown expiresAt={order.expiresAt} now={now} />}
      </div>

      {notice && (
        <div className={`mt-4 rounded-2xl px-4 py-3 ${notice.tone}`} role="status" data-testid="order-state" data-state={order.state}>
          <p className="font-semibold">{notice.title}</p>
          <p className="text-sm">{notice.detail}</p>
          {order.state === 'HOLDING' && <p className="mt-1 text-sm">Đã giữ {heldLegs}/{legs.length} dịch vụ{pendingLegs > 0 ? `, ${pendingLegs} đang xử lý` : ''}.</p>}
        </div>
      )}
      {underReview && (
        <div className="mt-3 rounded-2xl bg-[#FFF4E5] px-4 py-3 text-[#9A5B00]" role="status" data-testid="payment-review-notice">
          <p className="font-semibold">{PAYMENT_REVIEW_NOTICE.title}</p>
          <p className="text-sm">{PAYMENT_REVIEW_NOTICE.detail}</p>
        </div>
      )}
      <div className="mt-3 space-y-2"><ErrorNote message={loadError} /><ErrorNote message={actionError} /></div>

      <ul className="mt-4 space-y-3" aria-label="Dịch vụ trong đơn">
        {legs.map(leg => (
          <LegCard key={leg.id} order={order} leg={leg} busy={busy || expired}
            onReplace={(legId, replacement: LegReplacement) => act(() => orderApi.replaceLeg(token, order.id, legId, replacement))}
            onDrop={legId => act(() => orderApi.dropLeg(token, order.id, legId))} />
        ))}
      </ul>

      {(order.state === 'AWAITING_PAYMENT' || order.state === 'NEEDS_REPLACEMENT') && order.grossAmount > 0 && !underReview && (
        <div className="mt-4">
          <PointsPanel order={order} userId={userId} busy={busy || expired} canApply={order.state === 'AWAITING_PAYMENT'}
            onApply={points => act(() => orderApi.applyPoints(token, order.id, points))}
            onRemove={() => act(() => orderApi.removePoints(token, order.id))} />
        </div>
      )}

      <section className={`${card} mt-4 space-y-1 text-sm`} aria-label="Tổng tiền">
        <div className="flex justify-between"><span>Tạm tính</span><span>{formatVnd(order.grossAmount)}</span></div>
        {order.discountAmount > 0 && <div className="flex justify-between text-[#1E7B3A]"><span>Giảm bằng điểm</span><span>-{formatVnd(order.discountAmount)}</span></div>}
        <div className="flex justify-between text-base font-semibold"><span>Cần thanh toán</span><span data-testid="net-amount">{formatVnd(order.netAmount)}</span></div>
      </section>

      <div className="mt-4 flex flex-wrap gap-3">
        {order.state === 'AWAITING_PAYMENT' && !underReview && (
          <button type="button" className={primaryButton} disabled={busy || !payable || expired} onClick={pay}>Thanh toán qua VNPay</button>
        )}
        {final && order.tripId && <Link href={`/trips/${order.tripId}`} className={primaryButton}>Quay lại lịch trình để đặt lại</Link>}
        {!canCancelBeforePayment(order.state) && <Link href={orderHref(order)} className={secondaryButton}>Xem chi tiết đơn</Link>}
        {(order.state === 'CONFIRMED' || order.state === 'PARTIALLY_CONFIRMED') && <Link href="/trips" className={secondaryButton}>Chuyến đi của tôi</Link>}
        {canCancelBeforePayment(order.state) && !underReview && !confirmCancel && (
          <button type="button" className={secondaryButton} disabled={busy} onClick={() => setConfirmCancel(true)}>Hủy đơn</button>
        )}
      </div>
      {expired && !underReview && order.state === 'AWAITING_PAYMENT' && <p className="mt-2 text-sm text-[#B42318]">Đã hết thời gian giữ chỗ, đang chờ hệ thống cập nhật đơn.</p>}

      {confirmCancel && canCancelBeforePayment(order.state) && !underReview && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-[#F5C26B] bg-[#FFF4E5] p-4" role="alertdialog" aria-label="Xác nhận hủy đơn">
          <p className="flex-1 text-sm">Hủy đơn sẽ nhả toàn bộ chỗ đang giữ và hoàn điểm đã dùng. Bạn chưa bị trừ tiền.</p>
          <button type="button" className={primaryButton} disabled={busy}
            onClick={() => { setConfirmCancel(false); void act(() => orderApi.cancel(token, order.id)); }}>Xác nhận hủy</button>
          <button type="button" className={secondaryButton} onClick={() => setConfirmCancel(false)}>Giữ đơn</button>
        </div>
      )}
    </>
  );
}

export default function OrderCheckoutPage() {
  const { id } = useParams<{ id: string }>();
  return <RequireLogin>{({ token, userId }) => <Checkout token={token} userId={userId} orderId={id} />}</RequireLogin>;
}
