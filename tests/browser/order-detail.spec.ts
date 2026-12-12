import { test, expect, type Page, type Route } from '@playwright/test';

const userId = '00000000-0000-4000-8000-0000000000a1';
const T = '2027-01-01T00:00:00Z';
const cors = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization,Content-Type,Idempotency-Key',
  'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
};
const VIEWPORTS = [['mobile 390px', { width: 390, height: 844 }], ['desktop 1280px', { width: 1280, height: 900 }]] as const;

const hotelSelection = { hotelId: 'h1', roomTypeId: 'r1', checkInDate: '2027-01-10', checkOutDate: '2027-01-12', quantity: 1, adults: 2, children: 0 };
const hotelDisplay = { hotelName: 'Khách sạn Mây', roomTypeName: 'Deluxe', cityName: 'Sa Pa', imageUrl: null };
const tourSelection = { departureId: 'tour1', slots: 2 };
const tourDisplay = { tourTitle: 'Trekking Fansipan', operatorName: null, startDate: '2027-01-11', durationDays: 1, unitPrice: 500000, imageUrl: null };

function leg(id: string, type: 'HOTEL' | 'TOUR', overrides: Record<string, unknown> = {}) {
  const hotel = type === 'HOTEL';
  const price = hotel ? 2000000 : 1000000;
  return {
    id, type, state: 'CONFIRMED', required: hotel, tripItemId: null, replacesLegId: null, replacedByLegId: null,
    selection: hotel ? hotelSelection : tourSelection, display: hotel ? hotelDisplay : tourDisplay, unitPrice: price, totalPrice: price,
    holdExpiresAt: null, policyCode: 'FLEX', policyVersion: 1, failureCode: null, cancelInitiator: null, cancelReason: null,
    allocation: { grossAmount: price, discountAmount: 0, netAmount: price, refundedAmount: 0, pointsAllocated: 0 },
    pendingAction: null, serviceStartsAt: '2027-01-10T00:00:00Z', serviceEndsAt: null, completedAt: null, ...overrides,
  };
}

function order(state: string, legs: object[], extra: Record<string, unknown> = {}) {
  return {
    id: 'o1', tripId: 't1', title: 'Sa Pa cuối tuần', state, currency: 'VND', grossAmount: 3000000, discountAmount: 0, netAmount: 3000000,
    refundedAmount: 0, points: null, expiresAt: null, replacementsUsed: 0, replacementsRemaining: 2, needsReview: false,
    contact: { fullName: 'Khách Thử', email: 'guest@example.invalid', phone: '0900000000' }, paidAt: T, createdAt: T, updatedAt: T,
    legs, payments: [{ id: 'p1', state: 'SUCCEEDED', amount: 3000000, expiresAt: T, paidAt: T, late: false, createdAt: T }], refunds: [],
    transitions: [{ entity: 'ORDER', legId: null, fromState: 'CONFIRMING', toState: 'CONFIRMED', reason: 'ALL_CONFIRMED', occurredAt: T }], ...extra,
  };
}

const refund = (state: string, extra: Record<string, unknown> = {}) => ({
  id: 'rf1', legId: 'l2', amount: 1000000, pointsReturned: 0, reason: 'GUEST_CANCEL', state, externalRef: null, createdAt: T, completedAt: state === 'SUCCEEDED' ? T : null, ...extra,
});

const quote = (amount: number) => ({
  orderId: 'o1', currency: 'VND', quotedAt: T, totalRefundable: amount,
  legs: [{ legId: 'l2', type: 'TOUR', netAmount: 1000000, alreadyRefunded: 0, providerRefundable: amount, refundableAmount: amount, pointsToReturn: 40, policyCode: 'FLEX', policyVersion: 1, cancellable: true, reason: null }],
});

