import test from 'node:test';
import assert from 'node:assert/strict';
import { fromToday, isPastDay } from '../lib/booking/bookable-date.ts';
import { vietnamToday } from '../lib/booking/stay-lifecycle.ts';

test('only days before today are past, and an empty date is not', () => {
  assert.equal(isPastDay('2026-12-27', '2026-12-28'), true);
  assert.equal(isPastDay('2026-12-28', '2026-12-28'), false);
  assert.equal(isPastDay('2027-01-01', '2026-12-28'), false);
  for (const empty of ['', null, undefined]) assert.equal(isPastDay(empty, '2026-12-28'), false);
});

test('a missing or past day becomes today', () => {
  for (const day of ['', null, undefined, '2026-12-27', '2025-12-31']) assert.equal(fromToday(day, '2026-12-28'), '2026-12-28');
  assert.equal(fromToday('2026-12-29', '2026-12-28'), '2026-12-29');
});

test('today follows Vietnam time, not the browser zone', () => {
  assert.equal(vietnamToday(new Date('2026-12-28T16:59:59Z')), '2026-12-28');
  assert.equal(vietnamToday(new Date('2026-12-28T17:00:00Z')), '2026-12-29');
});
