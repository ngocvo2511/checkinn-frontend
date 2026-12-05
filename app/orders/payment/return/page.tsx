'use client';

import { Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { orderApi } from '@/lib/api/orders';
import { isLatePayment } from '@/lib/trips/flow';
import { orderHrefFor } from '@/lib/orders/detail';
import type { VnPayReturnResult } from '@/types/order';
import TravelShell, { StateMessage, errorText, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

const OUTCOME: Record<VnPayReturnResult['outcome'], { title: string; detail: string }> = {
  SUCCEEDED: { title: 'Thanh toán thành công', detail: 'Chúng tôi đang xác nhận từng dịch vụ với nhà cung cấp. Bạn có thể theo dõi tiến độ ở trang đơn.' },
  FAILED: { title: 'Thanh toán không thành công', detail: 'Bạn chưa bị trừ tiền. Nếu đơn còn trong thời gian giữ chỗ, bạn có thể thanh toán lại.' },
  REVIEW_REQUIRED: { title: 'Thanh toán cần được kiểm tra', detail: 'Chúng tôi đang đối soát giao dịch này. Vui lòng không thanh toán lại và liên hệ hỗ trợ nếu cần.' },
};

// VNPay signs the exact query string, so it is forwarded as the browser has it rather than re-encoded by useSearchParams.
const subscribeNever = () => () => {};

type Result = { key: string; data: VnPayReturnResult | null; error: string | null };

function PaymentReturn() {
  useSearchParams();
  const query = useSyncExternalStore(subscribeNever, () => window.location.search, () => null);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!query) return;
    let active = true;
    // The server stores the first verified result, so a repeated call (refresh, StrictMode) returns the same outcome.
    orderApi.vnpayReturn(query)
      .then(data => { if (active) setResult({ key: query, data, error: null }); })
      .catch(e => { if (active) setResult({ key: query, data: null, error: errorText(e) }); });
    return () => { active = false; };
  }, [query]);

  if (query === null) return null;
  if (!query) {
    return <StateMessage title="Không có kết quả thanh toán" detail="Trang này chỉ hiển thị sau khi bạn quay về từ VNPay." action={<Link href="/trips" className={secondaryButton}>Chuyến đi của tôi</Link>} />;
  }
  if (result?.key !== query) return <p role="status" className="text-sm text-[#656F81]">Đang xác thực thanh toán…</p>;
  if (!result.data) {
    return <StateMessage title="Chưa xác minh được kết quả thanh toán" detail={`${result.error} Vui lòng kiểm tra lại đơn trước khi thanh toán lại.`}
      action={<Link href="/trips" className={secondaryButton}>Chuyến đi của tôi</Link>} />;
  }
  const text = isLatePayment(result.data.outcome, result.data.orderState)
    ? { title: 'Đã nhận thanh toán sau hạn giữ chỗ', detail: 'Bạn đã thanh toán sau khi hết thời gian giữ chỗ nên đơn không được xác nhận. Số tiền sẽ được hoàn lại toàn bộ.' }
    : OUTCOME[result.data.outcome];
  return <StateMessage title={text.title} detail={text.detail}
    action={<Link href={orderHrefFor(result.data.orderId, result.data.orderState)} className={primaryButton}>Xem đơn</Link>} />;
}

export default function PaymentReturnPage() {
  return <TravelShell><Suspense fallback={null}><PaymentReturn /></Suspense></TravelShell>;
}
