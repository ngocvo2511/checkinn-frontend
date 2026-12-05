'use client';

import type { ReactNode } from 'react';
import { formatVnd } from '@/lib/api/travel-request';
import { currentLegs } from '@/lib/trips/flow';
import {
  ORDER_STATE_TEXT, REFUND_STATE_TEXT, refundReasonText, transitionText, type Voice,
} from '@/lib/orders/detail';
import type { OrderDetail, OrderLeg, RefundState } from '@/types/order';
import { describeLeg, STATE_LABEL } from '@/components/orders/LegCard';
import { card, formatDateTime } from '@/components/travel/TravelShell';

const REFUND_TONE: Record<RefundState, string> = {
  REQUESTED: 'bg-[#F1F5FF] text-[#0B2E68]', SUCCEEDED: 'bg-[#E7F6EC] text-[#1E7B3A]',
  FAILED: 'bg-[#FDECEC] text-[#B42318]', REVIEW_REQUIRED: 'bg-[#FFF4E5] text-[#9A5B00]',
};

const PENDING_TEXT: Record<string, string> = {
  QUOTE: 'Đang tính giá…', HOLD: 'Đang giữ chỗ…', CONFIRM: 'Đang xác nhận…', RELEASE: 'Đang nhả chỗ…', CANCEL: 'Đang hủy và hoàn tiền…',
};

function Row({ label, value, tone = '' }: { label: string; value: ReactNode; tone?: string }) {
  return <div className={`flex justify-between gap-3 ${tone}`}><span>{label}</span><span>{value}</span></div>;
}

function LegItem({ leg, actions, voice }: { leg: OrderLeg; actions?: ReactNode; voice: Voice }) {
  const { icon: Icon, title, detail } = describeLeg(leg);
  const [label, tone] = STATE_LABEL[leg.state];
  const alloc = leg.allocation;
  return (
    <li className="rounded-xl border border-[#DDDFE3] bg-white p-4" data-testid={`order-leg-${leg.type}`} data-state={leg.state}>
      <div className="flex flex-wrap items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#0057FF]" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{title}</p>
          <p className="text-sm text-[#656F81]">{detail}</p>
          {leg.serviceStartsAt && <p className="text-xs text-[#656F81]">Bắt đầu: {formatDateTime(leg.serviceStartsAt)}{leg.serviceEndsAt ? ` · Kết thúc: ${formatDateTime(leg.serviceEndsAt)}` : ''}</p>}
        </div>
        <div className="text-right">
          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
          {leg.pendingAction && <p className="mt-1 text-xs text-[#0B2E68]" role="status">{PENDING_TEXT[leg.pendingAction]}</p>}
        </div>
      </div>
      {leg.cancelInitiator === 'PROVIDER' && <p className="mt-2 text-sm text-[#B42318]">{voice === 'ADMIN' ? 'Nhà cung cấp đã hủy dịch vụ này; khách được hoàn tiền theo chính sách.' : 'Nhà cung cấp đã hủy dịch vụ này; bạn được hoàn tiền theo chính sách.'}</p>}
      {alloc && (
        <dl className="mt-3 space-y-1 border-t border-[#EEF0F2] pt-3 text-sm" aria-label="Phân bổ thanh toán">
          <Row label="Giá dịch vụ" value={formatVnd(alloc.grossAmount)} />
          {alloc.discountAmount > 0 && <Row label="Giảm bằng điểm" value={`-${formatVnd(alloc.discountAmount)}`} tone="text-[#1E7B3A]" />}
          <Row label="Thực trả" value={formatVnd(alloc.netAmount)} tone="font-semibold" />
          {alloc.refundedAmount > 0 && <Row label="Đã hoàn" value={formatVnd(alloc.refundedAmount)} />}
          {alloc.pointsAllocated > 0 && <Row label="Điểm đã dùng cho dịch vụ này" value={`${alloc.pointsAllocated.toLocaleString('vi-VN')} điểm`} />}
        </dl>
      )}
      {actions}
    </li>
  );
}

