'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import AdminOrderFrame from '@/components/orders/AdminOrderFrame';
import AdminResolvePanel from '@/components/orders/AdminResolvePanel';
import OrderDetailView from '@/components/orders/OrderDetailView';
import { useAuth } from '@/hooks/useAuth';
import { orderApi } from '@/lib/api/orders';
import type { OrderDetail } from '@/types/order';
import { ErrorNote, errorText } from '@/components/travel/TravelShell';

export default function AdminOrderPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const token = user?.role === 'ADMIN' ? user.token : '';
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(v => v + 1), []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    orderApi.get(token, id)
      .then(o => { if (active) { setOrder(o); setError(null); } })
      .catch(e => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, [token, id, version]);

  return (
    <AdminOrderFrame>
        <div className="max-w-4xl">
          <Link href="/admin/order-attention" className="text-sm text-[#0057FF]">Đơn cần xử lý</Link>
          <h1 className="mt-2 text-2xl font-semibold text-[#1F2226]">{order?.title ?? 'Chi tiết đơn'}</h1>
          <div className="mt-3"><ErrorNote message={error} /></div>
          {order?.needsReview && <p className="mt-3 rounded-xl bg-[#FFF4E5] px-3 py-2 text-sm text-[#9A5B00]" role="status">Đơn này đang được đánh dấu cần kiểm tra.</p>}
          {order && token && <AdminResolvePanel order={order} token={token} onResolved={refresh} />}
          {order && <OrderDetailView order={order} voice="ADMIN" />}
        </div>
    </AdminOrderFrame>
  );
}
