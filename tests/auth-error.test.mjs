import test from 'node:test';
import assert from 'node:assert/strict';
import { authError } from '../lib/api/auth.ts';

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
