import test from 'node:test';
import assert from 'node:assert/strict';
import { isEmail } from '../lib/auth/email.ts';

test('ordinary addresses are accepted', () => {
  for (const input of ['guest@example.invalid', 'a.b+c@mail.example.vn']) assert.equal(isEmail(input), true, input);
});

test('incomplete addresses are refused', () => {
  for (const input of ['', 'khongphaiemail', '@example.invalid', 'guest@', 'guest@example', 'guest @example.invalid', 'a@b@example.invalid']) {
    assert.equal(isEmail(input), false, input);
  }
});
