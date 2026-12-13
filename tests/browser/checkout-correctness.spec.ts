import { test, expect, type Page } from '@playwright/test';

const userId = '00000000-0000-4000-8000-0000000000e1';
const bookingId = '00000000-0000-4000-8000-0000000000e4';
const cors = { 'access-control-allow-origin': 'http://127.0.0.1:3300', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'Authorization,Content-Type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const pointsBooking = {
  id: bookingId, userId, hotelName: 'Synthetic Hotel', status: 'PENDING', totalAmount: 5700000, paidAmount: 0, usedPoints: 300, pointsDiscountAmount: 300000,
  checkInDate: '2027-01-01', checkOutDate: '2027-01-04', adults: 2, children: 0, holdExpiresAt: new Date(Date.now() + 600000).toISOString(), createdAt: new Date().toISOString(),
  contactName: 'Synthetic Guest', contactEmail: 'fixture@example.invalid', contactPhone: '0000000000',
  items: [{ id: 'i1', roomTypeId: 'r1', roomTypeName: 'Synthetic Room', quantity: 2, unitPrice: 1000000 }],
};

async function signIn(page: Page, handler: (path: string, method: string) => { status?: number; json?: unknown; body?: string } | undefined) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, role: 'CUSTOMER', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(({ userId, payload }) => {
    localStorage.setItem('token', 'fixture.' + payload + '.unsigned');
    localStorage.setItem('user', JSON.stringify({ userId, role: 'CUSTOMER', fullName: 'Synthetic Guest', email: 'fixture@example.invalid' }));
  }, { userId, payload });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.port === '8080') {
      const method = route.request().method();
      if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const result = handler(url.pathname, method);
      if (result) return route.fulfill({ status: result.status ?? 200, headers: cors, ...(result.body !== undefined ? { body: result.body } : { json: result.json }) });
      return route.fulfill({ status: 404, headers: cors, json: {} });
    }
    if (url.origin !== 'http://127.0.0.1:3300') return route.abort();
    if (url.pathname === '/api/auth/session') return route.fulfill({ json: null });
    return route.continue();
  });
}

test('payment page price lines sum to the server total when points were used', async ({ page }) => {
  await signIn(page, path => path === `/api/bookings/${bookingId}` ? { json: pointsBooking }
    : path === '/api/bookings/cancellation-policy' ? { json: { version: 'V', checkInTime: '14:00', timeZone: 'Asia/Ho_Chi_Minh', freeCancellationHours: 24 } } : undefined);
  await page.goto(`/booking/payment?bookingId=${bookingId}`);
  await expect(page.getByLabel('Chi tiết giá')).toContainText('Giảm bằng điểm (−300 điểm)');
  const values = (await page.getByLabel('Chi tiết giá').locator('dd').allInnerTexts()).map(t => Number(t.replace(/[^\d−-]/g, '').replace('−', '-')));
  expect(values).toEqual([6000000, -300000, 5700000]);
  expect(values[0] + values[1]).toBe(values[2]);
});

test('booking detail shows the same breakdown', async ({ page }) => {
  await signIn(page, path => path === `/api/bookings/${bookingId}` ? { json: { ...pointsBooking, status: 'CONFIRMED', paidAmount: 5700000 } } : undefined);
  await page.goto(`/booking/${bookingId}`);
  await expect(page.getByLabel('Chi tiết giá')).toContainText('Giảm bằng điểm (−300 điểm)');
});

test('re-announcing the same signed-in user neither refetches nor resets the points input', async ({ page }) => {
  let loyalty = 0;
  await signIn(page, path => {
    if (path === '/api/bookings/cancellation-policy') return { json: { version: 'V', checkInTime: '14:00', timeZone: 'Asia/Ho_Chi_Minh', freeCancellationHours: 24 } };
    if (path === `/api/loyalty-points/${userId}`) { loyalty++; return { json: { totalPoints: 1000, usedPoints: 0, availablePoints: 1000, reservedPoints: 0 } }; }
    return undefined;
  });
  const checkIn = new Date(); checkIn.setUTCDate(checkIn.getUTCDate() + 10);
  const checkOut = new Date(checkIn); checkOut.setUTCDate(checkOut.getUTCDate() + 1);
  await page.goto('/booking?' + new URLSearchParams({ hotelId: 'h', hotelName: 'H', roomId: 'r', roomName: 'R', roomPrice: '1000000', quantity: '1', checkIn: checkIn.toISOString().slice(0, 10), checkOut: checkOut.toISOString().slice(0, 10) }));
  const input = page.getByRole('spinbutton');
  await expect(input).toBeVisible();
  await input.fill('120');
  const before = loyalty;
  await page.evaluate(() => { window.dispatchEvent(new Event('checkinn:auth-changed')); window.dispatchEvent(new Event('storage')); });
  await page.waitForTimeout(500);
  expect(loyalty).toBe(before);
  await expect(input).toHaveValue('120');
});

