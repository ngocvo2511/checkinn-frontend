import test from 'node:test';
import assert from 'node:assert/strict';
import { transportApi } from '../lib/api/transport.ts';
import { tourApi } from '../lib/api/tours.ts';
import { TravelApiError } from '../lib/api/travel-request.ts';
import { validateReview, cleanReview } from '../lib/api/travel-reviews.ts';
import { reviewErrorText, reviewableLeg, averageText } from '../lib/reviews/travel.ts';

async function mocked(fetcher, run) {
  const previous = globalThis.fetch;
  globalThis.fetch = fetcher;
  try { await run(); } finally { globalThis.fetch = previous; }
}
const reply = (status, body) => async () => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const T = '2027-01-01T00:00:00Z';
const author = (extra = {}) => ({ id: 'rv1', orderLegId: 'l1', rating: 9, title: null, content: 'Chuyến đi rất tốt', createdAt: T, updatedAt: T, ...extra });
const pub = { id: 'rv1', rating: 9, title: 'Tốt', content: 'Chuyến đi rất tốt', createdAt: T, label: 'VERIFIED_TRAVELLER' };
const page = (extra = {}) => ({ items: [pub], count: 1, averageRating: 9, page: 0, size: 10, totalPages: 1, ...extra });

test('public lists are unauthenticated and use each service path', async () => {
  const seen = [];
  await mocked(async (url, init) => { seen.push({ url: String(url), auth: init.headers.Authorization }); return reply(200, page())(); }, async () => {
    assert.equal((await transportApi.reviews.list('r1', { page: 1 })).count, 1);
    await tourApi.reviews.list('t1');
  });
  assert.match(seen[0].url, /\/api\/transport\/routes\/r1\/reviews\?page=1$/);
  assert.match(seen[1].url, /\/api\/tours\/t1\/reviews$/);
  assert.equal(seen[0].auth, undefined);
});

test('operator lists use the owner paths with a token', async () => {
  const seen = [];
  await mocked(async (url, init) => { seen.push({ url: String(url), auth: init.headers.Authorization }); return reply(200, page())(); }, async () => {
    await transportApi.reviews.operatorList('tok', 'r1');
    await tourApi.reviews.operatorList('tok', 't1');
  });
  assert.match(seen[0].url, /\/api\/transport\/operator\/routes\/r1\/reviews$/);
  assert.match(seen[1].url, /\/api\/tours\/operator\/tours\/t1\/reviews$/);
  assert.equal(seen[1].auth, 'Bearer tok');
});

test('leg status, create, update and delete hit the contract paths', async () => {
  const seen = [];
  await mocked(async (url, init) => {
    seen.push({ url: String(url), method: init.method, body: init.body });
    if (init.method === 'DELETE') return new Response(null, { status: 204 });
    if (init.method === 'GET') return reply(200, { eligible: true, review: null })();
    return reply(init.method === 'POST' ? 201 : 200, author())();
  }, async () => {
    assert.deepEqual(await tourApi.reviews.legReview('tok', 'l1'), { eligible: true, review: null });
    await tourApi.reviews.create('tok', 'l1', { rating: 9, title: '  ', content: '  Chuyến đi rất tốt  ' });
    await transportApi.reviews.update('tok', 'rv1', { rating: 8, title: 'T', content: 'Nội dung đủ dài rồi' });
    await transportApi.reviews.remove('tok', 'rv1');
  });
  assert.match(seen[0].url, /\/api\/tours\/legs\/l1\/review$/);
  assert.deepEqual(JSON.parse(seen[1].body), { rating: 9, title: null, content: 'Chuyến đi rất tốt' });
  assert.equal(seen[2].method, 'PUT');
  assert.match(seen[2].url, /\/api\/transport\/reviews\/rv1$/);
  assert.equal(seen[3].method, 'DELETE');
});

test('malformed pages are rejected', async () => {
  for (const bad of [page({ averageRating: null }), page({ items: [{ ...pub, label: 'OTHER' }] }), page({ count: -1 })]) {
    await mocked(reply(200, bad), async () => {
      await assert.rejects(tourApi.reviews.list('t1'), e => e instanceof TravelApiError && e.code === 'INVALID_RESPONSE');
    });
  }
  await mocked(reply(200, page({ items: [], count: 0, averageRating: null })), async () => {
    assert.equal((await tourApi.reviews.list('t1')).averageRating, null);
  });
});

test('error text depends on the status, not the server code', async () => {
  for (const [status, code] of [[409, 'REVIEW_ALREADY_EXISTS'], [409, 'REVIEW_EXISTS']]) {
    await mocked(reply(status, { error: code }), async () => {
      await assert.rejects(tourApi.reviews.create('t', 'l1', { rating: 5, title: null, content: 'đủ mười ký tự' }), e => /đã đánh giá/.test(reviewErrorText(e)));
    });
  }
  for (const code of ['REVIEW_NOT_ALLOWED', 'FORBIDDEN']) {
    await mocked(reply(403, { error: code }), async () => {
      await assert.rejects(transportApi.reviews.legReview('t', 'l1'), e => /chưa thể đánh giá/.test(reviewErrorText(e)));
    });
  }
});

test('form validation follows the contract limits', () => {
  assert.equal(validateReview({ rating: 5, title: null, content: 'đủ mười ký tự' }), null);
  assert.ok(validateReview({ rating: 0, title: null, content: 'đủ mười ký tự' }));
  assert.ok(validateReview({ rating: 11, title: null, content: 'đủ mười ký tự' }));
  assert.ok(validateReview({ rating: 5, title: null, content: '   ngắn   ' }));
  assert.ok(validateReview({ rating: 5, title: 'x'.repeat(121), content: 'đủ mười ký tự' }));
  assert.ok(validateReview({ rating: 5, title: null, content: 'x'.repeat(2001) }));
  assert.equal(cleanReview({ rating: 5, title: ' ', content: ' a ' }).title, null);
});

test('only confirmed bus and tour legs are checked for review', () => {
  assert.equal(reviewableLeg({ type: 'BUS', state: 'CONFIRMED' }), true);
  assert.equal(reviewableLeg({ type: 'TOUR', state: 'CONFIRMED' }), true);
  assert.equal(reviewableLeg({ type: 'HOTEL', state: 'CONFIRMED' }), false);
  assert.equal(reviewableLeg({ type: 'BUS', state: 'CANCELLED' }), false);
  assert.equal(averageText(null), '–');
  assert.equal(averageText(8.5), '8.5');
});
