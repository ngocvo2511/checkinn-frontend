'use client';

import { useCallback, useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import type { ReviewPage } from '@/types/review';
import { averageText } from '@/lib/reviews/travel';
import { ErrorNote, card, errorText, formatDate, secondaryButton } from '@/components/travel/TravelShell';

export default function ReviewList({ load, title = 'Đánh giá của khách' }: { load: (page: number) => Promise<ReviewPage>; title?: string }) {
  const [data, setData] = useState<ReviewPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let active = true;
    load(0).then(page => { if (active) setData(page); }).catch(e => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, [load]);

  const more = useCallback(async () => {
    if (!data) return;
    setLoadingMore(true);
    try {
      const next = await load(data.page + 1);
      setData({ ...next, items: [...data.items, ...next.items] });
    } catch (e) { setError(errorText(e)); } finally { setLoadingMore(false); }
  }, [data, load]);

  return (
    <section className={card} data-testid="travel-reviews">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {data && (
          <p className="flex items-center gap-1 text-sm" data-testid="review-summary">
            <Star className="h-4 w-4 text-[#F59E0B]" />
            <strong data-testid="review-average">{averageText(data.averageRating)}</strong>
            <span className="text-[#656F81]">/10 · <span data-testid="review-count">{data.count}</span> đánh giá</span>
          </p>
        )}
      </div>
      <ErrorNote message={error} />
      {data && data.count === 0 && <p className="mt-2 text-sm text-[#656F81]">Chưa có đánh giá.</p>}
      <ul className="mt-3 divide-y divide-[#EEF0F2]">
        {data?.items.map(r => (
          <li key={r.id} className="py-3 text-sm" data-testid="review-item">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{r.rating}/10</span>
              {r.title && <span className="font-medium">{r.title}</span>}
              <span className="rounded-full bg-[#E7F6EC] px-2 py-0.5 text-xs font-semibold text-[#1E7B3A]">Khách đã đi</span>
              <span className="text-xs text-[#656F81]">{formatDate(r.createdAt.slice(0, 10))}</span>
            </div>
            <p className="mt-1 whitespace-pre-line text-[#383E48]">{r.content}</p>
          </li>
        ))}
      </ul>
      {data && data.page + 1 < data.totalPages && (
        <button type="button" className={`${secondaryButton} mt-2`} disabled={loadingMore} onClick={() => void more()}>Xem thêm</button>
      )}
    </section>
  );
}
