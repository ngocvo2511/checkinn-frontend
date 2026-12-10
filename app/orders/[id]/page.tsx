'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { orderApi } from '@/lib/api/orders';
import { TravelApiError } from '@/lib/api/travel-request';
import { isPaymentUnderReview, PAYMENT_REVIEW_NOTICE, pollFailure } from '@/lib/trips/flow';
import { canOfferLegCancel, canOfferOrderCancel, nextDetailPollDelay } from '@/lib/orders/detail';
import { loginHref } from '@/lib/community/login';
import type { OrderDetail } from '@/types/order';
import { reviewableLeg } from '@/lib/reviews/travel';
import LegReview from '@/components/travel/LegReview';
import RequireLogin from '@/components/trips/RequireLogin';
import OrderDetailView from '@/components/orders/OrderDetailView';
import CancelPanel, { type CancelScope } from '@/components/orders/CancelPanel';
import { ErrorNote, StateMessage, errorText, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

const POLL_MS = 2000;
const RETRY_MS = 5000;

function Detail({ token, orderId }: { token: string; orderId: string }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<CancelScope | null>(null);
  const [poll, setPoll] = useState(0);
  const askLogin = useCallback(() => setNeedsLogin(true), []);
  const reread = useCallback(() => setPoll(p => p + 1), []);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function tick() {
      try {
        const fresh = await orderApi.get(token, orderId);
        if (!active) return;
        setOrder(fresh);
        setLoadError(null);
        const delay = nextDetailPollDelay(fresh, Date.now(), POLL_MS);
        if (delay !== null) timer = setTimeout(tick, delay);
      } catch (e) {
        if (!active) return;
        if (e instanceof TravelApiError && e.code === 'NOT_FOUND') { setMissing(true); return; }
        const action = e instanceof TravelApiError ? pollFailure(e.code) : 'RETRY';
        if (action === 'LOGIN') { setNeedsLogin(true); return; }
        if (action === 'STOP') { setFatal(errorText(e)); return; }
        setLoadError(errorText(e));
        timer = setTimeout(tick, RETRY_MS);
      }
    }
    void tick();
    return () => { active = false; clearTimeout(timer); };
  }, [token, orderId, poll]);

  if (needsLogin) {
    return <StateMessage title="Phiên đăng nhập đã hết hạn" detail="Hãy đăng nhập lại để tiếp tục theo dõi đơn."
      action={<Link href={loginHref(`/orders/${orderId}`)} className={primaryButton}>Đăng nhập</Link>} />;
  }
  if (fatal) {
    return <StateMessage title="Không tải được đơn" detail={fatal}
      action={<button type="button" className={primaryButton} onClick={() => { setFatal(null); setPoll(p => p + 1); }}>Tải lại</button>} />;
  }
  if (missing) {
    return <StateMessage title="Không tìm thấy đơn" detail="Đơn không tồn tại hoặc không thuộc về bạn." action={<Link href="/booking/history" className={secondaryButton}>Lịch sử đặt chỗ</Link>} />;
  }
  if (!order) return loadError ? <ErrorNote message={loadError} /> : <p className="text-sm text-[#656F81]">Đang tải đơn…</p>;

  const prePayment = ['HOLDING', 'NEEDS_REPLACEMENT', 'AWAITING_PAYMENT'].includes(order.state);
  const underReview = isPaymentUnderReview(order);
  const done = (updated: OrderDetail) => { setOrder(updated); setCancelling(null); setPoll(p => p + 1); };

  return (
    <>
      <Link href="/booking/history" className="inline-flex items-center gap-1 text-sm text-[#0057FF]"><ArrowLeft className="h-4 w-4" />Lịch sử đặt chỗ</Link>
      <h1 className="mt-2 text-2xl font-semibold">{order.title}</h1>
      <div className="mt-3"><ErrorNote message={loadError} /></div>
      {isAdmin && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-[#F1F5FF] px-4 py-3 text-sm text-[#0B2E68]" role="status">
          <span className="flex-1">Bạn đang xem đơn của khách với quyền quản trị.</span>
          <Link href={`/admin/orders/${encodeURIComponent(order.id)}`} className={secondaryButton}>Mở trang quản trị</Link>
        </div>
      )}
      {!isAdmin && underReview && (
        <div className="mt-3 rounded-2xl bg-[#FFF4E5] px-4 py-3 text-[#9A5B00]" role="status" data-testid="payment-review-notice">
          <p className="font-semibold">{PAYMENT_REVIEW_NOTICE.title}</p>
          <p className="text-sm">{PAYMENT_REVIEW_NOTICE.detail}</p>
        </div>
      )}
      {!isAdmin && prePayment && !underReview && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-[#FFF4E5] px-4 py-3 text-sm text-[#9A5B00]" role="status">
          <span className="flex-1">Đơn chưa thanh toán xong.</span>
          <Link href={`/orders/${encodeURIComponent(order.id)}/checkout`} className={primaryButton}>Tiếp tục đặt chỗ</Link>
        </div>
      )}

      <OrderDetailView order={order} voice={isAdmin ? 'ADMIN' : 'GUEST'} legActions={leg => (
        <>
          {!isAdmin && reviewableLeg(leg) && <LegReview token={token} leg={leg} />}
          {!isAdmin && canOfferLegCancel(order, leg) && cancelling === null && (
            <div className="mt-3"><button type="button" className={secondaryButton} onClick={() => setCancelling({ kind: 'LEG', legId: leg.id })}>Hủy dịch vụ này</button></div>
          )}
          {cancelling?.kind === 'LEG' && cancelling.legId === leg.id && (
            <CancelPanel token={token} orderId={order.id} scope={cancelling} onCancelled={done} onClose={() => setCancelling(null)} onLogin={askLogin} onStale={reread} />
          )}
        </>
      )} />

      {!isAdmin && canOfferOrderCancel(order) && (
        <div className="mt-4">
          {cancelling === null && <button type="button" className={secondaryButton} onClick={() => setCancelling({ kind: 'ORDER' })}>Hủy toàn bộ đơn</button>}
          {cancelling?.kind === 'ORDER' && <CancelPanel token={token} orderId={order.id} scope={cancelling} onCancelled={done} onClose={() => setCancelling(null)} onLogin={askLogin} onStale={reread} />}
        </div>
      )}
      {order.tripId && <div className="mt-4"><Link href={`/trips/${order.tripId}`} className={secondaryButton}>Về lịch trình</Link></div>}
    </>
  );
}

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <RequireLogin>{({ token }) => <Detail token={token} orderId={id} />}</RequireLogin>;
}