test('a 401 on the payment page lands on the login entry with a return path', async ({ page }) => {
  await signIn(page, path => path === `/api/bookings/${bookingId}` ? { status: 401, json: { message: 'expired' } }
    : path === '/api/auth/refresh' ? { status: 401, json: {} } : undefined);
  await page.goto(`/booking/payment?bookingId=${bookingId}`);
  await expect(page).toHaveURL(new RegExp('/\\?login=1&next=' + encodeURIComponent(`/booking/payment?bookingId=${bookingId}`).replace(/[?.]/g, '\\$&')));
  await expect(page.getByPlaceholder('Enter your email address')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
});

test('a 401 on the review page clears the session before the login redirect', async ({ page }) => {
  await signIn(page, path => path === `/api/bookings/${bookingId}` ? { status: 401, json: { message: 'expired' } }
    : path === '/api/auth/refresh' ? { status: 401, json: {} } : undefined);
  await page.goto(`/reviews/new?bookingId=${bookingId}&hotelId=h1`);
  await expect(page).toHaveURL(/\?login=1&next=/);
  await expect(page.getByPlaceholder('Enter your email address')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
});

test('my bookings lists CHECKED_OUT stays from the user endpoint with date-only days intact', async ({ page }) => {
  const row = (id: string, status: string) => ({ ...pointsBooking, id, status, hotelId: 'h1', hotelName: 'Khách sạn ' + id, checkInDate: '2027-01-01', checkOutDate: '2027-01-04', totalAmount: 1234000 });
  await signIn(page, path => path === `/api/bookings/user/${userId}` ? { json: [row('done', 'CHECKED_OUT'), row('open', 'CONFIRMED')] } : undefined);
  await page.goto('/personal-data/my-bookings');
  await expect(page.getByText('Khách sạn done')).toBeVisible();
  await expect(page.getByText('Khách sạn open')).toHaveCount(0);
  await expect(page.getByText('01/01/2027')).toBeVisible();
  await expect(page.getByText('04/01/2027')).toBeVisible();
  await expect(page.getByText('1.234.000')).toBeVisible();
});

test.describe('booking detail dates in a western timezone', () => {
test.use({ timezoneId: 'America/New_York' });
test('booking detail shows date-only stay days unshifted', async ({ page }) => {
  await signIn(page, path => path === `/api/bookings/${bookingId}` ? { json: { ...pointsBooking, status: 'CONFIRMED' } }
    : path === '/api/bookings/cancellation-policy' ? { json: { version: 'V', checkInTime: '14:00', timeZone: 'Asia/Ho_Chi_Minh', freeCancellationHours: 24 } } : undefined);
  await page.goto(`/booking/${bookingId}`);
  await expect(page.getByText('Nhận phòng: 01/01/2027')).toBeVisible();
  await expect(page.getByText('Trả phòng: 04/01/2027')).toBeVisible();
});
});

test('my bookings sends a signed-out user to the login entry with a return path', async ({ page }) => {
  await page.route('**/api/auth/session', route => route.fulfill({ json: null }));
  await page.goto('/personal-data/my-bookings');
  await expect(page).toHaveURL(/\?login=1&next=%2Fpersonal-data%2Fmy-bookings/);
});

test('my bookings shows an error state instead of an empty list when loading fails', async ({ page }) => {
  await signIn(page, path => path === `/api/bookings/user/${userId}` ? { status: 500, json: { message: 'boom' } } : undefined);
  await page.goto('/personal-data/my-bookings');
  await expect(page.locator('div[role=alert]').filter({ hasText: 'Thử lại' })).toBeVisible();
  await expect(page.getByText('Bạn chưa có đơn đặt phòng nào')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();
});

test('a 403 on the payment page stays put and shows the message', async ({ page }) => {
  await signIn(page, path => path === `/api/bookings/${bookingId}` ? { status: 403, json: { message: 'Bạn không có quyền xem đơn này' } } : undefined);
  await page.goto(`/booking/payment?bookingId=${bookingId}`);
  await expect(page.getByText('Bạn không có quyền xem đơn này').first()).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/booking/payment\\?bookingId=${bookingId}`));
});

test('a 403 on the review page shows an error with a link back to history', async ({ page }) => {
  await signIn(page, path => path === `/api/bookings/${bookingId}` ? { status: 403, json: { message: 'Bạn không có quyền đánh giá đơn này' } } : undefined);
  await page.goto(`/reviews/new?bookingId=${bookingId}&hotelId=h1`);
  await expect(page.locator('p[role=alert]')).toContainText('Bạn không có quyền đánh giá đơn này');
  await expect(page).toHaveURL(/\/reviews\/new/);
  await expect(page.getByRole('button', { name: 'Quay lại lịch sử đặt phòng' })).toBeVisible();
});

test('a plain-text 429 on login is shown as a readable message', async ({ page }) => {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.port === '8080') {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      return route.fulfill({ status: 429, headers: { ...cors, 'content-type': 'text/plain' }, body: 'Too many login attempts, try again later' });
    }
    if (url.origin !== 'http://127.0.0.1:3300') return route.abort();
    if (url.pathname === '/api/auth/session') return route.fulfill({ json: null });
    return route.continue();
  });
  await page.goto('/?login=1');
  await page.getByPlaceholder('Enter your email address').fill('guest@example.invalid');
  await page.getByPlaceholder('Nhập mật khẩu').fill('whatever');
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await expect(page.getByText('Too many login attempts, try again later')).toBeVisible();
});