const adminRefund = (state: string, extra: Record<string, unknown> = {}) => ({
  requestId: 'q1', refundId: 'rf1', orderId: 'o1', legId: null, ownerUserId: userId, amount: 3000000, currency: 'VND', reason: 'COMPENSATION',
  state, refundState: 'REQUESTED', externalRef: null, failureReason: null,
  payment: { paymentId: 'p1', paidAt: T, amount: 3000000, providerTransactionNo: null }, createdAt: T, decidedAt: null, decidedBy: null, ...extra,
});

interface Fixture {
  requests: Array<{ method: string; path: string; headers: Record<string, string>; body: unknown }>;
  routes: (method: string, path: string, body: unknown, call: number) => { status: number; json: unknown } | null;
}

async function setup(page: Page, viewport: { width: number; height: number }, role: 'CUSTOMER' | 'ADMIN', routes: Fixture['routes']): Promise<Fixture> {
  await page.setViewportSize(viewport);
  const payload = Buffer.from(JSON.stringify({ sub: userId, role, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(({ userId, payload, role }) => {
    localStorage.setItem('token', 'fixture.' + payload + '.unsigned');
    localStorage.setItem('user', JSON.stringify({ userId, role, fullName: 'Khách Thử', email: 'guest@example.invalid', token: 'fixture.' + payload + '.unsigned' }));
  }, { userId, payload, role });
  const fixture: Fixture = { requests: [], routes };
  const counts: Record<string, number> = {};
  const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, headers: cors, json: body });
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.port === '8080') {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (url.pathname === '/api/auth/refresh') return route.fulfill({ status: 401, headers: { ...cors, 'access-control-allow-origin': request.headers()['origin'], 'access-control-allow-credentials': 'true' }, json: { status: 401, error: 'UNAUTHORIZED', message: 'no session' } });
      const body = request.postData() ? request.postDataJSON() : null;
      const method = request.method();
      fixture.requests.push({ method, path: url.pathname + url.search, headers: request.headers(), body });
      const key = `${method} ${url.pathname}`;
      counts[key] = (counts[key] ?? 0) + 1;
      const reply = routes(method, url.pathname + url.search, body, counts[key]);
      if (reply) return json(route, reply.status, reply.json);
      if (url.pathname === `/api/loyalty-points/${userId}`) return json(route, 200, { totalPoints: 0, usedPoints: 0, availablePoints: 0, reservedPoints: 0 });
      return json(route, 404, { status: 404, error: 'NOT_FOUND', message: 'fixture' });
    }
    if (url.origin !== 'http://127.0.0.1:3318') return route.abort();
    if (url.pathname === '/api/auth/session') return route.fulfill({ json: null });
    return route.continue();
  });
  return fixture;
}

