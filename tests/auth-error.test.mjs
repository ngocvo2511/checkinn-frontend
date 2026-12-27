import test from 'node:test';
import assert from 'node:assert/strict';
import { authApi, authError } from '../lib/api/auth.ts';

const res = (status, body, type = 'application/json') => new Response(body, { status, headers: { 'content-type': type } });

test('5xx JSON ignores the body and uses the fallback', async () => {
  const e = await authError(res(500, JSON.stringify({ message: 'java.lang.NullPointerException at ...' })), 'Đăng nhập thất bại');
  assert.equal(e.status, 500);
  assert.equal(e.message, 'Đăng nhập thất bại');
});

test('5xx plain text from a gateway is not shown', async () => {
  const e = await authError(res(502, 'upstream connect error', 'text/plain'), 'Đăng nhập thất bại');
  assert.equal(e.message, 'Đăng nhập thất bại');
  assert.equal(e.status, 502);
});

test('a null body falls back instead of printing "null"', async () => {
  const e = await authError(res(400, 'null'), 'Đăng ký thất bại');
  assert.equal(e.message, 'Đăng ký thất bại');
});

test('a plain-text 429 keeps its readable text and status', async () => {
  const e = await authError(res(429, 'Too many login attempts', 'text/plain'), 'Đăng nhập thất bại');
  assert.equal(e.message, 'Too many login attempts');
  assert.equal(e.status, 429);
  assert.equal(e.code, 'RATE_LIMITED');
});

test('4xx JSON prefers message, then error', async () => {
  assert.equal((await authError(res(401, JSON.stringify({ message: 'Sai mật khẩu' })), 'x')).message, 'Sai mật khẩu');
  assert.equal((await authError(res(400, JSON.stringify({ error: 'Bad otp' })), 'x')).message, 'Bad otp');
});

test('OTP verification counts a login session as verified and keeps an explicit result', async (t) => {
  const reply = (body) => t.mock.method(globalThis, 'fetch', async () => res(200, JSON.stringify(body)));
  reply({ token: 'synthetic', userId: 'synthetic-user', email: 'guest@example.invalid', role: 'CUSTOMER', emailVerified: true, expiresIn: 900 });
  const session = await authApi.verifyOtp('guest@example.invalid', '123456', 'REGISTER');
  assert.equal(session.verified, true);
  assert.equal(session.token, 'synthetic');
  reply({ verified: false, message: 'Mã OTP không đúng', email: 'guest@example.invalid' });
  assert.equal((await authApi.verifyOtp('guest@example.invalid', '000000', 'REGISTER')).verified, false);
  reply({ verified: true, message: 'ok', email: 'guest@example.invalid' });
  assert.equal((await authApi.verifyOtp('guest@example.invalid', '123456')).verified, true);
});
