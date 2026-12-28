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
const busSelection = { departureId: 'bus1', seatCodes: ['A01', 'A02'] };
const busDisplay = { operatorName: 'Nhà xe Sao', originCityName: 'Hà Nội', destinationCityName: 'Sa Pa', departureAt: '2027-01-10T01:00:00Z', arrivalAt: '2027-01-10T07:00:00Z', seatPrice: 300000 };
const tourSelection = { departureId: 'tour1', slots: 2 };
const tourDisplay = { tourTitle: 'Trekking Fansipan', operatorName: null, startDate: '2027-01-11', durationDays: 1, unitPrice: 500000, imageUrl: null };

function tripItem(id: string, type: string, extra: Record<string, unknown> = {}) {
  const shapes: Record<string, object> = {
    HOTEL_STAY: { required: true, selection: hotelSelection, display: hotelDisplay },
    BUS_DEPARTURE: { required: true, selection: busSelection, display: busDisplay },
    TOUR_DEPARTURE: { required: false, selection: tourSelection, display: tourDisplay },
  };
  return { id, dayId: 'd1', type, sortOrder: 0, title: null, note: null, activeOrderId: null, version: 0, createdAt: T, updatedAt: T, ...shapes[type], ...extra };
}

function tripOf(items: object[], extra: Record<string, unknown> = {}) {
  return {
    id: 't1', title: 'Sa Pa cuối tuần', destination: 'Lào Cai', startDate: '2027-01-10', endDate: '2027-01-11', dayCount: 2,
    itemCount: items.length, sellableItemCount: items.length, createdAt: T, updatedAt: T, version: 1,
    days: [{ id: 'd1', dayIndex: 0, date: '2027-01-10', items }, { id: 'd2', dayIndex: 1, date: '2027-01-11', items: [] }], ...extra,
  };
}

function leg(id: string, type: 'HOTEL' | 'BUS' | 'TOUR', overrides: Record<string, unknown> = {}) {
  const shapes = {
    HOTEL: { selection: hotelSelection, display: hotelDisplay, required: true, price: 2000000 },
    BUS: { selection: busSelection, display: busDisplay, required: true, price: 600000 },
    TOUR: { selection: tourSelection, display: tourDisplay, required: false, price: 1000000 },
  }[type];
  return {
    id, type, state: 'HELD', required: shapes.required, tripItemId: null, replacesLegId: null, replacedByLegId: null,
    selection: shapes.selection, display: shapes.display, unitPrice: shapes.price, totalPrice: shapes.price,
    holdExpiresAt: null, policyCode: null, policyVersion: 1, failureCode: null, cancelInitiator: null, cancelReason: null,
    allocation: { grossAmount: shapes.price, discountAmount: 0, netAmount: shapes.price, refundedAmount: 0, pointsAllocated: 0 },
    pendingAction: null, serviceStartsAt: null, serviceEndsAt: null, completedAt: null, ...overrides,
  };
}

function order(state: string, legs: object[], extra: Record<string, unknown> = {}) {
  const gross = (legs as Array<{ allocation: { grossAmount: number } | null; state: string }>)
    .filter(l => l.allocation && l.state !== 'DROPPED').reduce((sum, l) => sum + l.allocation!.grossAmount, 0);
  const discount = (extra.discountAmount as number | undefined) ?? 0;
  return {
    id: 'o1', tripId: 't1', title: 'Sa Pa cuối tuần', state, currency: 'VND', grossAmount: gross, discountAmount: discount,
    netAmount: gross - discount, refundedAmount: 0, points: null, expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    replacementsUsed: 0, replacementsRemaining: 2, needsReview: false,
    contact: { fullName: 'Khách Thử', email: 'guest@example.invalid', phone: '0900000000' },
    paidAt: null, createdAt: T, updatedAt: T, legs, payments: [], refunds: [], transitions: [], ...extra,
  };
}

interface Backend {
  requests: Array<{ method: string; path: string; headers: Record<string, string>; body: unknown }>;
  orderGet: (call: number) => object | Response | { status: number; json: object };
  orderPost: Record<string, (body: unknown, call: number) => { status: number; json: object }>;
  trip: object;
  tripState: { current: ReturnType<typeof tripOf> };
}

