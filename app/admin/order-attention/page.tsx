'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminOrderFrame from '@/components/orders/AdminOrderFrame';
import { useAuth } from '@/hooks/useAuth';
import { orderApi } from '@/lib/api/orders';
import { formatVnd } from '@/lib/api/travel-request';
import { adminOrderHref, ATTENTION_TEXT } from '@/lib/orders/admin';
import { ORDER_STATE_TEXT } from '@/lib/orders/detail';
import type { AdminAttentionOrder } from '@/types/order';
import { ErrorNote, card, errorText, formatDateTime } from '@/components/travel/TravelShell';

export default function OrderAttentionPage() {
  const { user } = useAuth();
  const token = user?.role === 'ADMIN' ? user.token : '';
  const [items, setItems] = useState<AdminAttentionOrder[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    orderApi.admin.attention(token)
      .then(page => { if (active) { setItems(page.items); setError(null); } })
      .catch(e => { if (active) setError(errorText(e)); })
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [token]);

  return (
    <AdminOrderFrame>
        <div className="max-w-5xl space-y-5">
          <div>
            <h1 className="text-2xl font-semibold text-[#1F2226]">Đơn cần xử lý</h1>
            <p className="mt-1 text-sm text-[#656F81]">Các đơn bị kẹt khi hủy, xác nhận hoặc hoàn tiền, xếp theo thời gian cập nhật cũ nhất.</p>
          </div>
          <ErrorNote message={error} />
          <section className={card} aria-label="Đơn cần xử lý">
            {loaded && items.length === 0 && <p className="text-sm text-[#656F81]">Không có đơn nào cần xử lý.</p>}
            <ul className="divide-y divide-[#EEF0F2]">
              {items.map(item => (
                <li key={item.orderId} className="flex flex-wrap items-start justify-between gap-3 py-3" data-testid="attention-order">
                  <div className="min-w-0">
                    <p className="font-semibold">{item.title}</p>
                    <p className="text-xs text-[#656F81]">{ORDER_STATE_TEXT[item.state]} · Cập nhật {formatDateTime(item.updatedAt)}</p>
                    <ul className="mt-1 flex flex-wrap gap-1">
                      {item.reasons.map(r => <li key={r} className="rounded-full bg-[#FFF4E5] px-2.5 py-0.5 text-xs font-semibold text-[#9A5B00]">{ATTENTION_TEXT[r]}</li>)}
                    </ul>
                    <p className="mt-1 text-sm text-[#383E48]">Thực trả {formatVnd(item.netAmount)} · Đã hoàn {formatVnd(item.refundedAmount)}{item.openRefundAmount > 0 ? ` · Chưa hoàn ${formatVnd(item.openRefundAmount)}` : ''}</p>
                    {item.reviewReason && <p className="text-xs text-[#656F81]">Ghi chú: {item.reviewReason}</p>}
                  </div>
                  <Link href={adminOrderHref(item.orderId)} className="text-sm font-semibold text-[#0057FF]">Xem đơn</Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
    </AdminOrderFrame>
  );
}