export default function OrderDetailView({ order, legActions, voice = 'GUEST' }: { order: OrderDetail; legActions?: (leg: OrderLeg) => ReactNode; voice?: Voice }) {
  const legs = currentLegs(order);
  return (
    <>
      <section className={`${card} mt-4 space-y-1 text-sm`} aria-label="Tổng tiền">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#F1F5FF] px-3 py-1 text-xs font-semibold text-[#0B2E68]" data-testid="order-state" data-state={order.state}>{ORDER_STATE_TEXT[order.state]}</span>
          <span className="text-xs text-[#656F81]">Tạo lúc {formatDateTime(order.createdAt)}</span>
          {order.paidAt && <span className="text-xs text-[#656F81]">· Thanh toán lúc {formatDateTime(order.paidAt)}</span>}
        </div>
        <Row label="Tạm tính" value={formatVnd(order.grossAmount)} />
        {order.discountAmount > 0 && <Row label="Giảm bằng điểm" value={`-${formatVnd(order.discountAmount)}`} tone="text-[#1E7B3A]" />}
        <Row label="Thực trả" value={<span data-testid="net-amount">{formatVnd(order.netAmount)}</span>} tone="text-base font-semibold" />
        {order.refundedAmount > 0 && <Row label="Đã hoàn tiền" value={<span data-testid="refunded-amount">{formatVnd(order.refundedAmount)}</span>} tone="text-[#1E7B3A]" />}
        {order.points && <Row label="Điểm thưởng đã dùng" value={`${order.points.points.toLocaleString('vi-VN')} điểm`} />}
      </section>

      <ul className="mt-4 space-y-3" aria-label="Dịch vụ trong đơn">
        {legs.map(leg => <LegItem key={leg.id} leg={leg} actions={legActions?.(leg)} voice={voice} />)}
      </ul>

      {order.payments.length > 0 && (
        <section className={`${card} mt-4`} aria-label="Thanh toán">
          <h2 className="text-base font-semibold">Thanh toán</h2>
          <ul className="mt-2 divide-y divide-[#EEF0F2] text-sm">
            {order.payments.map(p => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{formatVnd(p.amount)} · {{ OPEN: 'Đang chờ', SUCCEEDED: 'Thành công', FAILED: 'Thất bại', EXPIRED: 'Hết hạn', REVIEW_REQUIRED: 'Đang kiểm tra' }[p.state]}{p.late ? ' (sau hạn)' : ''}</span>
                <span className="text-[#656F81]">{formatDateTime(p.paidAt ?? p.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`${card} mt-4`} aria-label="Hoàn tiền">
        <h2 className="text-base font-semibold">Hoàn tiền</h2>
        {order.refunds.length === 0 && <p className="mt-2 text-sm text-[#656F81]">Chưa có khoản hoàn tiền nào.</p>}
        <ul className="mt-2 divide-y divide-[#EEF0F2] text-sm">
          {order.refunds.map(r => {
            const target = r.legId ? legs.concat(order.legs).find(l => l.id === r.legId) : null;
            return (
              <li key={r.id} className="space-y-1 py-2" data-testid="refund" data-state={r.state}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{formatVnd(r.amount)}{r.pointsReturned > 0 ? ` + ${r.pointsReturned.toLocaleString('vi-VN')} điểm` : ''}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${REFUND_TONE[r.state]}`}>{REFUND_STATE_TEXT[r.state]}</span>
                </div>
                <p className="text-xs text-[#656F81]">
                  {refundReasonText(r.reason, voice)}{target ? ` · ${describeLeg(target).title}` : ''} · {formatDateTime(r.completedAt ?? r.createdAt)}
                </p>
                {r.state === 'REQUESTED' && <p className="text-xs text-[#656F81]">Khoản hoàn tiền đang được xử lý, có thể mất một thời gian.</p>}
                {r.state === 'REVIEW_REQUIRED' && <p className="text-xs text-[#9A5B00]">{voice === 'ADMIN' ? 'Khoản hoàn tiền đang chờ kiểm tra.' : 'Khoản hoàn tiền đang được đội hỗ trợ kiểm tra.'}</p>}
                {r.state === 'FAILED' && <p className="text-xs text-[#B42318]">{voice === 'ADMIN' ? 'Hoàn tiền chưa thành công, cần xử lý thủ công.' : 'Hoàn tiền chưa thành công. Đội hỗ trợ sẽ xử lý thủ công.'}</p>}
              </li>
            );
          })}
        </ul>
      </section>

      {order.transitions.length > 0 && (
        <section className={`${card} mt-4`} aria-label="Lịch sử trạng thái">
          <h2 className="text-base font-semibold">Lịch sử trạng thái</h2>
          <ol className="mt-2 space-y-2 text-sm">
            {order.transitions.map((t, i) => {
              const leg = t.legId ? order.legs.find(l => l.id === t.legId) : null;
              return (
                <li key={`${t.occurredAt}-${i}`} className="flex flex-wrap justify-between gap-2">
                  <span>{transitionText(t.reason, voice)}{leg ? ` · ${describeLeg(leg).title}` : ''}</span>
                  <span className="text-xs text-[#656F81]">{formatDateTime(t.occurredAt)}</span>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </>
  );
}

