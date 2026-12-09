import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, awaitingServerExpiry, isPaymentUnderReview, canCancelBeforePayment, canReplace, checkoutItemIds, createCheckoutAttempt, currentLegs, datesBetween,
  defaultRequired, dropBlock, formatCountdown, isLatePayment, moveId, nextPollDelay, pollFailure, remainingMs, safePaymentUrl, shouldPollOrder,
} from '../lib/trips/flow.ts';

const leg = (overrides = {}) => ({ id: 'l1', type: 'HOTEL', state: 'HELD', required: true, replacedByLegId: null, pendingAction: null, ...overrides });
const order = (state, legs, extra = {}) => ({ state, legs, replacementsRemaining: 2, ...extra });

test('countdown formats mm:ss and h:mm:ss and never goes negative', () => {
  assert.equal(formatCountdown(0), '00:00');
  assert.equal(formatCountdown(-5000), '00:00');
  assert.equal(formatCountdown(61_000), '01:01');
  assert.equal(formatCountdown(59_100), '01:00');
  assert.equal(formatCountdown(3_725_000), '1:02:05');
});

test('remainingMs clamps at zero and tolerates missing or invalid deadlines', () => {
  const now = Date.parse('2027-01-01T00:00:00Z');
  assert.equal(remainingMs('2027-01-01T00:10:00Z', now), 600_000);
  assert.equal(remainingMs('2026-12-31T23:00:00Z', now), 0);
  assert.equal(remainingMs(null, now), null);
  assert.equal(remainingMs('not a date', now), null);
});

test('polling continues for in-flight states or any pending action and stops when settled', () => {
  for (const state of ['HOLDING', 'PAID', 'CONFIRMING', 'COMPENSATING']) assert.equal(shouldPollOrder(order(state, [leg()])), true, state);
  for (const state of ['AWAITING_PAYMENT', 'NEEDS_REPLACEMENT', 'CONFIRMED', 'EXPIRED', 'CANCELLED', 'REFUNDED']) {
    assert.equal(shouldPollOrder(order(state, [leg()])), false, state);
  }
  assert.equal(shouldPollOrder(order('AWAITING_PAYMENT', [leg(), leg({ id: 'l2', pendingAction: 'RELEASE' })])), true);
});

test('only optional failed legs can be dropped, and never the last live leg', () => {
  const failedOptional = leg({ id: 'a', state: 'HOLD_FAILED', required: false });
  const heldRequired = leg({ id: 'b', required: true });
  assert.equal(dropBlock(order('NEEDS_REPLACEMENT', [failedOptional, heldRequired]), failedOptional), null);
  const failedRequired = leg({ id: 'c', state: 'HOLD_FAILED', required: true });
  assert.equal(dropBlock(order('NEEDS_REPLACEMENT', [failedRequired, heldRequired]), failedRequired), 'REQUIRED');
  assert.equal(dropBlock(order('NEEDS_REPLACEMENT', [failedOptional]), failedOptional), 'NO_LEGS_LEFT');
  assert.equal(dropBlock(order('HOLDING', [failedOptional, heldRequired]), failedOptional), 'NOT_FAILED');
  assert.equal(dropBlock(order('NEEDS_REPLACEMENT', [failedOptional, heldRequired]), heldRequired), 'NOT_FAILED');
  const dropped = leg({ id: 'd', state: 'DROPPED', required: false });
  assert.equal(dropBlock(order('NEEDS_REPLACEMENT', [failedOptional, dropped]), failedOptional), 'NO_LEGS_LEFT');
});

test('replacement needs a failed leg, NEEDS_REPLACEMENT and replacements left', () => {
  const failed = leg({ state: 'HOLD_FAILED' });
  assert.equal(canReplace(order('NEEDS_REPLACEMENT', [failed]), failed), true);
  assert.equal(canReplace(order('NEEDS_REPLACEMENT', [failed], { replacementsRemaining: 0 }), failed), false);
  assert.equal(canReplace(order('HOLDING', [failed]), failed), false);
});

test('replaced legs are hidden from the current list', () => {
  const legs = [leg({ id: 'old', state: 'HOLD_FAILED', replacedByLegId: 'new' }), leg({ id: 'new', state: 'PENDING' })];
  assert.deepEqual(currentLegs({ legs }).map(l => l.id), ['new']);
});

test('the same checkout input reuses its idempotency key and a changed input gets a new one', () => {
  let n = 0;
  const attempt = createCheckoutAttempt(() => `key-${++n}`);
  const input = { tripId: 't', itemIds: ['b', 'a'], contact: { fullName: 'A', email: 'a@x.vn', phone: '0900000000' } };
  const first = attempt.keyFor(input);
  assert.equal(attempt.keyFor({ ...input, itemIds: ['a', 'b'] }), first);
  assert.notEqual(attempt.keyFor({ ...input, itemIds: ['a'] }), first);
  attempt.reset();
  assert.equal(attempt.keyFor({ ...input, itemIds: ['a'] }), 'key-3');
});

test('required defaults follow design D7', () => {
  assert.equal(defaultRequired('HOTEL_STAY'), true);
  assert.equal(defaultRequired('BUS_DEPARTURE'), true);
  assert.equal(defaultRequired('TOUR_DEPARTURE'), false);
});