async function setup(page: Page, viewport: { width: number; height: number }, init: Partial<Backend> & { items?: object[] } = {}) {
  await page.setViewportSize(viewport);
  const payload = Buffer.from(JSON.stringify({ sub: userId, role: 'CUSTOMER', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(({ userId, payload }) => {
    localStorage.setItem('token', 'fixture.' + payload + '.unsigned');
    localStorage.setItem('user', JSON.stringify({ userId, role: 'CUSTOMER', fullName: 'Khách Thử', email: 'guest@example.invalid' }));
  }, { userId, payload });

  const state: Backend = {
    requests: [], orderGet: () => order('HOLDING', []), orderPost: {}, trip: {},
    tripState: { current: tripOf(init.items ?? []) }, ...init,
  };
  const counts: Record<string, number> = {};
  const nth = (key: string) => (counts[key] = (counts[key] ?? 0) + 1);
  const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, headers: cors, json: body });

  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === 'pay.invalid') return route.fulfill({ contentType: 'text/html', body: '<h1>Cổng thanh toán giả lập</h1>' });
    if (url.port === '8080') {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const path = url.pathname;
      if (path === '/api/auth/refresh') return route.fulfill({ status: 401, headers: { ...cors, 'access-control-allow-origin': request.headers()['origin'], 'access-control-allow-credentials': 'true' }, json: { status: 401, error: 'UNAUTHORIZED', message: 'no session' } });
      const body = request.postData() ? request.postDataJSON() : null;
      state.requests.push({ method: request.method(), path: path + url.search, headers: request.headers(), body });
      const trip = state.tripState.current;
      const method = request.method();

      if (path === '/api/user/profile') return json(route, 200, { fullName: 'Khách Thử', email: 'guest@example.invalid', phone: '0900000000' });
      if (path === `/api/loyalty-points/${userId}`) return json(route, 200, { totalPoints: 500, usedPoints: 0, availablePoints: 500, reservedPoints: 0 });
      if (path === '/api/places/search') return json(route, 200, { items: [{ id: 'p1', name: 'Cầu Kính Rồng Mây', category: 'ATTRACTION', latitude: 22.3, longitude: 103.8, address: 'Lai Châu', provinceName: 'Lai Châu' }], nextCursor: null });
      if (path === '/api/hotel/hotels/search') return json(route, 200, [hotelRecord()]);
      if (path === '/api/hotel/hotels/h1') return json(route, 200, hotelRecord());
      if (path === '/cities/all-locations') return json(route, 200, [{ id: 'c1', name: 'Hà Nội', type: 'CITY' }, { id: 'c2', name: 'Sa Pa', parentName: 'Lào Cai', type: 'CITY' }]);
      if (path === '/api/transport/departures/search') return json(route, 200, { items: [{ id: 'bus1', routeId: 'r', operatorName: 'Nhà xe Sao', originCityId: 'c1', originCityName: 'Hà Nội', destinationCityId: 'c2', destinationCityName: 'Sa Pa', departureAt: '2027-01-10T01:00:00Z', arrivalAt: '2027-01-10T07:00:00Z', seatPrice: 300000, currency: 'VND', layoutCode: 'L', layoutName: 'Giường nằm', seatCapacity: 4, availableSeats: 4, policyCode: 'BUS_STANDARD' }], page: 0, size: 20, totalItems: 1 });
      if (path === '/api/transport/departures/bus1/seats') return json(route, 200, { departureId: 'bus1', layoutCode: 'L', layoutName: 'Giường nằm', decks: 1, rows: 2, columns: 2, seats: ['A01', 'A02', 'B01', 'B02'].map((code, i) => ({ code, deck: 1, row: Math.floor(i / 2) + 1, column: (i % 2) + 1, status: 'AVAILABLE' })) });

      if (path === '/api/trips' && method === 'GET') return json(route, 200, { items: [], page: 0, size: 20, totalItems: 0 });
      if (path === '/api/trips' && method === 'POST') {
        const input = body as { title: string; destination: string; startDate: string; endDate: string };
        state.tripState.current = tripOf([], { ...input });
        return json(route, 201, state.tripState.current);
      }
      if (path === '/api/trips/t1' && method === 'GET') return json(route, 200, trip);
      const addMatch = path.match(/^\/api\/trips\/t1\/days\/(d\d)\/items$/);
      if (addMatch && method === 'POST') {
        const input = body as { type: string; selection: Record<string, unknown>; required?: boolean; note?: string };
        const id = `i${trip.days.flatMap(d => d.items).length + 1}`;
        const item = input.type === 'PLACE' ? { ...tripItem(id, 'NOTE'), type: 'PLACE', required: null, selection: input.selection, display: { name: 'Cầu Kính Rồng Mây', address: 'Lai Châu', imageUrl: null } }
          : input.type === 'NOTE' ? { ...tripItem(id, 'NOTE'), required: null, note: input.note, selection: {}, display: {} }
          : { ...tripItem(id, input.type), required: input.required, dayId: addMatch[1] };
        trip.days.find(d => d.id === addMatch[1])!.items.push(item as never);
        trip.itemCount += 1;
        return json(route, 201, item);
      }
      if (path === '/api/orders' && method === 'POST') {
        const handler = state.orderPost.checkout;
        const reply = handler ? handler(body, nth('checkout')) : { status: 201, json: order('HOLDING', []) };
        return json(route, reply.status, reply.json);
      }
      const orderPath = path.match(/^\/api\/orders\/o1(.*)$/);
      if (orderPath) {
        const suffix = orderPath[1];
        if (suffix === '' && method === 'GET') {
          const reply = state.orderGet(nth('orderGet'));
          return json(route, 'status' in (reply as object) ? (reply as { status: number }).status : 200, 'json' in (reply as object) ? (reply as { json: object }).json : reply);
        }
        const key = `${method} ${suffix.replace(/legs\/[^/]+/, 'legs/:leg')}`;
        const handler = state.orderPost[key];
        if (handler) { const reply = handler(body, nth(key)); return json(route, reply.status, reply.json); }
      }
      if (path === '/api/orders/payments/vnpay/return') return json(route, 200, { orderId: 'o1', paymentId: 'pay1', outcome: url.searchParams.get('vnp_ResponseCode') === '00' ? 'SUCCEEDED' : 'FAILED', orderState: 'PAID' });
      return json(route, 404, { status: 404, error: 'NOT_FOUND', message: 'fixture' });
    }
    if (url.origin !== new URL(page.url() === 'about:blank' ? 'http://127.0.0.1:3317' : page.url()).origin && url.origin !== 'http://127.0.0.1:3317') return route.abort();
    if (url.pathname === '/api/auth/session') return route.fulfill({ json: null });
    if (url.pathname === `/api/loyalty-points/${userId}/quote`) return route.fulfill({ json: { pointsToUse: 100, discountAmount: 70000, redemptionRate: 700 } });
    return route.continue();
  });
  return state;
}

