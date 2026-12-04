import test from 'node:test';
import assert from 'node:assert/strict';
import { loadReviewRewardHint, reviewRewardHint, pointsDisplay, POINTS_DEBT_EXPLANATION } from '../lib/review-reward.ts';

test('hint shows only for a positive whole reward', () => {
  assert.equal(reviewRewardHint(20), 'Đánh giá này nhận được 20 điểm');
  for (const value of [0, -5, 1.5, Number.NaN]) assert.equal(reviewRewardHint(value), null, String(value));
});

test('hint loader maps on, off and failure', async () => {
  assert.match(await loadReviewRewardHint(async () => ({ points: 20 })), /20 điểm/);
  assert.equal(await loadReviewRewardHint(async () => ({ points: 0 })), null);
  assert.equal(await loadReviewRewardHint(async () => { throw new Error('boom'); }), null);
});

test('negative available points render as a debt with the explanation', () => {
  assert.deepEqual(pointsDisplay(-20), { debt: true, label: 'Điểm đang nợ', amount: 20 });
  assert.deepEqual(pointsDisplay(30), { debt: false, label: 'Điểm tích luỹ', amount: 30 });
  assert.deepEqual(pointsDisplay(0), { debt: false, label: 'Điểm tích luỹ', amount: 0 });
  assert.deepEqual(pointsDisplay(undefined), { debt: false, label: 'Điểm tích luỹ', amount: 0 });
  assert.match(POINTS_DEBT_EXPLANATION, /trừ vào khoản nợ trước/);
});
