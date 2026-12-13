import type { AuthorReview, LegReviewStatus, ReviewInput, ReviewPage } from '../../types/review.ts';
import { isCount, isObject, isOptionalText, isText, query } from './travel-request.ts';
import type { travelRequest } from './travel-request.ts';

export const REVIEW_LIMITS = { ratingMin: 1, ratingMax: 10, contentMin: 10, contentMax: 2000, titleMax: 120 } as const;

const isRating = (v: unknown) => Number.isInteger(v) && (v as number) >= REVIEW_LIMITS.ratingMin && (v as number) <= REVIEW_LIMITS.ratingMax;

export const isAuthorReview = (v: unknown): v is AuthorReview => isObject(v) && isText(v.id) && isText(v.orderLegId)
  && isRating(v.rating) && isOptionalText(v.title) && typeof v.content === 'string'
  && isText(v.createdAt) && isText(v.updatedAt);

const isPublicReview = (v: unknown) => isObject(v) && isText(v.id) && isRating(v.rating) && isOptionalText(v.title)
  && typeof v.content === 'string' && isText(v.createdAt) && v.label === 'VERIFIED_TRAVELLER';

export const isReviewPage = (v: unknown): v is ReviewPage => isObject(v) && Array.isArray(v.items) && v.items.every(isPublicReview)
  && isCount(v.count) && (v.averageRating === null || typeof v.averageRating === 'number')
  && isCount(v.page) && isCount(v.size) && isCount(v.totalPages)
  && (v.count === 0) === (v.averageRating === null);

const isLegStatus = (v: unknown): v is LegReviewStatus => isObject(v) && typeof v.eligible === 'boolean'
  && (v.review === null || isAuthorReview(v.review));

export function validateReview(input: ReviewInput): string | null {
  if (!isRating(input.rating)) return 'Hãy chọn điểm từ 1 đến 10.';
  const length = input.content.trim().length;
  if (length < REVIEW_LIMITS.contentMin) return `Nội dung cần ít nhất ${REVIEW_LIMITS.contentMin} ký tự.`;
  if (length > REVIEW_LIMITS.contentMax) return `Nội dung tối đa ${REVIEW_LIMITS.contentMax} ký tự.`;
  if ((input.title ?? '').trim().length > REVIEW_LIMITS.titleMax) return `Tiêu đề tối đa ${REVIEW_LIMITS.titleMax} ký tự.`;
  return null;
}

export const cleanReview = (input: ReviewInput): ReviewInput => ({
  rating: input.rating, title: input.title?.trim() ? input.title.trim() : null, content: input.content.trim(),
});

type Api = ReturnType<typeof travelRequest>;

/** Both services expose the same review shapes; only the public/operator listing paths differ. */
export function reviewEndpoints(api: Api, publicPath: (listingId: string) => string, operatorPath: (listingId: string) => string) {
  const enc = encodeURIComponent;
  const paged = (params: { page?: number; size?: number }) => query({ page: params.page, size: params.size });
  return {
    legReview: (token: string, legId: string) =>
      api.call<LegReviewStatus>(`/legs/${enc(legId)}/review`, { token }, isLegStatus),
    create: (token: string, legId: string, input: ReviewInput) =>
      api.call<AuthorReview>(`/legs/${enc(legId)}/review`, { token, method: 'POST', json: cleanReview(input) }, isAuthorReview),
    update: (token: string, reviewId: string, input: ReviewInput) =>
      api.call<AuthorReview>(`/reviews/${enc(reviewId)}`, { token, method: 'PUT', json: cleanReview(input) }, isAuthorReview),
    remove: (token: string, reviewId: string) => api.callEmpty(`/reviews/${enc(reviewId)}`, { token, method: 'DELETE' }),
    list: (listingId: string, params: { page?: number; size?: number } = {}) =>
      api.read<ReviewPage>(`${publicPath(enc(listingId))}${paged(params)}`, isReviewPage),
    operatorList: (token: string, listingId: string, params: { page?: number; size?: number } = {}) =>
      api.call<ReviewPage>(`${operatorPath(enc(listingId))}${paged(params)}`, { token }, isReviewPage),
  };
}
