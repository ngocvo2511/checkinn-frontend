import test from 'node:test';
import assert from 'node:assert/strict';
import { canStartPayment, paymentOutcome, holdSecondsRemaining, canRecordOnsiteReceipt, onsiteReservationMessage } from '../lib/booking/payment-state.ts';

test('onsite room confirmation is separate from money and cannot be charged again', () => {
  const booking = {status:'CONFIRMED',paymentMethod:'HOTEL',paidAmount:0,onsiteReservationStatus:'V1_CONFIRMED'};
  assert.equal(canStartPayment(booking),false);
  assert.equal(canRecordOnsiteReceipt(booking),true);
  assert.equal(canRecordOnsiteReceipt({...booking,paidAmount:1000000}),false);
  for (const state of ['V1_PENDING','V1_REVIEW_REQUIRED']) {
    assert.equal(canRecordOnsiteReceipt({...booking,status:'PENDING_PAYMENT',onsiteReservationStatus:state}),false);
    assert.equal(canStartPayment({...booking,status:'PENDING_PAYMENT',onsiteReservationStatus:state}),false);
    assert.doesNotMatch(onsiteReservationMessage({...booking,status:'PENDING_PAYMENT',onsiteReservationStatus:state}), /Đặt phòng đã được xác nhận/);
  }
  assert.match(onsiteReservationMessage(booking),/thực thu tiền/);
  assert.doesNotMatch(onsiteReservationMessage({...booking,status:'CANCELLED'}),/Đặt phòng đã được xác nhận/);
});
import { bookingAttempt } from '../lib/booking/creation-command.ts';

test('booking retries retain a command key; changed input starts a different attempt', () => {
  const first = bookingAttempt(null, { hotelId: 'hotel', quantity: 1 });
  assert.match(first.key, /^[\da-f-]{36}$/);
  assert.equal(bookingAttempt(first, { hotelId: 'hotel', quantity: 1 }), first);
  const changed = bookingAttempt(first, { hotelId: 'hotel', quantity: 2 });
  assert.notEqual(changed.key, first.key);
  assert.notEqual(bookingAttempt(null, { hotelId: 'hotel', quantity: 1 }).key, first.key);
});

test('hold countdown requires an absolute server deadline and never manufactures a TTL', () => {
  const now = Date.parse('2026-11-05T03:00:00Z');
  for (const deadline of [undefined, null, '', 'bad-date', '2026-11-05T03:15:00', '2026-02-30T03:15:00Z']) {
    assert.equal(holdSecondsRemaining(deadline, now), null);
  }
  assert.equal(holdSecondsRemaining('2026-11-05T03:15:00Z', now), 900);
  assert.equal(holdSecondsRemaining('2026-11-05T10:15:00+07:00', now), 900);
  assert.equal(holdSecondsRemaining('2026-11-05T02:59:59Z', now), 0);
  assert.equal(holdSecondsRemaining('2026-11-05T03:00:00Z', now), 0);
});

test('received money waiting for stock reconciliation cannot be charged again', () => {
  assert.equal(canStartPayment({ status: 'PENDING_PAYMENT', paidAmount: 1000000 }), false);
  assert.equal(paymentOutcome('COMPLETED', 'PENDING_PAYMENT').status, 'pending');
  assert.match(paymentOutcome('COMPLETED', 'PENDING_PAYMENT').message, /không thanh toán lại/);
});
test('reservation confirmation requires both financial and booking confirmation', () => {
  assert.equal(paymentOutcome('COMPLETED', 'CONFIRMED').status, 'success');
  assert.equal(paymentOutcome('PENDING', 'CONFIRMED').status, 'pending');
  assert.equal(paymentOutcome('COMPLETED').status, 'pending');
});
test('cancelled booking with money received points to refund review', () => {
  const outcome = paymentOutcome('COMPLETED', 'CANCELLED');
  assert.equal(outcome.status, 'pending');
  assert.match(outcome.message, /hoàn tiền/);
});
test('only an unpaid pending booking can start payment', () => {
  assert.equal(canStartPayment({ status: 'PENDING', paidAmount: 0 }), true);
  assert.equal(canStartPayment({ status: 'PENDING_PAYMENT', paidAmount: '0' }), true);
  for (const paidAmount of [undefined, null, -1, NaN, 'unknown']) {
    assert.equal(canStartPayment({ status: 'PENDING', paidAmount }), false);
  }
  assert.equal(canStartPayment({ status: 'CANCELLED', paidAmount: 0 }), false);
});

test('committed paid recovery is distinct from room success and never enables a second charge',() => {
  for(const paidReservationStatus of ['V1_PENDING','V1_REVIEW_REQUIRED']) {
    assert.equal(paymentOutcome('COMPLETED','CONFIRMED',paidReservationStatus).status,'pending');
    assert.equal(canStartPayment({status:'PENDING_PAYMENT',paidAmount:0,paidReservationStatus}),false);
  }
  assert.equal(paymentOutcome('COMPLETED','CONFIRMED','V1_CONFIRMED').status,'success');
  assert.equal(paymentOutcome('COMPLETED','CANCELLED','V1_RELEASED').status,'pending');
});

import { holdAllowsVnPay, vnPayInitMessage, paidReservationMessage, REFUND_PENDING_MESSAGE } from '../lib/booking/payment-state.ts';

test('VNPay needs at least three minutes of hold and HOLD_TOO_SHORT maps to the guest message', () => {
  assert.equal(holdAllowsVnPay(null), false);
  assert.equal(holdAllowsVnPay(179), false);
  assert.equal(holdAllowsVnPay(180), true);
  assert.equal(vnPayInitMessage({ code: 'HOLD_TOO_SHORT', message: 'raw' }, 'x'), 'Không đủ thời gian thanh toán, vui lòng đặt lại');
  assert.equal(vnPayInitMessage({ code: 'CONFLICT', message: 'raw' }, 'x'), 'raw');
  assert.equal(vnPayInitMessage(null, 'x'), 'x');
});

test('refund pending replaces the generic paid-reservation message and blocks a new payment', () => {
  const booking = { status: 'PENDING_PAYMENT', paidAmount: 0, paidReservationStatus: 'V1_REFUND_PENDING' };
  assert.equal(paidReservationMessage(booking), REFUND_PENDING_MESSAGE);
  assert.equal(paidReservationMessage({ ...booking, status: 'CANCELLED' }), REFUND_PENDING_MESSAGE);
  assert.equal(canStartPayment(booking), false);
});


test('a completed payment on a refund-pending booking shows the refund message, even when cancelled', () => {
  for (const status of ['CANCELLED', 'PENDING_PAYMENT', 'CONFIRMED']) {
    const outcome = paymentOutcome('COMPLETED', status, 'V1_REFUND_PENDING');
    assert.equal(outcome.status, 'pending');
    assert.equal(outcome.message, REFUND_PENDING_MESSAGE);
  }
});
