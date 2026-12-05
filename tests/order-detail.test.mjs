import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canOfferLegCancel, canOfferOrderCancel, createCancelAttempt, describeQuote, hasOpenRefund, nextDetailPollDelay, orderHref, orderHrefFor, transitionText,
} from '../lib/orders/detail.ts';
import { isOrderBacked, mergeHistory } from '../lib/orders/history.ts';
import { validateExternalRef, validateFailureReason } from '../lib/orders/admin.ts';
import { balanceDelta, transactionText } from '../lib/loyalty/transactions.ts';

const leg = (o = {}) => ({ id: 'l1', state: 'CONFIRMED', pendingAction: null, replacedByLegId: null, required: true, ...o });
const order = (state, legs = [leg()], refunds = [], extra = {}) => ({ id: 'o1', state, legs, refunds, expiresAt: null, ...extra });
const quoteLeg = (o = {}) => ({ legId: 'l1', type: 'TOUR', netAmount: 588000, alreadyRefunded: 0, providerRefundable: 600000, refundableAmount: 588000, pointsToReturn: 120, policyCode: null, policyVersion: 1, cancellable: true, reason: null, ...o });

test('quote view sums refundable points over cancellable legs and explains blocked ones', () => {
  const view = describeQuote({ totalRefundable: 588000, legs: [quoteLeg(), quoteLeg({ legId: 'l2', cancellable: false, reason: 'SERVICE_STARTED', pointsToReturn: 50 })] });
  assert.equal(view.total, 588000);
  assert.equal(view.points, 120);
  assert.equal(view.cancellable, true);
  assert.deepEqual(view.blocked.map(b => b.legId), ['l2']);
  assert.match(view.blocked[0].text, /bắt đầu/);
});

test('quote with nothing cancellable cannot be confirmed', () => {
  const view = describeQuote({ totalRefundable: 0, legs: [quoteLeg({ cancellable: false, reason: 'NOT_CANCELLABLE' })] });
  assert.equal(view.cancellable, false);
});

test('cancel actions are only offered on settled orders for idle confirmed legs', () => {
  assert.equal(canOfferLegCancel(order('CONFIRMED'), leg()), true);
  assert.equal(canOfferLegCancel(order('PARTIALLY_CONFIRMED'), leg()), true);
  assert.equal(canOfferLegCancel(order('CONFIRMED'), leg({ pendingAction: 'CANCEL' })), false);
  assert.equal(canOfferLegCancel(order('CONFIRMED'), leg({ state: 'CANCELLED' })), false);
  for (const state of ['AWAITING_PAYMENT', 'PAID', 'CONFIRMING', 'COMPENSATING', 'CANCELLED', 'REFUNDED']) assert.equal(canOfferLegCancel(order(state), leg()), false, state);
  assert.equal(canOfferOrderCancel(order('CONFIRMED')), true);
  assert.equal(canOfferOrderCancel(order('CONFIRMED', [leg({ state: 'CANCELLED' })])), false);
});

test('cancel attempt keeps its key across retries and changes it when the intent changes', () => {
  let n = 0;
  const attempt = createCancelAttempt(() => `key-${++n}`);
  const first = attempt.keyFor('leg:l1', 588000);
  assert.equal(attempt.keyFor('leg:l1', 588000), first);
  assert.notEqual(attempt.keyFor('leg:l1', 500000), first);
  assert.notEqual(attempt.keyFor('leg:l2', 500000), first);
  const before = attempt.keyFor('order', 1);
  attempt.reset();
  assert.notEqual(attempt.keyFor('order', 1), before);
});

test('detail polling covers open refunds slowly and stops on terminal refunds', () => {
  const requested = { id: 'r1', state: 'REQUESTED' };
  assert.equal(hasOpenRefund(order('CANCELLED', [], [requested])), true);
  assert.equal(nextDetailPollDelay(order('CANCELLED', [], [requested]), 0), 5000);
  assert.equal(nextDetailPollDelay(order('CONFIRMED', [leg({ pendingAction: 'CANCEL' })]), 0), 2000);
  assert.equal(nextDetailPollDelay(order('COMPENSATING'), 0), 2000);
  for (const state of ['SUCCEEDED', 'FAILED', 'REVIEW_REQUIRED']) assert.equal(nextDetailPollDelay(order('CANCELLED', [], [{ id: 'r', state }]), 0), null, state);
  assert.equal(nextDetailPollDelay(order('CONFIRMED'), 0), null);
});

