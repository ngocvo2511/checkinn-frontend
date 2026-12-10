'use client';

import { useEffect, useState } from 'react';
import type { OrderLeg } from '@/types/order';
import type { AuthorReview, LegReviewStatus, ReviewInput } from '@/types/review';
import { tourApi } from '@/lib/api/tours';
import { transportApi } from '@/lib/api/transport';
import { REVIEW_LIMITS, validateReview } from '@/lib/api/travel-reviews';
import { regulationsApi } from '@/lib/api/regulations';
import { loadReviewRewardHint } from '@/lib/review-reward';
import { reviewErrorText } from '@/lib/reviews/travel';
import { inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

const apiFor = (leg: Pick<OrderLeg, 'type'>) => (leg.type === 'BUS' ? transportApi.reviews : tourApi.reviews);

function ReviewForm({ initial, rewardHint, busy, error, onSubmit, onCancel }: {
  initial?: AuthorReview; rewardHint: string | null; busy: boolean; error: string | null;
  onSubmit: (input: ReviewInput) => void; onCancel: () => void;
}) {
  const [rating, setRating] = useState(initial?.rating ?? 8);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [content, setContent] = useState(initial?.content ?? '');
  const [local, setLocal] = useState<string | null>(null);
  return (
    <form className="mt-3 space-y-3" data-testid="leg-review-form" onSubmit={e => {
      e.preventDefault();
      const input = { rating, title, content };
      const problem = validateReview(input);
      setLocal(problem);
      if (!problem) onSubmit(input);
    }}>
      {rewardHint && (
        <p data-testid="review-reward-hint" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">{rewardHint}</p>
      )}
      <div>
        <label htmlFor="leg-review-rating" className="mb-1 block text-sm font-medium">Điểm: {rating}/10</label>
        <input id="leg-review-rating" type="range" min={REVIEW_LIMITS.ratingMin} max={REVIEW_LIMITS.ratingMax} value={rating} onChange={e => setRating(Number(e.target.value))} className="w-full" />
      </div>
      <div>
        <label htmlFor="leg-review-title" className="mb-1 block text-sm font-medium">Tiêu đề (không bắt buộc)</label>
        <input id="leg-review-title" value={title} maxLength={REVIEW_LIMITS.titleMax} onChange={e => setTitle(e.target.value)} className={inputClass} />
      </div>
      <div>
        <label htmlFor="leg-review-content" className="mb-1 block text-sm font-medium">Nội dung</label>
        <textarea id="leg-review-content" value={content} maxLength={REVIEW_LIMITS.contentMax} rows={4} onChange={e => setContent(e.target.value)} className={inputClass} />
      </div>
      {(local || error) && <p role="alert" className="text-sm text-[#B42318]">{local ?? error}</p>}
      <div className="flex gap-2">
        <button className={primaryButton} disabled={busy}>Gửi đánh giá</button>
        <button type="button" className={secondaryButton} onClick={onCancel}>Thôi</button>
      </div>
    </form>
  );
}

export default function LegReview({ token, leg }: { token: string; leg: OrderLeg }) {
  const [status, setStatus] = useState<LegReviewStatus | null>(null);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rewardHint, setRewardHint] = useState<string | null>(null);
  const legId = leg.id;
  const legType = leg.type;

  useEffect(() => {
    let active = true;
    apiFor({ type: legType }).legReview(token, legId).then(s => { if (active) setStatus(s); }).catch(() => { if (active) setStatus(null); });
    return () => { active = false; };
  }, [token, legId, legType]);

  useEffect(() => {
    if (!writing) return;
    let active = true;
    loadReviewRewardHint(regulationsApi.getReviewReward).then(hint => { if (active) setRewardHint(hint); });
    return () => { active = false; };
  }, [writing]);

  if (!status || (!status.eligible && !status.review)) return null;
  const review = status.review;

  async function submit(input: ReviewInput) {
    setBusy(true); setError(null);
    try {
      const saved = review ? await apiFor(leg).update(token, review.id, input) : await apiFor(leg).create(token, leg.id, input);
      setStatus({ eligible: false, review: saved });
      setWriting(false);
    } catch (e) { setError(reviewErrorText(e)); } finally { setBusy(false); }
  }

  async function remove() {
    if (!review) return;
    setBusy(true); setError(null);
    try {
      await apiFor(leg).remove(token, review.id);
      setStatus({ eligible: true, review: null });
      setDeleted(true);
    } catch (e) { setError(reviewErrorText(e)); } finally { setBusy(false); }
  }

  return (
    <div className="mt-3 border-t border-[#EEF0F2] pt-3" data-testid="leg-review">
      {review && !writing && (
        <div data-testid="leg-review-existing" className="text-sm">
          <p className="font-semibold">Đánh giá của bạn: {review.rating}/10{review.title ? ` · ${review.title}` : ''}</p>
          <p className="whitespace-pre-line text-[#383E48]">{review.content}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className={secondaryButton} onClick={() => { setWriting(true); setError(null); }}>Sửa đánh giá</button>
            <button type="button" className={secondaryButton} disabled={busy} onClick={() => void remove()}>Xóa đánh giá</button>
          </div>
          {error && <p role="alert" className="mt-2 text-sm text-[#B42318]">{error}</p>}
        </div>
      )}
      {!review && !writing && <button type="button" className={secondaryButton} onClick={() => setWriting(true)}>Viết đánh giá</button>}
      {writing && <ReviewForm initial={review ?? undefined} rewardHint={review || deleted ? null : rewardHint} busy={busy} error={error} onSubmit={input => void submit(input)} onCancel={() => { setWriting(false); setError(null); }} />}
    </div>
  );
}
