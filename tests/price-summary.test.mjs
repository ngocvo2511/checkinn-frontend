import test from 'node:test';
import assert from 'node:assert/strict';
import { priceSummary, stayNights } from '../lib/booking/price-summary.ts';

const booking = (extra = {}) => ({
  checkInDate: '2027-01-01', checkOutDate: '2027-01-04', totalAmount: 5_700_000,
  items: [{ unitPrice: 1_000_000, quantity: 2 }], ...extra,
});

test('lines sum to the server total when points were used', () => {
  const s = priceSummary(booking({ usedPoints: 300, pointsDiscountAmount: 300_000 }));
  assert.equal(s.roomSubtotal, 6_000_000);
  assert.equal(s.roomSubtotal - s.pointsDiscount, s.total);
  assert.equal(s.usedPoints, 300);
});

test('absent points fields mean no discount line', () => {
  const s = priceSummary(booking({ totalAmount: 6_000_000 }));
  assert.equal(s.pointsDiscount, 0);
  assert.equal(s.roomSubtotal, s.total);
});

test('nights are taken from stored dates even when in the past', () => {
  assert.equal(stayNights('2020-02-01', '2020-02-03'), 2);
  assert.equal(stayNights(undefined, undefined), 1);
});

test('multi-item bookings sum item subtotals and add a voucher line', () => {
  const s = priceSummary({
    checkInDate: '2027-01-01', checkOutDate: '2027-01-03', totalAmount: 4_400_000, voucherDiscount: 100_000, pointsDiscountAmount: 0,
    items: [{ subtotal: 2_000_000, nights: 2, quantity: 1, unitPrice: 1_000_000 }, { unitPrice: 1_250_000, quantity: 1, nights: 2 }],
  });
  assert.equal(s.roomSubtotal, 2_000_000 + 2_500_000);
  assert.equal(s.itemCount, 2);
  assert.equal(s.voucherDiscount, 100_000);
  assert.equal(s.reconciled, true);
});

test('voucher and points together reconcile with the total', () => {
  const s = priceSummary(booking({ totalAmount: 5_600_000, voucherDiscount: 100_000, pointsDiscountAmount: 300_000 }));
  assert.equal(s.reconciled, true);
});

test('a total that does not reconcile is flagged so only the total is shown', () => {
  assert.equal(priceSummary(booking({ totalAmount: 5_000_000 })).reconciled, false);
  assert.equal(priceSummary(booking({ items: [] })).reconciled, false);
});

test('an item nights value wins over the stay dates', () => {
  const s = priceSummary(booking({ items: [{ unitPrice: 1_000_000, quantity: 1, nights: 2 }], totalAmount: 2_000_000 }));
  assert.equal(s.nights, 2);
  assert.equal(s.reconciled, true);
});
