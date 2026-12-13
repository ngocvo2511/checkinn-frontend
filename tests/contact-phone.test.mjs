import test from 'node:test';
import assert from 'node:assert/strict';
import { toE164Phone, sanitizePhoneInput } from '../lib/booking/contact-phone.ts';
import { formatStayDate, parseStayDate } from '../lib/search/stay-dates.ts';
import { bookableNights } from '../lib/booking/stay-validation.ts';

test('national, international and pasted forms normalize to +84', () => {
  for (const input of ['912345678', '0912345678', '+84912345678', '84912345678', '+84 912 345 678', '091-234-5678', '+84 (0) 912345678']) {
    assert.equal(toE164Phone(input), '+84912345678', input);
  }
});

test('invalid numbers are rejected', () => {
  for (const input of ['', 'abc', '12345', '09123456789', '+84 91234', '0912345678x', '9+12345678']) assert.equal(toE164Phone(input), null, input);
});

test('other country codes pass when within the backend pattern', () => {
  assert.equal(toE164Phone('+1 415 555 0100'), '+14155550100');
  assert.equal(toE164Phone('+123456'), null);
});

test('input sanitizing keeps a leading plus and digits only', () => {
  assert.equal(sanitizePhoneInput(' +84 912-345'), '+84912345');
  assert.equal(sanitizePhoneInput('09a12'), '0912');
});

test('date-only values never shift with the process timezone', () => {
  assert.equal(formatStayDate('2027-01-01'), '01/01/2027');
  assert.equal(formatStayDate('2027-02-30'), '--');
  assert.equal(formatStayDate(null), '--');
  assert.equal(formatStayDate('2027-01-01T20:00:00Z'), '02/01/2027');
  assert.equal(parseStayDate('2027-01-01')?.getDate(), 1);
  assert.equal(bookableNights('2027-03-13', '2027-03-15', '2027-03-01'), 2);
});