test('checkout selection keeps only sellable items not already in an active order', () => {
  const item = (id, type, activeOrderId = null) => ({ id, type, activeOrderId });
  const days = [{ items: [item('h', 'HOTEL_STAY'), item('p', 'PLACE'), item('b', 'BUS_DEPARTURE', 'o1')] }];
  assert.deepEqual(checkoutItemIds(days, new Set(['h', 'p', 'b'])), ['h']);
});

test('cancel before payment is offered only for pre-payment states', () => {
  for (const state of ['HOLDING', 'NEEDS_REPLACEMENT', 'AWAITING_PAYMENT']) assert.equal(canCancelBeforePayment(state), true);
  for (const state of ['PAID', 'CONFIRMING', 'CONFIRMED', 'EXPIRED']) assert.equal(canCancelBeforePayment(state), false);
});

test('date helpers are zone-free', () => {
  assert.deepEqual(datesBetween('2027-01-30', '2027-02-02'), ['2027-01-30', '2027-01-31', '2027-02-01', '2027-02-02']);
  assert.equal(addDays('2027-12-31', 1), '2028-01-01');
  assert.deepEqual(moveId(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c']);
  assert.deepEqual(moveId(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
});

test('polling continues past the deadline until the server expires the order', () => {
  const now = Date.parse('2027-01-01T00:20:00Z');
  assert.equal(awaitingServerExpiry({ state: 'AWAITING_PAYMENT', expiresAt: '2027-01-01T00:15:00Z' }, now), true);
  assert.equal(awaitingServerExpiry({ state: 'AWAITING_PAYMENT', expiresAt: '2027-01-01T00:25:00Z' }, now), false);
  assert.equal(awaitingServerExpiry({ state: 'EXPIRED', expiresAt: '2027-01-01T00:15:00Z' }, now), false);
});

test('only web URLs are accepted as a payment redirect', () => {
  assert.equal(safePaymentUrl('https://sandbox.vnpayment.vn/pay?x=1'), 'https://sandbox.vnpayment.vn/pay?x=1');
  assert.equal(safePaymentUrl('javascript:alert(1)'), null);
  assert.equal(safePaymentUrl('http://sandbox.vnpayment.vn/pay'), null);
  assert.equal(safePaymentUrl('not a url'), null);
});

test('an idle pre-payment order is re-read once its deadline has passed', () => {
  const now = Date.parse('2027-01-01T00:00:00Z');
  const idle = (state, expiresAt) => ({ state, legs: [leg()], expiresAt });
  assert.equal(nextPollDelay(idle('AWAITING_PAYMENT', '2027-01-01T00:00:10Z'), now), 11_000);
  assert.equal(nextPollDelay(idle('NEEDS_REPLACEMENT', '2027-01-01T00:05:00Z'), now), 301_000);
  assert.equal(nextPollDelay(idle('AWAITING_PAYMENT', '2026-12-31T23:59:00Z'), now), 2000);
  assert.equal(nextPollDelay(idle('HOLDING', '2027-01-01T00:05:00Z'), now), 2000);
  assert.equal(nextPollDelay(idle('CONFIRMED', null), now), null);
  assert.equal(nextPollDelay(idle('EXPIRED', '2027-01-01T00:05:00Z'), now), null);
});

test('poll failures: auth stops for login, transient retries, anything else stops', () => {
  assert.equal(pollFailure('UNAUTHORIZED'), 'LOGIN');
  assert.equal(pollFailure('FORBIDDEN'), 'LOGIN');
  for (const code of ['NETWORK', 'TIMEOUT', 'UNAVAILABLE']) assert.equal(pollFailure(code), 'RETRY');
  assert.equal(pollFailure('INVALID_RESPONSE'), 'STOP');
});

test('a success on an order that is already expired, cancelled or refunded is a late payment', () => {
  assert.equal(isLatePayment('SUCCEEDED', 'EXPIRED'), true);
  assert.equal(isLatePayment('SUCCEEDED', 'CANCELLED'), true);
  assert.equal(isLatePayment('SUCCEEDED', 'REFUNDED'), true);
  assert.equal(isLatePayment('SUCCEEDED', 'PAID'), false);
  assert.equal(isLatePayment('FAILED', 'EXPIRED'), false);
});

test('a REVIEW_REQUIRED payment on a pre-payment order is detected as under review', () => {
  const pay = state => ({ payments: [{ state: 'SUCCEEDED' }, { state }] });
  for (const state of ['HOLDING', 'NEEDS_REPLACEMENT', 'AWAITING_PAYMENT']) assert.equal(isPaymentUnderReview({ state, ...pay('REVIEW_REQUIRED') }), true, state);
  assert.equal(isPaymentUnderReview({ state: 'AWAITING_PAYMENT', ...pay('OPEN') }), false);
  assert.equal(isPaymentUnderReview({ state: 'AWAITING_PAYMENT', payments: [] }), false);
  assert.equal(isPaymentUnderReview({ state: 'CONFIRMED', ...pay('REVIEW_REQUIRED') }), false);
});
