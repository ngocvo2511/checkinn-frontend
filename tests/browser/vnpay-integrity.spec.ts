import { test, expect, type Page } from '@playwright/test';

const userId = '00000000-0000-4000-8000-0000000000f1';
const bookingId = '00000000-0000-4000-8000-0000000000f4';

async function signIn(page: Page) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, role: 'CUSTOMER', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(({ userId, payload }) => {
    localStorage.setItem('token', 'fixture.' + payload + '.unsigned');
    localStorage.setItem('user', JSON.stringify({ userId, role: 'CUSTOMER', fullName: 'Synthetic Guest' }));
  }, { userId, payload });
}

function booking(extra: Record<string, unknown> = {}) {
  return {
    id: bookingId, userId, hotelId: 'h1', hotelName: 'Synthetic Hotel', status: 'PENDING_PAYMENT', totalAmount: 1000000, paidAmount: 0,
    checkInDate: '2027-01-01', checkOutDate: '2027-01-02', adults: 2, children: 0, createdAt: new Date().toISOString(), items: [], ...extra,
  };
}

async function mockApi(page: Page, opts: { booking: () => Record<string, unknown>; init?: () => { status: number; json: unknown } }) {
  const calls = { init: 0 };
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.port === '8080') {
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization,Content-Type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
      const method = route.request().method();
      if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (url.pathname === `/api/bookings/${bookingId}`) return route.fulfill({ headers, json: opts.booking() });
      if (url.pathname.startsWith('/api/bookings/user/')) return route.fulfill({ headers, json: [opts.booking()] });
      if (url.pathname === '/api/payments/vnpay/create' && method === 'POST') {
        calls.init++;
        const res = opts.init?.() ?? { status: 503, json: {} };
        return route.fulfill({ headers, status: res.status, json: res.json });
      }
      return route.fulfill({ status: 503, headers, json: {} });
    }
    if (url.pathname.startsWith('/api/auth')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return calls;
}

const inMinutes = (m: number) => new Date(Date.now() + m * 60000).toISOString();

test('a pending VNPay attempt does not block a retry', async ({ page }) => {
  await signIn(page);
  let attempt = 0;
  const calls = await mockApi(page, {
    booking: () => booking({ holdExpiresAt: inMinutes(10) }),
    init: () => ++attempt === 1 ? { status: 503, json: {} } : { status: 200, json: { redirectUrl: 'http://127.0.0.1:3300/vnpay-sandbox' } },
  });
  await page.route('**/vnpay-sandbox', route => route.fulfill({ contentType: 'text/html', body: 'sandbox' }));
  await page.goto(`/booking/payment?bookingId=${bookingId}`);
  await page.getByText('Thanh toán qua VNPay').click();
  const pay = page.getByRole('button', { name: 'Xác nhận' });
  await pay.click();
  await expect(page.getByText(/Không thể xử lý yêu cầu/).first()).toBeVisible();
  await expect(pay).toBeEnabled();
  await pay.click();
  await expect(page).toHaveURL(/vnpay-sandbox/);
  expect(calls.init).toBe(2);
});

test('the pay button stays disabled after a redirect URL is returned', async ({ page }) => {
  await signIn(page);
  await mockApi(page, {
    booking: () => booking({ holdExpiresAt: inMinutes(10) }),
    init: () => ({ status: 200, json: { redirectUrl: `http://127.0.0.1:3300/booking/payment?bookingId=${bookingId}#vnpay` } }),
  });
  await page.goto(`/booking/payment?bookingId=${bookingId}`);
  await page.getByText('Thanh toán qua VNPay').click();
  const pay = page.getByRole('button', { name: /Xác nhận|Đang xử lý/ });
  await pay.click();
  // The button is already disabled while the request runs; pageshow only resets it once the redirect has started.
  await expect(page).toHaveURL(/#vnpay$/);
  await expect(pay).toBeDisabled();
  await expect(pay).toHaveText('Đang xử lý...');
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })));
  await expect(pay).toBeEnabled();
  await expect(pay).toHaveText('Xác nhận thanh toán');
});

test('VNPay is disabled below three minutes of hold and HOLD_TOO_SHORT shows the guest message', async ({ page }) => {
  await signIn(page);
  const short = { holdExpiresAt: inMinutes(2) };
  const calls = await mockApi(page, { booking: () => booking(short) });
  await page.goto(`/booking/payment?bookingId=${bookingId}`);
  await page.getByText('Thanh toán qua VNPay').click();
  await expect(page.getByText('Không đủ thời gian thanh toán, vui lòng đặt lại')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
  expect(calls.init).toBe(0);
});

test('a backend HOLD_TOO_SHORT response maps to the guest message', async ({ page }) => {
  await signIn(page);
  await mockApi(page, {
    booking: () => booking({ holdExpiresAt: inMinutes(4) }),
    init: () => ({ status: 409, json: { code: 'HOLD_TOO_SHORT', message: 'raw backend text' } }),
  });
  await page.goto(`/booking/payment?bookingId=${bookingId}`);
  await page.getByText('Thanh toán qua VNPay').click();
  await page.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(page.getByText('Không đủ thời gian thanh toán, vui lòng đặt lại')).toBeVisible();
  await expect(page.getByText('raw backend text')).toHaveCount(0);
});

const refundMessage = 'Thanh toán đã được ghi nhận nhưng đơn không thể xác nhận. Yêu cầu hoàn tiền đã được tạo.';

test('refund pending shows its message on the payment page', async ({ page }) => {
  await signIn(page);
  await mockApi(page, { booking: () => booking({ status: 'CANCELLED', paidAmount: 1000000, paidReservationStatus: 'V1_REFUND_PENDING' }) });
  await page.goto(`/booking/payment?bookingId=${bookingId}`);
  await expect(page.getByText(refundMessage)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
});

test('refund pending shows its message on the history page', async ({ page }) => {
  await signIn(page);
  await mockApi(page, { booking: () => booking({ status: 'CANCELLED', paidAmount: 1000000, paidReservationStatus: 'V1_REFUND_PENDING' }) });
  await page.goto('/booking/history');
  await expect(page.getByText(refundMessage)).toBeVisible();
});