for (const [label, viewport] of VIEWPORTS) {
  test.describe(label, () => {
    test('cancel one leg after a quote, and retry after a transient failure', async ({ page }) => {
      let cancelled = false;
      const fx = await setup(page, viewport, 'CUSTOMER', (method, path, _body, call) => {
        if (path === '/api/orders/o1' && method === 'GET') {
          return { status: 200, json: cancelled
            ? order('CONFIRMED', [leg('l1', 'HOTEL'), leg('l2', 'TOUR', { pendingAction: 'CANCEL' })])
            : order('CONFIRMED', [leg('l1', 'HOTEL'), leg('l2', 'TOUR')]) };
        }
        if (path === '/api/orders/o1/legs/l2/refund-quote') return { status: 200, json: quote(900000) };
        if (path === '/api/orders/o1/legs/l2/cancel' && method === 'POST') {
          if (call === 1) return { status: 503, json: { status: 503, error: 'DEPENDENCY_UNAVAILABLE', message: 'down' } };
          cancelled = true;
          return { status: 202, json: order('CONFIRMED', [leg('l1', 'HOTEL'), leg('l2', 'TOUR', { pendingAction: 'CANCEL' })]) };
        }
        return null;
      });
      await page.goto('/orders/o1');
      await expect(page.getByRole('heading', { name: 'Sa Pa cuối tuần' })).toBeVisible({ timeout: 90000 });
      await expect(page.getByTestId('order-state')).toHaveText('Đã xác nhận');
      await expect(page.getByTestId('order-leg-HOTEL')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Hủy dịch vụ này' })).toHaveCount(2);

      await page.getByTestId('order-leg-TOUR').getByRole('button', { name: 'Hủy dịch vụ này' }).click();
      await expect(page.getByTestId('quote-amount')).toContainText('900.000');
      await expect(page.getByTestId('quote-points')).toContainText('40');
      expect(fx.requests.some(r => r.method === 'POST' && r.path.endsWith('/cancel'))).toBe(false);

      await page.getByRole('button', { name: 'Xác nhận hủy dịch vụ' }).click();
      await expect(page.getByTestId('cancel-panel').getByRole('alert')).toBeVisible();
      await page.getByRole('button', { name: 'Xác nhận hủy dịch vụ' }).click();
      await expect(page.getByTestId('cancel-panel')).toHaveCount(0);
      await expect(page.getByTestId('order-leg-TOUR').getByText('Đang hủy và hoàn tiền…')).toBeVisible();

      const posts = fx.requests.filter(r => r.method === 'POST' && r.path === '/api/orders/o1/legs/l2/cancel');
      expect(posts).toHaveLength(2);
      expect(posts[0].body).toEqual({ expectedRefundAmount: 900000 });
      expect(posts[1].body).toEqual({ expectedRefundAmount: 900000 });
    });

    test('refund quote change asks for a fresh confirmation before cancelling', async ({ page }) => {
      let cancelTried = false;
      const fx = await setup(page, viewport, 'CUSTOMER', (method, path) => {
        if (path === '/api/orders/o1' && method === 'GET') return { status: 200, json: order('CONFIRMED', [leg('l1', 'HOTEL'), leg('l2', 'TOUR')]) };
        if (path === '/api/orders/o1/legs/l2/refund-quote') return { status: 200, json: quote(cancelTried ? 700000 : 900000) };
        if (path === '/api/orders/o1/legs/l2/cancel') { cancelTried = true; return { status: 409, json: { status: 409, error: 'REFUND_QUOTE_CHANGED', message: 'changed' } }; }
        return null;
      });
      await page.goto('/orders/o1');
      await page.getByTestId('order-leg-TOUR').getByRole('button', { name: 'Hủy dịch vụ này' }).click({ timeout: 90000 });
      await expect(page.getByTestId('quote-amount')).toContainText('900.000');
      await page.getByRole('button', { name: 'Xác nhận hủy dịch vụ' }).click();
      await expect(page.getByTestId('quote-amount')).toContainText('700.000');
      await expect(page.getByText('Số tiền hoàn đã thay đổi')).toBeVisible();
      expect(fx.requests.filter(r => r.path.endsWith('/cancel'))).toHaveLength(1);
    });

    test('cancel the whole order after confirming the total refund', async ({ page }) => {
      const fx = await setup(page, viewport, 'CUSTOMER', (method, path) => {
        if (path === '/api/orders/o1' && method === 'GET') return { status: 200, json: order('CONFIRMED', [leg('l1', 'HOTEL'), leg('l2', 'TOUR')]) };
        if (path === '/api/orders/o1/refund-quote') return { status: 200, json: { ...quote(2800000), legs: [{ ...quote(900000).legs[0] }, { ...quote(1900000).legs[0], legId: 'l1', type: 'HOTEL', netAmount: 2000000, pointsToReturn: 0 }] } };
        if (path === '/api/orders/o1/cancel' && method === 'POST') return { status: 202, json: order('CONFIRMED', [leg('l1', 'HOTEL', { pendingAction: 'CANCEL' }), leg('l2', 'TOUR', { pendingAction: 'CANCEL' })]) };
        return null;
      });
      await page.goto('/orders/o1');
      await page.getByRole('button', { name: 'Hủy toàn bộ đơn' }).click({ timeout: 90000 });
      await expect(page.getByTestId('quote-amount')).toContainText('2.800.000');
      await page.getByRole('button', { name: 'Xác nhận hủy đơn' }).click();
      await expect(page.getByTestId('cancel-panel')).toHaveCount(0);
      const post = fx.requests.find(r => r.method === 'POST' && r.path === '/api/orders/o1/cancel')!;
      expect(post.body).toEqual({ expectedRefundAmount: 2800000 });
    });

    test('refund tracking polls until the refund completes, then stops', async ({ page }) => {
      const fx = await setup(page, viewport, 'CUSTOMER', (method, path, _b, call) => {
        if (path !== '/api/orders/o1' || method !== 'GET') return null;
        const cancelledLeg = leg('l2', 'TOUR', { state: 'CANCELLED', cancelInitiator: 'GUEST' });
        if (call < 3) return { status: 200, json: order('CONFIRMED', [leg('l1', 'HOTEL'), cancelledLeg], { refunds: [refund('REQUESTED')] }) };
        return { status: 200, json: order('CONFIRMED', [leg('l1', 'HOTEL'), cancelledLeg], { refundedAmount: 1000000, refunds: [refund('SUCCEEDED')] }) };
      });
      await page.goto('/orders/o1');
      await expect(page.getByTestId('refund')).toHaveAttribute('data-state', 'REQUESTED', { timeout: 90000 });
      await expect(page.getByText('Đang xử lý')).toBeVisible();
      await expect(page.getByTestId('refund')).toHaveAttribute('data-state', 'SUCCEEDED', { timeout: 30000 });
      await expect(page.getByTestId('refunded-amount')).toContainText('1.000.000');
      const reads = () => fx.requests.filter(r => r.method === 'GET' && r.path === '/api/orders/o1').length;
      const settled = reads();
      await page.waitForTimeout(6500);
      expect(reads()).toBe(settled);
    });

    test('a 401 while polling asks the guest to sign in again', async ({ page }) => {
      await setup(page, viewport, 'CUSTOMER', (method, path, _b, call) => {
        if (path !== '/api/orders/o1' || method !== 'GET') return null;
        if (call === 1) return { status: 200, json: order('CANCELLED', [leg('l1', 'HOTEL', { state: 'CANCELLED' })], { refunds: [refund('REQUESTED', { legId: null })] }) };
        return { status: 401, json: { status: 401, error: 'UNAUTHORIZED', message: 'expired' } };
      });
      await page.goto('/orders/o1');
      // A refresh that is refused signs the session out, so the route gate may replace the in-page notice.
      await expect(page.getByRole('link', { name: 'Đăng nhập' }).or(page.getByRole('button', { name: 'Đăng nhập' }))).toBeVisible({ timeout: 30000 });
    });

    test('history merges bookings and orders without duplicating order-backed bookings', async ({ page }) => {
      const booking = (id: string, createdAt: string, extra: Record<string, unknown> = {}) => ({
        id, hotelId: 'h1', hotelName: `Khách sạn ${id}`, checkInDate: '2027-02-01', checkOutDate: '2027-02-02', adults: 1, children: 0, status: 'CONFIRMED',
        totalAmount: 500000, paidAmount: 500000, contactName: 'K', contactEmail: 'k@example.invalid', contactPhone: '0900000000', items: [], createdAt, updatedAt: createdAt, ...extra,
      });
      await setup(page, viewport, 'CUSTOMER', (method, path) => {
        if (path === `/api/bookings/user/${userId}`) return { status: 200, json: [booking('Standalone', '2027-01-05T10:00:00'), booking('Backed', '2027-01-07T10:00:00', { bookingMode: 'ORDER_BACKED', orderId: 'o1' })] };
        if (path.startsWith('/api/orders?') && method === 'GET') {
          const second = new URL(path, 'http://x').searchParams.get('page') === '1';
          const base = { id: 'o1', tripId: 't1', title: 'Sa Pa cuối tuần', state: 'CONFIRMED', currency: 'VND', netAmount: 3000000, refundedAmount: 0, legCount: 2, legTypes: ['HOTEL', 'TOUR'], firstServiceDate: '2027-01-10', expiresAt: null, createdAt: '2027-01-06T10:00:00Z', updatedAt: T };
          return { status: 200, json: { items: [second ? { ...base, id: 'o2', title: 'Đà Lạt', createdAt: '2027-01-02T10:00:00Z' } : base], page: second ? 1 : 0, size: 50, totalItems: 2 } };
        }
        return null;
      });
      await page.goto('/booking/history');
      await expect(page.getByTestId('history-order')).toHaveCount(2, { timeout: 90000 });
      await expect(page.getByTestId('history-booking')).toHaveCount(1);
      await expect(page.getByText('Khách sạn Backed')).toHaveCount(0);
      await expect(page.getByText('Gói chuyến đi')).toHaveCount(2);
      await expect(page.getByTestId('history-order').filter({ hasText: 'Đà Lạt' })).toBeVisible();
      const rows = page.locator('[data-testid="history-order"], [data-testid="history-booking"]');
      await expect(rows.first()).toHaveAttribute('data-testid', 'history-order');
      await page.getByTestId('history-order').first().getByRole('button', { name: 'Xem chi tiết' }).click();
      await page.waitForURL('**/orders/o1');
    });

    test('admin marks one manual refund succeeded and another failed', async ({ page }) => {
      const pending = [adminRefund('PENDING', { payment: { paymentId: 'p1', paidAt: T, amount: 3000000, providerTransactionNo: 'VNP-998877' } }), adminRefund('PENDING', { requestId: 'q2', refundId: 'rf2' })];
      const fx = await setup(page, viewport, 'ADMIN', (method, path, body) => {
        if (path.startsWith('/api/admin/orders/refunds?') && method === 'GET') return { status: 200, json: { items: pending, page: 0, size: 20, totalItems: pending.length } };
        const decide = path.match(/^\/api\/admin\/orders\/refunds\/(q\d)\/(succeed|fail)$/);
        if (decide && method === 'POST') {
          const [, id, verb] = decide;
          const index = pending.findIndex(p => p.requestId === id);
          const [item] = pending.splice(index, 1);
          return { status: 200, json: { ...item, state: verb === 'succeed' ? 'SUCCEEDED' : 'FAILED', ...(verb === 'succeed' ? { externalRef: (body as { externalRef: string }).externalRef } : { failureReason: (body as { reason: string }).reason }) } };
        }
        return null;
      });
      await page.goto('/admin/order-refunds');
      await expect(page.getByTestId('refund-request')).toHaveCount(2, { timeout: 90000 });
      await expect(page.getByText('VNP-998877')).toBeVisible();

      const first = page.getByTestId('refund-request').first();
      await first.getByRole('button', { name: 'Đã hoàn tiền' }).click();
      await first.getByRole('button', { name: 'Xác nhận đã hoàn' }).click();
      await expect(first.getByRole('alert')).toContainText('mã tham chiếu');
      await first.getByLabel('Mã tham chiếu hoàn tiền').fill('  VCB-123 ');
      await first.getByRole('button', { name: 'Xác nhận đã hoàn' }).click();
      await expect(page.getByTestId('refund-request')).toHaveCount(1);

      const second = page.getByTestId('refund-request').first();
      await second.getByRole('button', { name: 'Không hoàn được' }).click();
      await second.getByLabel('Lý do thất bại').fill('Tài khoản nhận không hợp lệ');
      await second.getByRole('button', { name: 'Xác nhận thất bại' }).click();
      await expect(page.getByTestId('refund-request')).toHaveCount(0);

      expect(fx.requests.find(r => r.path.endsWith('/q1/succeed'))!.body).toEqual({ externalRef: 'VCB-123' });
      expect(fx.requests.find(r => r.path.endsWith('/q2/fail'))!.body).toEqual({ reason: 'Tài khoản nhận không hợp lệ' });
      
    });

    test('admin refund list pages with Xem thêm and reports a request someone else already decided', async ({ page }) => {
      let decided = false;
      const fx = await setup(page, viewport, 'ADMIN', (method, path) => {
        if (path.startsWith('/api/admin/orders/refunds?') && method === 'GET') {
          const second = new URL(path, 'http://x').searchParams.get('page') === '1';
          const items = decided ? [] : [second ? adminRefund('PENDING', { requestId: 'q2', refundId: 'rf2' }) : adminRefund('PENDING')];
          return { status: 200, json: { items, page: second ? 1 : 0, size: 20, totalItems: decided ? 0 : 2 } };
        }
        if (path === '/api/admin/orders/refunds/q1/succeed') { decided = true; return { status: 409, json: { status: 409, error: 'REFUND_ALREADY_DECIDED', message: 'decided' } }; }
        return null;
      });
      await page.goto('/admin/order-refunds');
      await expect(page.getByTestId('refund-request')).toHaveCount(1, { timeout: 90000 });
      await page.getByRole('button', { name: 'Xem thêm' }).click();
      await expect(page.getByTestId('refund-request')).toHaveCount(2);
      await expect(page.getByRole('button', { name: 'Xem thêm' })).toHaveCount(0);
      const first = page.getByTestId('refund-request').first();
      await first.getByRole('button', { name: 'Đã hoàn tiền' }).click();
      await first.getByLabel('Mã tham chiếu hoàn tiền').fill('REF-9');
      await first.getByRole('button', { name: 'Xác nhận đã hoàn' }).click();
      await expect(page.getByText('Yêu cầu đã được xử lý bởi người khác.')).toBeVisible();
      await expect(page.getByTestId('refund-request')).toHaveCount(0);
      expect(fx.requests.filter(r => r.path.startsWith('/api/admin/orders/refunds?')).length).toBeGreaterThanOrEqual(3);
    });

    test('an admin opening a guest order link sees no guest cancel actions', async ({ page }) => {
      await setup(page, viewport, 'ADMIN', (method, path) => {
        if (path === '/api/orders/o1' && method === 'GET') return { status: 200, json: order('CONFIRMED', [leg('l1', 'HOTEL'), leg('l2', 'TOUR')]) };
        return null;
      });
      await page.goto('/orders/o1');
      await expect(page.getByRole('link', { name: 'Mở trang quản trị' })).toHaveAttribute('href', '/admin/orders/o1', { timeout: 90000 });
      await expect(page.getByRole('button', { name: /Hủy/ })).toHaveCount(0);
    });

    test('admin attention list links to the read-only order view', async ({ page }) => {
      await setup(page, viewport, 'ADMIN', (method, path) => {
        if (path.startsWith('/api/admin/orders/attention')) {
          return { status: 200, json: { items: [{ orderId: 'o1', ownerUserId: userId, title: 'Sa Pa cuối tuần', state: 'COMPENSATING', reasons: ['COMPENSATION_STUCK', 'REFUND_FAILED'], reviewReason: null, netAmount: 3000000, refundedAmount: 0, openRefundAmount: 3000000, updatedAt: T }], page: 0, size: 20, totalItems: 1 } };
        }
        if (path === '/api/orders/o1' && method === 'GET') return { status: 200, json: order('COMPENSATING', [leg('l1', 'HOTEL', { state: 'CANCELLED' })], { needsReview: true, refunds: [refund('FAILED', { legId: null })] }) };
        return null;
      });
      await page.goto('/admin/order-attention');
      const row = page.getByTestId('attention-order');
      await expect(row).toBeVisible({ timeout: 90000 });
      await expect(row.getByText('Hủy đơn và hoàn tiền bị kẹt')).toBeVisible();
      await expect(row.getByText('Hoàn tiền thất bại')).toBeVisible();
      await row.getByRole('link', { name: 'Xem đơn' }).click();
      await page.waitForURL('**/admin/orders/o1');
      await expect(page.getByTestId('refund')).toHaveAttribute('data-state', 'FAILED');
      await expect(page.getByText('Đơn này đang được đánh dấu cần kiểm tra.')).toBeVisible();
    });
  });
}
