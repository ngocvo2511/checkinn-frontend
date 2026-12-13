import { test, expect, type Page, type Route } from '@playwright/test';

const userId = '00000000-0000-4000-8000-0000000000a1';
const T = '2027-01-01T00:00:00Z';
const cors = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization,Content-Type',
  'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
};
const VIEWPORTS = [['mobile 390px', { width: 390, height: 844 }], ['desktop 1280px', { width: 1280, height: 900 }]] as const;

const busLeg = (id: string) => ({
  id, type: 'BUS', state: 'CONFIRMED', required: false, tripItemId: null, replacesLegId: null, replacedByLegId: null,
  selection: { departureId: 'd1', seatCodes: ['A1'] },
  display: { operatorName: 'Nhà xe A', originCityName: 'Hà Nội', destinationCityName: 'Sa Pa', departureAt: '2026-12-01T01:00:00Z', arrivalAt: '2026-12-01T07:00:00Z', seatPrice: 300000 },
  unitPrice: 300000, totalPrice: 300000, holdExpiresAt: null, policyCode: 'BUS_STANDARD', policyVersion: 1, failureCode: null,
  cancelInitiator: null, cancelReason: null,
  allocation: { grossAmount: 300000, discountAmount: 0, netAmount: 300000, refundedAmount: 0, pointsAllocated: 0 },
  pendingAction: null, serviceStartsAt: '2026-12-01T01:00:00Z', serviceEndsAt: '2026-12-01T07:00:00Z', completedAt: null,
});
const tourLeg = (id: string) => ({
  ...busLeg(id), type: 'TOUR', selection: { departureId: 'td1', slots: 2 }, policyCode: 'TOUR_FLEX',
  display: { tourTitle: 'Trekking Fansipan', operatorName: null, startDate: '2027-02-01', durationDays: 1, unitPrice: 500000, imageUrl: null },
  serviceStartsAt: '2027-02-01T00:00:00Z', serviceEndsAt: null,
});
const order = (legs: object[]) => ({
  id: 'o1', tripId: 't1', title: 'Sa Pa cuối tuần', state: 'CONFIRMED', currency: 'VND', grossAmount: 1100000, discountAmount: 0, netAmount: 1100000,
  refundedAmount: 0, points: null, expiresAt: null, replacementsUsed: 0, replacementsRemaining: 2, needsReview: false,
  contact: { fullName: 'Khách Thử', email: 'guest@example.invalid', phone: '0900000000' }, paidAt: T, createdAt: T, updatedAt: T,
  legs, payments: [], refunds: [], transitions: [],
});
const author = (legId: string, extra: Record<string, unknown> = {}) => ({
  id: 'rv1', orderLegId: legId, routeId: 'r1', rating: 9, title: 'Rất tốt', content: 'Xe sạch và đúng giờ', createdAt: T, updatedAt: T, ...extra,
});
const publicReview = (id: string, rating: number, content: string) => ({ id, rating, title: null, content, createdAt: T, label: 'VERIFIED_TRAVELLER' });
const reviewPage = (items: object[], extra: Record<string, unknown> = {}) => ({
  items, count: items.length, averageRating: items.length ? 8.5 : null, page: 0, size: 10, totalPages: 1, ...extra,
});

type Reply = { status: number; json?: unknown } | null;
async function setup(page: Page, viewport: { width: number; height: number }, role: string, handler: (method: string, path: string, body: unknown) => Reply) {
  await page.setViewportSize(viewport);
  const payload = Buffer.from(JSON.stringify({ sub: userId, role, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(({ userId, payload, role }) => {
    localStorage.setItem('token', 'fixture.' + payload + '.unsigned');
    localStorage.setItem('user', JSON.stringify({ userId, role, fullName: 'Khách Thử', email: 'guest@example.invalid', token: 'fixture.' + payload + '.unsigned' }));
  }, { userId, payload, role });
  const requests: Array<{ method: string; path: string; auth: string | undefined; body: unknown }> = [];
  const json = (route: Route, status: number, body?: unknown) => route.fulfill({ status, headers: cors, json: body });
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.port === '8080') {
      const method = request.method();
      if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const body = request.postData() ? request.postDataJSON() : null;
      requests.push({ method, path: url.pathname + url.search, auth: request.headers().authorization, body });
      if (url.pathname === '/api/regulations/typed/review-reward') return json(route, 200, { points: 20 });
      if (url.pathname === `/api/loyalty-points/${userId}`) return json(route, 200, { totalPoints: 0, usedPoints: 0, availablePoints: 0, reservedPoints: 0 });
      const reply = handler(method, url.pathname, body);
      if (reply) return reply.status === 204 ? route.fulfill({ status: 204, headers: cors }) : json(route, reply.status, reply.json);
      return json(route, 404, { status: 404, error: 'NOT_FOUND', message: 'fixture' });
    }
    if (url.origin !== 'http://127.0.0.1:3319') return route.abort();
    if (url.pathname === '/api/auth/session') return route.fulfill({ json: null });
    return route.continue();
  });
  return requests;
}

