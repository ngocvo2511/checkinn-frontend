import { test, expect, type Page } from '@playwright/test';

const userId = '00000000-0000-4000-8000-0000000000f1';
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization,Content-Type', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };

function dateOffset(days: number) {
  const d = new Date(Date.now() + 7 * 3600_000);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function booking(id: string, status: string, extra: Record<string, unknown> = {}) {
  return {
    id, userId, hotelId: 'h1', hotelName: 'Synthetic Hotel', status, totalAmount: 1000000, paidAmount: 0,
    checkInDate: dateOffset(10), checkOutDate: dateOffset(12), adults: 2, children: 0,
    contactName: 'Synthetic Guest', contactEmail: 'guest@example.invalid', contactPhone: '0000000000',
    createdAt: new Date().toISOString(), items: [], ...extra,
  };
}

async function guestSession(page: Page) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, role: 'CUSTOMER', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(({ userId, payload }) => {
    localStorage.setItem('token', 'fixture.' + payload + '.unsigned');
    localStorage.setItem('user', JSON.stringify({ userId, role: 'CUSTOMER', fullName: 'Synthetic Guest', token: 'fixture.' + payload + '.unsigned' }));
  }, { userId, payload });
}

test('guest cancels, hits the free-cancellation deadline, and sees no button after check-in', async ({ page }) => {
  await guestSession(page);
  const bookings = [booking('b-ok', 'CONFIRMED', { freeCancellationUntil: new Date(Date.now() + 86400000).toISOString() }),
    booking('b-late', 'CONFIRMED', { freeCancellationUntil: new Date(Date.now() + 86400000).toISOString() }),
    booking('b-in', 'CHECKED_IN'),
    booking('b-unpaid', 'PENDING_PAYMENT', { freeCancellationUntil: new Date(Date.now() + 86400000).toISOString() })];
  const deletes: string[] = [];
  let dialogs = 0;
  page.on('dialog', d => { dialogs++; void d.dismiss(); });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.port === '8080') {
      if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (method === 'DELETE') {
        const id = url.pathname.split('/').pop()!;
        deletes.push(id);
        if (id === 'b-late') return route.fulfill({ status: 409, headers, json: { message: 'requires review' } });
        const target = bookings.find(b => b.id === id)!;
        target.status = 'CANCELLED';
        return route.fulfill({ status: 204, headers });
      }
      if (url.pathname === `/api/bookings/user/${userId}`) return route.fulfill({ headers, json: bookings });
      return route.fulfill({ headers, json: [] });
    }
    if (url.origin !== 'http://127.0.0.1:3300') return route.abort();
    if (url.pathname.startsWith('/api/auth')) return route.fulfill({ json: null });
    return route.continue();
  });
  await page.goto('/booking/history');
  const cards = page.getByTestId('history-booking');
  await expect(cards).toHaveCount(4);
  await expect(cards.filter({ hasText: 'b-unpaid' }).getByTestId('free-cancellation')).toHaveCount(0);
  const inHouse = cards.filter({ hasText: 'b-in' });
  await expect(inHouse.getByRole('button', { name: 'Hủy đặt phòng' })).toHaveCount(0);
  await expect(cards.filter({ hasText: 'b-ok' }).getByTestId('free-cancellation')).toContainText('Hủy miễn phí trước');

  await cards.filter({ hasText: 'b-late' }).getByRole('button', { name: 'Hủy đặt phòng' }).click();
  await page.getByRole('button', { name: 'Xác nhận hủy' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Đã quá hạn hủy miễn phí — vui lòng liên hệ hỗ trợ' })).toBeVisible();
  await page.getByRole('button', { name: 'Giữ đặt phòng' }).click();

  await cards.filter({ hasText: 'b-ok' }).getByRole('button', { name: 'Hủy đặt phòng' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(deletes).toEqual(['b-late']);
  await page.getByRole('button', { name: 'Xác nhận hủy' }).click();
  await expect(cards.filter({ hasText: 'b-ok' }).getByRole('button', { name: 'Hủy đặt phòng' })).toHaveCount(0);
  expect(deletes).toEqual(['b-late', 'b-ok']);
  expect(dialogs).toBe(0);
});

test('host sees the latest hotel only and no check-in for a future arrival', async ({ page }) => {
  const owner = '00000000-0000-4000-8000-0000000000f2';
  await page.addInitScript(({ owner }) => {
    localStorage.setItem('token', 'synthetic-owner-token');
    localStorage.setItem('user', JSON.stringify({ userId: owner, role: 'OWNER', fullName: 'Synthetic Owner' }));
  }, { owner });
  const hotelA = booking('booking-for-A', 'CONFIRMED', { hotelId: 'hotel-a', contactName: 'Guest A', checkInDate: dateOffset(5), checkOutDate: dateOffset(6) });
  const hotelB = booking('booking-for-B', 'CONFIRMED', { hotelId: 'hotel-b', contactName: 'Guest B', checkInDate: dateOffset(5), checkOutDate: dateOffset(6) });
  const today = booking('booking-today', 'CONFIRMED', { hotelId: 'hotel-b', contactName: 'Guest Today', checkInDate: dateOffset(0), checkOutDate: dateOffset(1) });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.port === '8080') {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (url.pathname === '/api/hotel/hotels/owner') return route.fulfill({ headers, json: [{ id: 'hotel-a', name: 'Hotel A', roomTypes: [] }, { id: 'hotel-b', name: 'Hotel B', roomTypes: [] }] });
      if (url.pathname === '/api/bookings/hotel/hotel-a') { await new Promise(r => setTimeout(r, 1500)); return route.fulfill({ headers, json: [hotelA] }); }
      if (url.pathname === '/api/bookings/hotel/hotel-b') return route.fulfill({ headers, json: [hotelB, today] });
      return route.fulfill({ headers, json: [] });
    }
    if (url.origin !== 'http://127.0.0.1:3300') return route.abort();
    if (url.pathname === '/api/auth/session') return route.fulfill({ json: null });
    return route.continue();
  });
  await page.goto('/host/bookings');
  await page.locator('select').first().selectOption('hotel-b');
  await expect(page.getByText('Guest B', { exact: true })).toBeVisible();
  await page.waitForTimeout(2000);
  await expect(page.getByText('Guest A', { exact: true })).toHaveCount(0);

  await page.getByText('Guest B', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Chi tiết đơn đặt phòng' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nhận phòng' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Đóng', exact: true }).last().click();

  await page.getByText('Guest Today', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Nhận phòng' })).toBeVisible();
});

test('a pending no-show confirmation does not carry over to the next booking', async ({ page }) => {
  const owner = '00000000-0000-4000-8000-0000000000f3';
  await page.addInitScript(({ owner }) => {
    localStorage.setItem('token', 'synthetic-owner-token');
    localStorage.setItem('user', JSON.stringify({ userId: owner, role: 'OWNER', fullName: 'Synthetic Owner' }));
  }, { owner });
  const list = [
    booking('first-booking', 'CONFIRMED', { hotelId: 'hotel-a', contactName: 'Guest One', checkInDate: dateOffset(0), checkOutDate: dateOffset(2) }),
    booking('second-booking', 'CONFIRMED', { hotelId: 'hotel-a', contactName: 'Guest Two', checkInDate: dateOffset(0), checkOutDate: dateOffset(2) }),
  ];
  let statusWrites = 0;
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.port === '8080') {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (url.pathname === '/api/hotel/hotels/owner') return route.fulfill({ headers, json: [{ id: 'hotel-a', name: 'Hotel A', roomTypes: [] }] });
      if (url.pathname === '/api/bookings/hotel/hotel-a') return route.fulfill({ headers, json: list });
      if (url.pathname.endsWith('/status')) { statusWrites++; return route.fulfill({ headers, json: list[0] }); }
      return route.fulfill({ headers, json: [] });
    }
    if (url.origin !== 'http://127.0.0.1:3300') return route.abort();
    if (url.pathname === '/api/auth/session') return route.fulfill({ json: null });
    return route.continue();
  });
  await page.goto('/host/bookings');
  await page.getByText('Guest One', { exact: true }).click();
  await page.getByRole('button', { name: 'Khách không đến', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Xác nhận không đến', exact: true })).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(page.getByRole('heading', { name: 'Chi tiết đơn đặt phòng' })).toHaveCount(0);
  await page.getByText('Guest Two', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Chi tiết đơn đặt phòng' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xác nhận không đến', exact: true })).toHaveCount(0);
  expect(statusWrites).toBe(0);
});

