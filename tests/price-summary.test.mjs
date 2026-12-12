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