for (const [label, viewport] of VIEWPORTS) {
  test.describe(label, () => {
    test('order page offers a review only on eligible legs and shows an existing one', async ({ page }) => {
      let created: unknown = null;
      const requests = await setup(page, viewport, 'CUSTOMER', (method, path, body) => {
        if (path === '/api/orders/o1') return { status: 200, json: order([busLeg('l1'), tourLeg('l2'), busLeg('l3')]) };
        if (path === '/api/transport/legs/l1/review' && method === 'GET') return { status: 200, json: { eligible: true, review: null } };
        if (path === '/api/transport/legs/l1/review' && method === 'POST') { created = body; return { status: 201, json: author('l1', { rating: 7, title: null, content: 'Chuyến đi ổn áp' }) }; }
        if (path === '/api/tours/legs/l2/review') return { status: 200, json: { eligible: false, review: null } };
        if (path === '/api/transport/legs/l3/review') return { status: 200, json: { eligible: false, review: author('l3') } };
        return null;
      });
      await page.goto('/orders/o1');
      const legs = page.locator('[data-testid^="order-leg-"]');
      await expect(legs).toHaveCount(3, { timeout: 90000 });
      await expect(legs.nth(0).getByRole('button', { name: 'Viết đánh giá' })).toBeVisible();
      await expect(legs.nth(1).getByTestId('leg-review')).toHaveCount(0);
      await expect(legs.nth(2).getByTestId('leg-review-existing')).toContainText('9/10');
      await expect(legs.nth(2).getByTestId('leg-review-existing')).toContainText('Xe sạch và đúng giờ');
      await expect(legs.nth(2).getByRole('button', { name: 'Viết đánh giá' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Viết đánh giá' })).toHaveCount(1);

      await legs.nth(0).getByRole('button', { name: 'Viết đánh giá' }).click();
      await expect(page.getByTestId('review-reward-hint')).toHaveText('Đánh giá này nhận được 20 điểm');
      await page.getByLabel('Nội dung').fill('ngắn');
      await page.getByRole('button', { name: 'Gửi đánh giá' }).click();
      await expect(page.getByTestId('leg-review-form').getByRole('alert')).toContainText('ít nhất 10');
      await page.getByLabel('Nội dung').fill('Chuyến đi ổn áp');
      await page.getByRole('button', { name: 'Gửi đánh giá' }).click();
      await expect(legs.nth(0).getByTestId('leg-review-existing')).toContainText('Chuyến đi ổn áp');
      expect(created).toEqual({ rating: 8, title: null, content: 'Chuyến đi ổn áp' });
      expect(requests.find(r => r.path === '/api/tours/legs/l2/review')?.auth).toMatch(/^Bearer /);
    });

    test('after deleting a review the rewrite form shows no reward hint', async ({ page }) => {
      await setup(page, viewport, 'CUSTOMER', (method, path) => {
        if (path === '/api/orders/o1') return { status: 200, json: order([busLeg('l3')]) };
        if (path === '/api/transport/legs/l3/review') return { status: 200, json: { eligible: false, review: author('l3') } };
        if (path === '/api/transport/reviews/rv1' && method === 'DELETE') return { status: 204 };
        return null;
      });
      await page.goto('/orders/o1');
      await page.getByRole('button', { name: 'Xóa đánh giá' }).click({ timeout: 90000 });
      await page.getByRole('button', { name: 'Viết đánh giá' }).click();
      await expect(page.getByTestId('leg-review-form')).toBeVisible();
      await expect(page.getByTestId('review-reward-hint')).toHaveCount(0);
    });

    test('a duplicate answer is explained by status whatever the server code', async ({ page }) => {
      await setup(page, viewport, 'CUSTOMER', (method, path) => {
        if (path === '/api/orders/o1') return { status: 200, json: order([tourLeg('l2')]) };
        if (path === '/api/tours/legs/l2/review' && method === 'GET') return { status: 200, json: { eligible: true, review: null } };
        if (path === '/api/tours/legs/l2/review' && method === 'POST') return { status: 409, json: { status: 409, error: 'REVIEW_EXISTS', message: 'x' } };
        return null;
      });
      await page.goto('/orders/o1');
      await page.getByRole('button', { name: 'Viết đánh giá' }).click({ timeout: 90000 });
      await page.getByLabel('Nội dung').fill('Tour rất tuyệt vời');
      await page.getByRole('button', { name: 'Gửi đánh giá' }).click();
      await expect(page.getByTestId('leg-review-form').getByRole('alert')).toContainText('đã đánh giá');
    });

    test('route and tour pages list reviews with count and average', async ({ page }) => {
      const requests = await setup(page, viewport, 'CUSTOMER', (_m, path) => {
        if (path === '/api/transport/departures/d1') return { status: 200, json: {
          id: 'd1', routeId: 'r1', operatorName: 'Nhà xe A', originCityId: 'c1', originCityName: 'Hà Nội', destinationCityId: 'c2', destinationCityName: 'Sa Pa',
          departureAt: '2027-12-10T22:00:00Z', arrivalAt: '2027-12-11T04:00:00Z', seatPrice: 300000, currency: 'VND', layoutCode: 'L', layoutName: 'Giường nằm',
          seatCapacity: 2, availableSeats: 2, policyCode: 'BUS_STANDARD' } };
        if (path === '/api/transport/departures/d1/seats') return { status: 200, json: { layoutCode: 'L', decks: 1, rows: 1, columns: 2, seats: [
          { code: 'A1', deck: 0, row: 0, column: 0, status: 'AVAILABLE' }, { code: 'A2', deck: 0, row: 0, column: 1, status: 'AVAILABLE' }] } };
        if (path === '/api/transport/routes/r1/reviews') return { status: 200, json: reviewPage([publicReview('a', 9, 'Xe sạch'), publicReview('b', 8, 'Đúng giờ')]) };
        if (path === '/api/tours/t1') return { status: 200, json: { id: 't1', title: 'Trekking', destinationCityName: 'Sa Pa', durationDays: 1, includedItems: [], excludedItems: [], imageUrls: [], departures: [] } };
        if (path === '/api/tours/t1/reviews') return { status: 200, json: reviewPage([]) };
        return null;
      });
      await page.goto('/transport/departures/d1');
      await expect(page.getByTestId('review-count')).toHaveText('2', { timeout: 90000 });
      await expect(page.getByTestId('review-average')).toHaveText('8.5');
      await expect(page.getByTestId('review-item')).toHaveCount(2);
      await expect(page.getByTestId('review-item').first()).toContainText('Khách đã đi');
      await page.goto('/tours/t1');
      await expect(page.getByTestId('review-count')).toHaveText('0');
      await expect(page.getByText('Chưa có đánh giá.')).toBeVisible();
      expect(requests.some(r => r.path.includes('/reviews') && r.auth)).toBe(false);
    });

    test('operator previews reviews of their route and tour', async ({ page }) => {
      const route = { id: 'r1', operatorId: 'op', originCityId: 'c1', originCityName: 'Hà Nội', destinationCityId: 'c2', destinationCityName: 'Sa Pa', description: null, status: 'DRAFT', rejectionReason: null, active: true, createdAt: T, updatedAt: T };
      const tour = { id: 't1', operatorId: 'op', title: 'Trekking', description: null, destinationCityId: 'c2', destinationCityName: 'Sa Pa', durationDays: 1, includedItems: [], excludedItems: [], placeIds: [], imageUrls: [], policyCode: 'TOUR_FLEX', status: 'DRAFT', rejectionReason: null, active: true, createdAt: T, updatedAt: T };
      const requests = await setup(page, viewport, 'ADMIN', (_m, path) => {
        if (path === '/api/transport/operator/profile' || path === '/api/tours/operator/profile') return { status: 200, json: { operatorId: 'op', displayName: 'Đơn vị', hotline: null } };
        if (path === '/api/transport/operator/routes') return { status: 200, json: [route] };
        if (path === '/api/transport/operator/vehicles') return { status: 200, json: [] };
        if (path === '/api/transport/layouts') return { status: 200, json: [] };
        if (path === '/api/transport/operator/routes/r1/departures') return { status: 200, json: [] };
        if (path === '/api/transport/operator/routes/r1/reviews') return { status: 200, json: reviewPage([publicReview('a', 9, 'Xe sạch')]) };
        if (path === '/api/tours/operator/tours') return { status: 200, json: [tour] };
        if (path === '/api/tours/operator/tours/t1/departures') return { status: 200, json: [] };
        if (path === '/api/tours/operator/tours/t1/reviews') return { status: 200, json: reviewPage([publicReview('b', 7, 'Tour ổn')]) };
        return null;
      });
      await page.goto('/operator/transport');
      await page.getByRole('button', { name: 'Chuyến' }).click({ timeout: 90000 });
      await expect(page.getByTestId('review-item')).toContainText('Xe sạch');
      await page.goto('/operator/tours');
      await page.getByRole('button', { name: 'Lịch khởi hành' }).click({ timeout: 90000 });
      await expect(page.getByTestId('review-item')).toContainText('Tour ổn');
      expect(requests.filter(r => r.path.endsWith('/reviews')).every(r => r.auth?.startsWith('Bearer '))).toBe(true);
    });
  });
}
