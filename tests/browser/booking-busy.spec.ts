import { test, expect, type Page } from '@playwright/test';

const userId = '00000000-0000-4000-8000-0000000000f1';
const checkIn = new Date();
checkIn.setUTCDate(checkIn.getUTCDate() + 10);
const checkOut = new Date(checkIn);
checkOut.setUTCDate(checkOut.getUTCDate() + 1);
const bookingUrl = '/booking?' + new URLSearchParams({
  hotelId: '00000000-0000-4000-8000-0000000000f2', hotelName: 'Synthetic Hotel',
  roomId: '00000000-0000-4000-8000-0000000000f3', roomName: 'Synthetic Room',
  roomPrice: '1000000', quantity: '1', checkIn: checkIn.toISOString().slice(0, 10), checkOut: checkOut.toISOString().slice(0, 10),
});
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization,Content-Type',
  'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-expose-headers': 'Retry-After' };
const busy = { status: 429, headers: { ...cors, 'retry-after': '1' }, json: { status: 429, code: 'INVENTORY_BUSY', message: 'This room type is busy; retry shortly' } };
const outage = { status: 503, headers: { ...cors, 'retry-after': '15' }, json: { status: 503, code: 'DEPENDENCY_UNAVAILABLE', message: 'Service temporarily unavailable' } };

type Answer = typeof busy | { status: number; headers: Record<string, string>; json: object };

async function setup(page: Page, answers: Answer[], keys: string[]) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, role: 'CUSTOMER', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(({ userId, payload }) => {
    localStorage.setItem('token', 'fixture.' + payload + '.unsigned');
    localStorage.setItem('user', JSON.stringify({ userId, role: 'CUSTOMER', fullName: 'Synthetic Guest', email: 'busy@example.invalid' }));
  }, { userId, payload });
  // Synthetic fixtures only: nothing here may reach a real backend.
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.port === '8080') {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (url.pathname === '/api/bookings/cancellation-policy') return route.fulfill({ headers: cors, json: {
        version: 'STANDARD_24H_V1', checkInTime: '14:00', timeZone: 'Asia/Ho_Chi_Minh', freeCancellationHours: 24 } });
      if (url.pathname === `/api/loyalty-points/${userId}`) return route.fulfill({ headers: cors,
        json: { totalPoints: 0, usedPoints: 0, availablePoints: 0, reservedPoints: 0 } });
      if (url.pathname === '/api/bookings' && route.request().method() === 'POST') {
        keys.push(route.request().postDataJSON().idempotencyKey);
        return route.fulfill(answers.shift() ?? outage);
      }
      return route.fulfill({ status: 404, json: {}, headers: cors });
    }
    if (url.origin !== 'http://127.0.0.1:3300') return route.abort();
    if (url.pathname === '/api/auth/session') return route.fulfill({ json: null });
    return route.continue();
  });
  await page.goto(bookingUrl);
  await page.getByRole('checkbox', { name: /Tôi đã đọc/ }).check();
  await page.locator('form input[type="text"]').first().fill('Synthetic Guest');
  await page.locator('input[type="email"]').fill('busy@example.invalid');
  await page.locator('input[type="tel"]').fill('912345678');
}

const submit = (page: Page) => page.getByRole('button', { name: 'Tiếp tục', exact: true });

test('busy room type is retried once with the same key and then proceeds to payment', async ({ page }) => {
  const keys: string[] = [];
  await setup(page, [busy, { status: 201, headers: cors, json: { id: 'booking-after-busy' } }], keys);
  await submit(page).click();
  await expect(page).toHaveURL(/\/booking\/payment\?bookingId=booking-after-busy/);
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
});

test('second busy answer shows a Vietnamese message and keeps the form and key for a manual retry', async ({ page }) => {
  const keys: string[] = [];
  await setup(page, [busy, busy, busy], keys);
  await submit(page).click();
  await expect(page.getByText('Loại phòng này đang có nhiều khách đặt cùng lúc', { exact: false })).toBeVisible();
  expect(keys).toHaveLength(2);
  await expect(page.locator('input[type="email"]')).toHaveValue('busy@example.invalid');
  await expect(submit(page)).toBeEnabled();
  await submit(page).click();
  await expect.poll(() => keys.length).toBeGreaterThanOrEqual(3);
  expect(new Set(keys).size).toBe(1);
});

test('dependency outage is not retried automatically and explains the pause', async ({ page }) => {
  const keys: string[] = [];
  await setup(page, [outage], keys);
  await submit(page).click();
  await expect(page.getByText('Hệ thống đặt phòng đang tạm thời gián đoạn', { exact: false })).toBeVisible();
  expect(keys).toHaveLength(1);
  await expect(page.locator('form input[type="text"]').first()).toHaveValue('Synthetic Guest');
  await expect(submit(page)).toBeEnabled();
});
