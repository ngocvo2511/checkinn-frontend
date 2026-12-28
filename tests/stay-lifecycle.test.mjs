import { bookingStatusLabel } from '../lib/booking/status-label.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { hostActions, vietnamToday, canGuestCancel, canCancelAs, cancelErrorMessage, statusChangeErrorMessage, freeCancellationLabel, CANCEL_PAST_DEADLINE_MESSAGE } from '../lib/booking/stay-lifecycle.ts';

const at = iso => new Date(iso);
const booking = (status, checkInDate, checkOutDate, extra = {}) => ({ status, checkInDate, checkOutDate, ...extra });

test('Vietnam date rolls over at 17:00 UTC', () => {
  assert.equal(vietnamToday(at('2026-12-12T16:59:00Z')), '2026-12-12');
  assert.equal(vietnamToday(at('2026-12-12T17:00:00Z')), '2026-12-13');
});

test('check-in only from arrival day until before departure day', () => {
  const b = booking('CONFIRMED', '2026-12-13', '2026-12-15');
  assert.deepEqual(hostActions(b, at('2026-12-12T16:00:00Z')), []);
  assert.deepEqual(hostActions(b, at('2026-12-12T17:00:00Z')), ['CHECK_IN', 'NO_SHOW']);
  assert.deepEqual(hostActions(b, at('2026-12-14T16:59:00Z')), ['CHECK_IN', 'NO_SHOW']);
  assert.deepEqual(hostActions(b, at('2026-12-14T17:00:00Z')), ['NO_SHOW']);
});

test('no-show is offered for every confirmed booking from the arrival day', () => {
  const b = booking('CONFIRMED', '2026-12-13', '2026-12-15');
  assert.deepEqual(hostActions(b, at('2026-12-12T16:00:00Z')), []);
  assert.deepEqual(hostActions(b, at('2026-12-13T00:00:00Z')), ['CHECK_IN', 'NO_SHOW']);
  assert.deepEqual(hostActions(b, at('2026-12-20T00:00:00Z')), ['NO_SHOW']);
});

test('check-out is allowed early but not before arrival', () => {
  const b = booking('CHECKED_IN', '2026-12-13', '2026-12-15');
  assert.deepEqual(hostActions(b, at('2026-12-13T00:00:00Z')), ['CHECK_OUT']);
  assert.deepEqual(hostActions(b, at('2026-12-30T00:00:00Z')), ['CHECK_OUT']);
  assert.deepEqual(hostActions(b, at('2026-12-12T00:00:00Z')), []);
});

test('other statuses and unreadable dates offer nothing', () => {
  assert.deepEqual(hostActions(booking('CHECKED_OUT', '2026-12-01', '2026-12-02'), at('2026-12-12T00:00:00Z')), []);
  assert.deepEqual(hostActions(booking('CONFIRMED', 'bad', '2026-12-02'), at('2026-12-12T00:00:00Z')), []);
});

test('guest cancellation statuses', () => {
  for (const s of ['PENDING', 'PENDING_PAYMENT', 'CONFIRMED']) assert.equal(canGuestCancel(s), true);
  for (const s of ['CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW']) assert.equal(canGuestCancel(s), false);
});

test('error messages', () => {
  assert.equal(cancelErrorMessage({ status: 409, message: 'x' }), CANCEL_PAST_DEADLINE_MESSAGE);
  assert.equal(cancelErrorMessage({ status: 403, message: 'Forbidden' }), 'Bạn không có quyền hủy đặt phòng này.');
  assert.equal(cancelErrorMessage({ status: 422 }), 'Không thể hủy đặt phòng lúc này. Vui lòng thử lại.');
  for (const status of [0, 401, 503]) assert.equal(cancelErrorMessage({ status, message: 'Thông báo' }), 'Thông báo');
  assert.equal(cancelErrorMessage({ status: 400, message: 'Booking cannot be cancelled in its current state' }), 'Không thể hủy đơn ở trạng thái hiện tại');
  assert.match(statusChangeErrorMessage({ code: 'BEFORE_ARRIVAL', message: 'x' }, 'f'), /Chưa đến ngày nhận phòng/);
  assert.match(statusChangeErrorMessage({ code: 'AFTER_DEPARTURE' }, 'f'), /quá ngày trả phòng/);
  assert.equal(statusChangeErrorMessage({}, 'f'), 'f');
});

test('free cancellation label', () => {
  assert.equal(freeCancellationLabel(undefined), null);
  assert.equal(freeCancellationLabel('nope'), null);
  assert.equal(freeCancellationLabel('2026-12-12T05:00:00Z', { status: 'PENDING_PAYMENT', paidAmount: 0 }), null);
  assert.match(freeCancellationLabel('2026-12-12T05:00:00Z', { status: 'PENDING', paidAmount: 5 }), /Hủy miễn phí/);
  assert.match(freeCancellationLabel('2026-12-12T05:00:00Z', { status: 'CONFIRMED', paidAmount: 0 }), /Hủy miễn phí/);
  assert.match(freeCancellationLabel('2026-12-12T05:00:00Z'), /^Hủy miễn phí trước .*12\/12\/2026/);
});

test('only the guest or an admin sees the cancel control', () => {
  assert.equal(canCancelAs({ userId: 'u1', role: 'CUSTOMER' }, { userId: 'u1' }), true);
  assert.equal(canCancelAs({ userId: 'u2', role: 'OWNER' }, { userId: 'u1' }), false);
  assert.equal(canCancelAs({ userId: 'u2', role: 'ADMIN' }, { userId: 'u1' }), true);
  assert.equal(canCancelAs(null, { userId: 'u1' }), false);
  assert.equal(canCancelAs({ userId: 'u1', role: 'CUSTOMER' }, {}), false);
});

test('booking statuses have Vietnamese labels and an unknown one is not disguised', () => {
  assert.equal(bookingStatusLabel('CHECKED_OUT'), 'Đã trả phòng');
  for (const status of ['PENDING', 'PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW'])
    assert.doesNotMatch(bookingStatusLabel(status), /[A-Z]_|^[A-Z]+$/);
  for (const status of ['ARCHIVED', 'constructor']) assert.equal(bookingStatusLabel(status), status);
});