function hotelRecord() {
  return {
    id: 'h1', cityId: 'c2', name: 'Khách sạn Mây', address: { street: '1 Cầu Mây', city: 'Sa Pa', country: 'VN' }, isActive: true, approvedStatus: 'APPROVED',
    city: { id: 'c2', name: 'Sa Pa' }, createdAt: T, updatedAt: T, textEncoding: 'PLAIN_V1',
    roomTypes: [{ id: 'r1', name: 'Deluxe', pricePerNight: 1000000, isActive: true, textEncoding: 'PLAIN_V1' }],
  };
}

for (const [label, viewport] of VIEWPORTS) {
  test.describe(label, () => {
    test('create a trip, add items, check out, hold, pay with points and redirect to VNPay', async ({ page }) => {
      const state = await setup(page, viewport, {
        orderPost: {
          'PUT /points': body => ({ status: 200, json: order('AWAITING_PAYMENT', [leg('l1', 'HOTEL'), leg('l2', 'BUS')], { discountAmount: 70000, points: { points: (body as { points: number }).points, discountAmount: 70000, state: 'HELD' } }) }),
          'POST /payments/vnpay': () => ({ status: 201, json: { paymentId: 'pay1', paymentUrl: 'https://pay.invalid/vnpay?vnp_TxnRef=1', amount: 2530000, expiresAt: T } }),
        },
      });
      state.orderPost.checkout = () => ({ status: 201, json: order('HOLDING', [leg('l1', 'HOTEL', { state: 'PENDING', pendingAction: 'HOLD', allocation: null, totalPrice: null }), leg('l2', 'BUS', { state: 'PENDING', pendingAction: 'HOLD', allocation: null, totalPrice: null })]) });
      let held = false;
      state.orderGet = () => (held
        ? order('AWAITING_PAYMENT', [leg('l1', 'HOTEL'), leg('l2', 'BUS')])
        : order('HOLDING', [leg('l1', 'HOTEL', { state: 'HELD' }), leg('l2', 'BUS', { state: 'PENDING', pendingAction: 'HOLD' })]));

      await page.goto('/trips/new');
      await page.getByLabel('Tên chuyến đi').fill('Sa Pa cuối tuần');
      await page.getByLabel('Điểm đến').fill('Lào Cai');
      await page.getByLabel('Ngày đi').fill('2027-01-10');
      await page.getByLabel('Ngày về').fill('2027-01-11');
      await page.getByRole('button', { name: 'Tạo chuyến đi' }).click();
      await expect(page.getByRole('heading', { name: 'Sa Pa cuối tuần' })).toBeVisible({ timeout: 90000 });
      await expect(page.getByLabel('Ngày 1')).toBeVisible();

      const day1 = page.getByLabel('Ngày 1');
      await day1.getByRole('button', { name: 'Thêm vào ngày' }).click();
      await page.getByPlaceholder('Tìm địa điểm, ví dụ: Cầu Rồng').fill('cầu kính');
      await page.getByRole('option', { name: /Cầu Kính Rồng Mây/ }).click();
      await page.getByRole('button', { name: 'Thêm địa điểm' }).click();
      await expect(day1.getByText('Cầu Kính Rồng Mây')).toBeVisible();

      await day1.getByRole('button', { name: 'Thêm vào ngày' }).click();
      await page.getByRole('tab', { name: 'Khách sạn' }).click();
      await page.getByPlaceholder('Tìm khách sạn theo tên').fill('mây');
      await page.getByRole('option', { name: /Khách sạn Mây/ }).click();
      await page.getByLabel(/Deluxe/).check();
      await page.getByRole('button', { name: 'Thêm khách sạn' }).click();
      await expect(day1.getByTestId('item-HOTEL_STAY')).toBeVisible();

      await day1.getByRole('button', { name: 'Thêm vào ngày' }).click();
      await page.getByRole('tab', { name: 'Xe khách' }).click();
      await page.getByLabel('Điểm đi').fill('Hà Nội');
      await page.getByRole('option', { name: 'Hà Nội' }).click();
      await page.getByLabel('Điểm đến').fill('Sa Pa');
      await page.getByRole('option', { name: 'Sa Pa' }).click();
      await page.getByRole('button', { name: 'Tìm chuyến' }).click();
      await page.getByRole('button', { name: /Nhà xe Sao/ }).click();
      await page.getByRole('button', { name: 'Ghế A01' }).click();
      await page.getByRole('button', { name: 'Ghế A02' }).click();
      await page.getByRole('button', { name: 'Thêm chuyến xe' }).click();
      await expect(day1.getByTestId('item-BUS_DEPARTURE')).toBeVisible();
      const added = state.requests.filter(r => r.method === 'POST' && r.path.endsWith('/items')).map(r => r.body as { type: string; required?: boolean });
      expect(added.map(a => a.type)).toEqual(['PLACE', 'HOTEL_STAY', 'BUS_DEPARTURE']);
      expect(added[1].required).toBe(true);
      expect(added[2].required).toBe(true);
      await page.screenshot({ path: `test-results/trip-order/builder-${viewport.width}.png`, fullPage: true });

      await page.getByLabel(/Chọn Khách sạn Mây/).check();
      await page.getByLabel(/Chọn Hà Nội/).check();
      await page.getByRole('button', { name: 'Đặt gói chuyến đi' }).click();
      await expect(page.getByLabel('Số điện thoại')).toHaveValue('0900000000');
      await page.getByRole('button', { name: 'Giữ chỗ và thanh toán' }).click();

      await page.waitForURL('**/orders/o1/checkout');
      const post = state.requests.find(r => r.method === 'POST' && r.path === '/api/orders')!;
      expect(post.headers['idempotency-key']).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
      expect((post.body as { itemIds: string[] }).itemIds).toHaveLength(2);
      await expect(page.getByTestId('order-state')).toHaveAttribute('data-state', 'HOLDING');
      await page.screenshot({ path: `test-results/trip-order/holding-${viewport.width}.png`, fullPage: true });
      await expect(page.getByText('Đã giữ 1/2 dịch vụ, 1 đang xử lý.')).toBeVisible();
      held = true;
      await expect(page.getByTestId('order-state')).toHaveAttribute('data-state', 'AWAITING_PAYMENT', { timeout: 10000 });
      await expect(page.getByRole('timer')).toContainText('Giữ chỗ còn');

      await page.getByLabel('Số điểm muốn dùng').fill('100');
      await expect(page.getByTestId('points-preview')).toContainText('giảm');
      await page.getByRole('button', { name: 'Áp dụng điểm' }).click();
      await expect(page.getByTestId('net-amount')).toContainText('2.530.000');
      await page.screenshot({ path: `test-results/trip-order/awaiting-payment-${viewport.width}.png`, fullPage: true });

      await page.getByRole('button', { name: 'Thanh toán qua VNPay' }).click();
      await page.waitForURL('https://pay.invalid/**');
    });

    test('checkout retries keep one idempotency key and conflicts are explained', async ({ page }) => {
      const replies = [
        { status: 409, json: { status: 409, error: 'ITEM_IN_ACTIVE_ORDER', message: 'x', fields: { i1: 'ACTIVE' } } },
        { status: 503, json: { status: 503, error: 'DEPENDENCY_UNAVAILABLE', message: 'x' } },
        { status: 201, json: order('AWAITING_PAYMENT', [leg('l1', 'HOTEL')]) },
      ];
      const state = await setup(page, viewport, { items: [tripItem('i1', 'HOTEL_STAY')] });
      state.orderPost.checkout = (_body, call) => replies[call - 1];
      state.orderGet = () => order('AWAITING_PAYMENT', [leg('l1', 'HOTEL')]);

      await page.goto('/trips/t1');
      await page.getByLabel(/Chọn Khách sạn Mây/).check();
      const submit = async () => {
        await page.getByRole('button', { name: 'Đặt gói chuyến đi' }).click();
        await expect(page.getByLabel('Số điện thoại')).toHaveValue('0900000000');
        await page.getByRole('button', { name: 'Giữ chỗ và thanh toán' }).click();
      };
      await submit();
      await expect(page.getByRole('alert').filter({ hasText: 'đang xử lý' })).toBeVisible();
      await submit();
      await expect(page.getByRole('alert').filter({ hasText: 'kiểm tra dịch vụ' })).toBeVisible();
      await page.getByRole('button', { name: 'Giữ chỗ và thanh toán' }).click();
      await page.waitForURL('**/orders/o1/checkout');

      const keys = state.requests.filter(r => r.method === 'POST' && r.path === '/api/orders').map(r => r.headers['idempotency-key']);
      expect(keys).toHaveLength(3);
      expect(new Set(keys).size).toBe(1);
    });

    test('a failed required hotel leg is replaced and the order returns to holding', async ({ page }) => {
      const failed = leg('l1', 'HOTEL', { state: 'HOLD_FAILED', failureCode: 'CONFLICT', allocation: null });
      const state = await setup(page, viewport, {});
      state.orderGet = () => order('NEEDS_REPLACEMENT', [failed, leg('l2', 'BUS')], { replacementsRemaining: 2 });
      state.orderPost['POST /legs/:leg/replace'] = () => ({ status: 200, json: order('HOLDING', [{ ...failed, replacedByLegId: 'l3' }, leg('l2', 'BUS'), leg('l3', 'HOTEL', { state: 'PENDING', pendingAction: 'HOLD', replacesLegId: 'l1', allocation: null, totalPrice: null })], { replacementsUsed: 1, replacementsRemaining: 1 }) });

      await page.goto('/orders/o1/checkout');
      await expect(page.getByTestId('order-state')).toHaveAttribute('data-state', 'NEEDS_REPLACEMENT');
      await expect(page.getByText('Dịch vụ này vừa hết chỗ.')).toBeVisible();
      await expect(page.getByText('Còn 2 lần thay thế.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Bỏ dịch vụ này' })).toHaveCount(0);
      await expect(page.getByText(/là bắt buộc nên không thể bỏ/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Thanh toán qua VNPay' })).toHaveCount(0);
      await page.screenshot({ path: `test-results/trip-order/needs-replacement-${viewport.width}.png`, fullPage: true });

      await page.getByRole('button', { name: 'Chọn dịch vụ thay thế' }).click();
      await page.getByPlaceholder('Tìm khách sạn theo tên').fill('mây');
      await page.getByRole('option', { name: /Khách sạn Mây/ }).click();
      await page.getByLabel(/Deluxe/).check();
      state.orderGet = () => order('HOLDING', [leg('l2', 'BUS'), leg('l3', 'HOTEL', { state: 'PENDING', pendingAction: 'HOLD', replacesLegId: 'l1', allocation: null, totalPrice: null })]);
      await page.getByRole('button', { name: 'Thay bằng lựa chọn này' }).click();

      await expect(page.getByTestId('order-state')).toHaveAttribute('data-state', 'HOLDING');
      const replace = state.requests.find(r => r.path === '/api/orders/o1/legs/l1/replace')!;
      expect((replace.body as { selection: { roomTypeId: string } }).selection.roomTypeId).toBe('r1');
      await expect(page.getByTestId('leg-HOTEL')).toHaveCount(1);
    });

    test('an optional failed tour leg can be dropped but a required one cannot', async ({ page }) => {
      const failedTour = leg('l3', 'TOUR', { state: 'HOLD_FAILED', failureCode: 'NOT_SELLABLE', allocation: null });
      const state = await setup(page, viewport, {});
      state.orderGet = () => order('NEEDS_REPLACEMENT', [leg('l1', 'HOTEL'), failedTour]);
      state.orderPost['POST /legs/:leg/drop'] = () => ({ status: 200, json: order('AWAITING_PAYMENT', [leg('l1', 'HOTEL'), { ...failedTour, state: 'DROPPED' }]) });

      await page.goto('/orders/o1/checkout');
      await expect(page.getByText('Dịch vụ này không còn được mở bán.')).toBeVisible();
      state.orderGet = () => order('AWAITING_PAYMENT', [leg('l1', 'HOTEL'), { ...failedTour, state: 'DROPPED' }]);
      await page.getByRole('button', { name: 'Bỏ dịch vụ này' }).click();
      await expect(page.getByTestId('order-state')).toHaveAttribute('data-state', 'AWAITING_PAYMENT');
      await expect(page.getByTestId('leg-TOUR')).toHaveAttribute('data-state', 'DROPPED');
      await expect(page.getByRole('button', { name: 'Thanh toán qua VNPay' })).toBeEnabled();
      await expect(page.getByTestId('net-amount')).toContainText('2.000.000');
      expect(state.requests.some(r => r.method === 'POST' && r.path === '/api/orders/o1/legs/l3/drop')).toBe(true);
    });

    test('an expired order explains itself and offers no payment', async ({ page }) => {
      const state = await setup(page, viewport, {});
      state.orderGet = () => order('EXPIRED', [leg('l1', 'HOTEL', { state: 'RELEASED' })], { expiresAt: T });
      await page.goto('/orders/o1/checkout');
      await expect(page.getByTestId('order-state')).toContainText('Đơn đã hết hạn');
      await expect(page.getByRole('button', { name: /Thanh toán/ })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Hủy đơn' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: /đặt lại/ })).toHaveAttribute('href', '/trips/t1');
      await page.screenshot({ path: `test-results/trip-order/expired-${viewport.width}.png`, fullPage: true });
    });

    test('an order whose deadline passes while idle is re-read and then offers no actions', async ({ page }) => {
      const state = await setup(page, viewport, {});
      const failedTour = leg('l3', 'TOUR', { state: 'HOLD_FAILED', failureCode: 'CONFLICT', allocation: null });
      const soon = new Date(Date.now() + 4000).toISOString();
      // The server only reports EXPIRED once the test has seen the client-side lock, so the short gap between the deadline and the re-read cannot be missed by sampling.
      let serverExpired = false;
      state.orderGet = () => (!serverExpired
        ? order('NEEDS_REPLACEMENT', [leg('l1', 'HOTEL'), failedTour], { expiresAt: soon })
        : order('EXPIRED', [leg('l1', 'HOTEL', { state: 'RELEASED' }), { ...failedTour, state: 'RELEASED' }], { expiresAt: soon }));
      await page.goto('/orders/o1/checkout');
      await expect(page.getByTestId('order-state')).toHaveAttribute('data-state', 'NEEDS_REPLACEMENT');
      await expect(page.getByRole('button', { name: 'Bỏ dịch vụ này' })).toBeDisabled({ timeout: 20000 });
      serverExpired = true;
      await expect(page.getByTestId('order-state')).toHaveAttribute('data-state', 'EXPIRED', { timeout: 20000 });
    });

    test('cancel before payment asks for confirmation and shows the cancelled order', async ({ page }) => {
      const state = await setup(page, viewport, {});
      state.orderGet = () => order('AWAITING_PAYMENT', [leg('l1', 'HOTEL')]);
      state.orderPost['POST /cancel'] = () => ({ status: 202, json: order('CANCELLED', [leg('l1', 'HOTEL', { state: 'RELEASED', pendingAction: 'RELEASE' })]) });
      await page.goto('/orders/o1/checkout');
      await page.getByRole('button', { name: 'Hủy đơn' }).click();
      state.orderGet = () => order('CANCELLED', [leg('l1', 'HOTEL', { state: 'RELEASED' })]);
      await page.getByRole('button', { name: 'Xác nhận hủy' }).click();
      await expect(page.getByTestId('order-state')).toContainText('Đơn đã được hủy');
      await expect(page.getByRole('button', { name: 'Thanh toán qua VNPay' })).toHaveCount(0);
    });

    test('a payment that arrives after the order expired is described as a late payment', async ({ page }) => {
      await setup(page, viewport, {});
      let forwarded = '';
      await page.route('**/api/orders/payments/vnpay/return**', route => { forwarded = new URL(route.request().url()).search; return route.fulfill({ headers: cors, json: { orderId: 'o1', paymentId: 'pay1', outcome: 'SUCCEEDED', orderState: 'EXPIRED' } }); }, { times: 1 });
      await page.goto('/orders/payment/return?vnp_ResponseCode=00&vnp_OrderInfo=a%20b+c&vnp_SecureHash=sig');
      await expect(page.getByText('Đã nhận thanh toán sau hạn giữ chỗ')).toBeVisible();
      await expect(page.getByText(/hoàn lại toàn bộ/)).toBeVisible();
      expect(forwarded).toBe('?vnp_ResponseCode=00&vnp_OrderInfo=a%20b+c&vnp_SecureHash=sig');
    });

    test('the payment return page forwards the VNPay query and links to the order', async ({ page }) => {
      const state = await setup(page, viewport, {});
      await page.goto('/orders/payment/return?vnp_ResponseCode=00&vnp_TxnRef=abc&vnp_SecureHash=sig');
      await expect(page.getByText('Thanh toán thành công')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Xem đơn' })).toHaveAttribute('href', '/orders/o1');
      const forwarded = state.requests.find(r => r.path.startsWith('/api/orders/payments/vnpay/return'))!;
      expect(forwarded.path).toBe('/api/orders/payments/vnpay/return?vnp_ResponseCode=00&vnp_TxnRef=abc&vnp_SecureHash=sig');
      expect(forwarded.headers.authorization).toBeUndefined();
      await page.screenshot({ path: `test-results/trip-order/return-${viewport.width}.png`, fullPage: true });
    });
  });
}