test('order links keep checkout only for pre-payment states', () => {
  for (const s of ['HOLDING', 'NEEDS_REPLACEMENT', 'AWAITING_PAYMENT']) assert.equal(orderHref(order(s)), '/orders/o1/checkout', s);
  for (const s of ['PAID', 'CONFIRMING', 'CONFIRMED', 'COMPENSATING', 'CANCELLED', 'EXPIRED', 'REFUNDED']) assert.equal(orderHrefFor('o1', s), '/orders/o1', s);
});

test('unknown transition reasons get a neutral label', () => {
  assert.equal(transitionText('PAYMENT_SUCCEEDED'), 'Thanh toán thành công');
  assert.equal(transitionText('SOMETHING_NEW'), 'Cập nhật trạng thái');
});

const summary = (id, createdAt) => ({ id, createdAt, title: id, state: 'CONFIRMED' });
test('history merges bookings and orders newest first and hides order-backed bookings', () => {
  const bookings = [
    { id: 'b1', createdAt: '2027-01-05T10:00:00' },
    { id: 'b2', createdAt: '2027-01-07T10:00:00', bookingMode: 'ORDER_BACKED' },
    { id: 'b3', createdAt: '2027-01-08T10:00:00', orderId: 'o1' },
    { id: 'b4', createdAt: '2027-01-01T10:00:00', bookingMode: 'STANDALONE' },
  ];
  const merged = mergeHistory(bookings, [summary('o1', '2027-01-06T10:00:00Z'), summary('o2', '2027-01-09T10:00:00Z')]);
  assert.deepEqual(merged.map(e => `${e.type}:${e.id}`), ['ORDER:o2', 'ORDER:o1', 'BOOKING:b1', 'BOOKING:b4']);
  assert.equal(isOrderBacked(bookings[0]), false);
  assert.equal(isOrderBacked({ id: 'x', createdAt: '', orderId: '' }), false);
});

test('history treats zoneless booking times as Vietnam time', () => {
  const merged = mergeHistory([{ id: 'b', createdAt: '2027-01-05T10:00:00' }], [summary('o', '2027-01-05T02:00:00Z')]);
  assert.deepEqual(merged.map(e => e.id), ['b', 'o']);
  const earlier = mergeHistory([{ id: 'b', createdAt: '2027-01-05T08:00:00' }], [summary('o', '2027-01-05T02:00:00Z')]);
  assert.deepEqual(earlier.map(e => e.id), ['o', 'b']);
});

test('history tolerates empty inputs and unparseable dates', () => {
  assert.deepEqual(mergeHistory([], []), []);
  assert.equal(mergeHistory([{ id: 'b', createdAt: 'bad' }], [summary('o', '2027-01-01T00:00:00Z')]).at(-1).id, 'b');
});

test('admin refund inputs are trimmed and bounded', () => {
  assert.deepEqual(validateExternalRef('  REF-1 '), { ok: true, value: 'REF-1' });
  assert.equal(validateExternalRef('   ').ok, false);
  assert.equal(validateExternalRef('x'.repeat(201)).ok, false);
  assert.equal(validateFailureReason('').ok, false);
  assert.equal(validateFailureReason('y'.repeat(500)).ok, true);
  assert.equal(validateFailureReason('y'.repeat(501)).ok, false);
});

test('loyalty transactions show direction by type, including order and review types', () => {
  assert.equal(balanceDelta('ORDER_USE', 1000), -1000);
  assert.equal(balanceDelta('ORDER_RETURN', -300), 300);
  assert.equal(balanceDelta('ORDER_EARN', 120), 120);
  assert.equal(balanceDelta('REVIEW_REWARD', 50), 50);
  assert.equal(balanceDelta('REVIEW_REVOKE', 50), -50);
  assert.equal(balanceDelta('EARN', 10), 10);
  for (const t of ['ORDER_USE', 'ORDER_EARN', 'ORDER_RETURN', 'REVIEW_REWARD', 'REVIEW_REVOKE']) assert.notEqual(transactionText(t), 'Điều chỉnh điểm', t);
});