test('phase 8: cancel dialog shows the booking-service preview; preview failure still allows cancelling with a note', async ({ page }) => {
  await guestSession(page);
  const until = new Date(Date.now() + 86400000).toISOString();
  const bookings = [booking('b-paid', 'CONFIRMED', { paidAmount: 1600000, freeCancellationUntil: until }),
    booking('b-review', 'CONFIRMED', { paidAmount: 900000, freeCancellationUntil: until }),
    booking('b-down', 'PENDING', { freeCancellationUntil: until })];
  const preview = (id: string, outcome: string, refundAmount: number | null) => ({ bookingId: id, outcome, reasonCode: null, refundAmount,
    currency: refundAmount == null ? null : 'VND', freeCancellationUntil: until, checkInAt: until, policyVersion: 'STANDARD_24H_V1',
    pointsReversal: false, evaluatedAt: new Date().toISOString() });
  const deletes: string[] = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.port === '8080') {
      if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (url.pathname.endsWith('/cancellation-preview')) {
        const id = url.pathname.split('/')[3];
        if (id === 'b-paid') return route.fulfill({ headers, json: preview(id, 'CANCELLABLE_FULL_REFUND_REQUEST', 1600000) });
        if (id === 'b-review') return route.fulfill({ headers, json: preview(id, 'REVIEW_REQUIRED', null) });
        return route.fulfill({ status: 503, headers, json: { code: 'DEPENDENCY_UNAVAILABLE' } });
      }
      if (method === 'DELETE') {
        const id = url.pathname.split('/').pop()!;
        deletes.push(id);
        bookings.find(b => b.id === id)!.status = 'CANCELLED';
        return route.fulfill({ status: 204, headers });
      }
      if (url.pathname === `/api/bookings/user/${userId}`) return route.fulfill({ headers, json: bookings });
      return route.fulfill({ headers, json: [] });
    }
    if (url.origin !== 'http://127.0.0.1:3300') return route.abort();
    if (url.pathname.startsWith('/api/auth')) return route.fulfill({ json: null });
    return route.continue();
  });
  await page.goto('/booking/history');
  const cards = page.getByTestId('history-booking');
  await expect(cards).toHaveCount(3);

  await cards.filter({ hasText: 'b-review' }).getByRole('button', { name: 'Hủy đặt phòng' }).click();
  await expect(page.getByTestId('cancellation-preview')).toContainText('Đã quá hạn hủy miễn phí');
  await expect(page.getByRole('button', { name: 'Xác nhận hủy' })).toBeDisabled();
  await page.getByRole('button', { name: 'Giữ đặt phòng' }).click();

  await cards.filter({ hasText: 'b-paid' }).getByRole('button', { name: 'Hủy đặt phòng' }).click();
  await expect(page.getByTestId('cancellation-preview')).toContainText('1.600.000');
  await expect(page.getByTestId('cancellation-preview')).toContainText('Hoàn tiền do quản trị viên xử lý sau khi hủy.');
  await page.getByRole('button', { name: 'Xác nhận hủy' }).click();
  await expect(cards.filter({ hasText: 'b-paid' }).getByRole('button', { name: 'Hủy đặt phòng' })).toHaveCount(0);

  await cards.filter({ hasText: 'b-down' }).getByRole('button', { name: 'Hủy đặt phòng' }).click();
  await expect(page.getByTestId('cancellation-preview')).toContainText('Chưa xem trước được số tiền hoàn');
  await expect(page.getByTestId('cancellation-preview')).not.toContainText('0 ₫');
  await page.getByRole('button', { name: 'Xác nhận hủy' }).click();
  await expect(cards.filter({ hasText: 'b-down' }).getByRole('button', { name: 'Hủy đặt phòng' })).toHaveCount(0);
  expect(deletes).toEqual(['b-paid', 'b-down']);
});
