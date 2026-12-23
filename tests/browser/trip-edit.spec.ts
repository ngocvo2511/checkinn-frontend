import { test, expect, type Locator, type Page, type Route } from '@playwright/test';

const userId = '00000000-0000-4000-8000-0000000000a1';
const T = '2027-01-01T00:00:00Z';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization,Content-Type', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
const VIEWPORTS = [['mobile 390px', { width: 390, height: 844 }], ['desktop 1280px', { width: 1280, height: 900 }]] as const;
const PLACES: Record<string, { name: string; category: string }> = { p1: { name: 'Dinh I', category: 'HISTORICAL' }, p2: { name: 'Quán Cơm Lam', category: 'RESTAURANT' }, p3: { name: 'Hồ Tuyền Lâm', category: 'ATTRACTION' } };

interface Item { id: string; dayId: string; type: string; version: number; plannedStart: string | null; plannedEnd: string | null; title: string | null; note: string | null; selection: Record<string, unknown>; [key: string]: unknown }
type Body = Record<string, unknown>;

const place = (id: string, dayId: string, start: string, end: string): Item => ({
  id: `i-${id}`, dayId, type: 'PLACE', sortOrder: 0, title: null, note: null, required: null, activeOrderId: null, version: 0, createdAt: T, updatedAt: T,
  selection: { placeId: id }, display: { name: PLACES[id].name, address: 'Đà Lạt', imageUrl: null }, plannedStart: start, plannedEnd: end,
});
const stay = (selection: Record<string, unknown>, extra: object = {}): Item => ({
  id: 'i-stay', dayId: 'd1', type: 'HOTEL_STAY', sortOrder: 0, title: null, note: null, required: true, activeOrderId: null, version: 0, createdAt: T, updatedAt: T,
  selection, display: { hotelName: selection.hotelId === 'h1' ? 'Đồi Thông Villa' : 'Nhà Gỗ', roomTypeName: 'Phòng đôi', cityName: 'Đà Lạt', imageUrl: null }, plannedStart: null, plannedEnd: null, ...extra,
});

/** Behaves like order-service: a move appends and clears the item's times, a reorder clears those of the day. */
async function setup(page: Page, viewport: { width: number; height: number }, options: { evaluateFails?: boolean; stays?: Item[]; updateFails?: string } = {}) {
  await page.setViewportSize(viewport);
  const payload = Buffer.from(JSON.stringify({ sub: userId, role: 'CUSTOMER', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(({ userId, payload }) => {
    localStorage.setItem('token', 'fixture.' + payload + '.unsigned');
    localStorage.setItem('user', JSON.stringify({ userId, role: 'CUSTOMER', fullName: 'Khách Thử', email: 'guest@example.invalid' }));
  }, { userId, payload });
  const trip = { id: 't1', title: 'Đà Lạt 2 ngày', destination: 'Đà Lạt', startDate: '2027-01-10', endDate: '2027-01-11', version: 1 };
  const days: { id: string; dayIndex: number; date: string; items: Item[] }[] = [
    { id: 'd1', dayIndex: 0, date: '2027-01-10', items: [place('p1', 'd1', '08:10', '09:10'), place('p2', 'd1', '11:00', '12:00'), ...(options.stays ?? [])] },
    { id: 'd2', dayIndex: 1, date: '2027-01-11', items: [place('p3', 'd2', '08:20', '09:20')] },
  ];
  const state = { days, trip, evaluations: [] as Body[], updates: [] as Body[], searches: [] as URLSearchParams[], deleted: false };
  const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, headers: cors, json: body });
  const find = (id: string) => { const day = days.find(d => d.items.some(i => i.id === id))!; return { day, item: day.items.find(i => i.id === id)! }; };
  const detail = () => ({ ...trip, dayCount: 2, itemCount: days.flatMap(d => d.items).length, sellableItemCount: 0, createdAt: T, updatedAt: T, days: days.map(d => ({ ...d, items: d.items.map((item, n) => ({ ...item, sortOrder: n })) })) });

  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (url.port !== '8080') {
      if (url.hostname !== '127.0.0.1') return route.abort();
      return path === '/api/auth/session' ? route.fulfill({ json: null }) : route.continue();
    }
    const method = request.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const body = (request.postData() ? request.postDataJSON() : {}) as Body;
    if (path === '/cities') return json(route, 200, [{ id: 'c9', name: 'Hà Nội', latitude: 21.03, longitude: 105.85 }, { id: 'c1', name: 'Đà Lạt', latitude: 11.9404, longitude: 108.4583 }]);
    if (path === '/api/places/batch') return json(route, 200, url.searchParams.get('ids')!.split(',').map(id => ({ id, ...PLACES[id], latitude: 11.93, longitude: 108.44 })));
    if (path === '/api/hotel/hotels/offers/page') {
      const query = url.searchParams;
      state.searches.push(query);
      return json(route, 200, { page: 0, size: 50, sort: 'DEFAULT', totalElements: 2, totalPages: 1, availableAmenities: [], content: ['h1', 'h2'].map((id, n) => ({
        hotel: { id, cityId: 'c1', name: n ? 'Nhà Gỗ' : 'Đồi Thông Villa', address: { latitude: 11.93 + n, longitude: 108.44 }, isActive: true, approvedStatus: 'APPROVED', createdAt: T, updatedAt: T, textEncoding: 'PLAIN_V1',
          roomTypes: [{ id: `r-${id}`, name: 'Phòng đôi', basePrice: 900000 }], mediaAssets: [] },
        offer: { roomTypeId: `r-${id}`, quantity: Number(query.get('rooms')), unitPrice: 900000, totalPerNight: 900000 * Number(query.get('rooms')), availableRooms: 3, checkIn: query.get('checkIn'), checkOut: query.get('checkOut'), checkedAt: T },
        reviews: { hotelId: id, totalReviews: 0, averageRating: null } })) });
    }
    if (path === '/api/agent/itineraries/evaluate') {
      state.evaluations.push(body);
      if (options.evaluateFails) return json(route, 503, { code: 'PLACES_UNAVAILABLE', message: 'x', retryable: true });
      return json(route, 200, { base: body.base, startDate: body.startDate, endDate: body.endDate, pace: 'BALANCED', totals: { sights: 1, travelMinutes: 5, waitMinutes: 0 }, unscheduled: [], warnings: [], timeLimited: false,
        days: (body.days as { date: string; stops: { placeId: string; kind: string }[] }[]).map(d => ({ date: d.date, startTime: '08:00', endTime: '15:00', travelMinutes: 5, waitMinutes: 0, returnTravelMinutes: 5, returnTravelEstimated: false, violations: [],
          stops: d.stops.map((s, i) => ({ placeId: s.placeId, kind: s.kind, mealType: s.kind === 'MEAL' ? 'LUNCH' : null, theme: null, ...PLACES[s.placeId], latitude: 11.93, longitude: 108.44, coverImageUrl: null, descriptionUrl: null,
            arrival: `1${i}:05`, start: `1${i}:05`, end: `1${i}:55`, travelMinutes: 5, travelKm: 1, waitMinutes: 0, freeMinutes: 0, hoursSource: 'RECORDED', travelEstimated: false, violations: s.placeId === 'p2' && i === 0 ? ['CLOSED'] : [] })) })) });
    }
    if (path === '/api/trips/t1') {
      if (method === 'DELETE') { state.deleted = true; return route.fulfill({ status: 204, headers: cors }); }
      if (method === 'PUT') {
        if (options.updateFails) return json(route, 409, { status: 409, error: options.updateFails, code: options.updateFails, message: 'x' });
        Object.assign(trip, body, { version: trip.version + 1 });
      }
      return json(route, 200, detail());
    }
    if (path === '/api/trips') return json(route, 200, { items: [], page: 0, size: 20, totalItems: 0 });
    const order = path.match(/^\/api\/trips\/t1\/days\/(d\d)\/items\/order$/);
    if (order) {
      const day = days.find(d => d.id === order[1])!;
      day.items = (body.itemIds as string[]).map(id => ({ ...day.items.find(i => i.id === id)!, plannedStart: null, plannedEnd: null, version: find(id).item.version + 1 }));
      return json(route, 200, detail().days.find(d => d.id === day.id));
    }
    if (/^\/api\/trips\/t1\/days\/d\d\/items$/.test(path)) { const item = stay(body.selection as Record<string, unknown>); days[0].items.push(item); return json(route, 201, item); }
    const item = path.match(/^\/api\/trips\/t1\/items\/(.+)$/);
    if (item) {
      const found = find(item[1]);
      if (method === 'DELETE') { found.day.items = found.day.items.filter(i => i !== found.item); return route.fulfill({ status: 204, headers: cors }); }
      state.updates.push({ id: item[1], ...body } as Body);
      if (body.version !== found.item.version) return json(route, 409, { status: 409, error: 'STALE_VERSION', code: 'STALE_VERSION', message: 'x' });
      const { dayId, version, ...rest } = body as { dayId?: string; version: number; title?: string; note?: string };
      const next = Object.assign(body.selection ? stay(body.selection as Record<string, unknown>) : found.item, rest, { version: version + 1, title: rest.title || null, note: rest.note || null });
      found.day.items = found.day.items.map(i => (i === found.item ? next : i));
      if (dayId && dayId !== found.day.id) {
        found.day.items = found.day.items.filter(i => i !== next);
        days.find(d => d.id === dayId)!.items.push(Object.assign(next, { dayId, plannedStart: null, plannedEnd: null }));
      }
      return json(route, 200, { ...next, sortOrder: 0 });
    }
    return json(route, 404, { status: 404, error: 'NOT_FOUND', message: 'fixture' });
  });
  await page.goto('/trips/t1');
  await expect(page.getByRole('heading', { name: 'Đà Lạt 2 ngày' })).toBeVisible();
  return state;
}

const row = (page: Page, name: string) => page.locator('[data-testid^="item-"]').filter({ hasText: name });
const day = (page: Page, n: number) => page.getByTestId('trip-day').nth(n - 1);
const center = async (target: Locator) => { const box = (await target.boundingBox())!; return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }; };

async function drag(page: Page, name: string, onto: Locator, ratio: number) {
  const grip = row(page, name).getByTestId('drag-handle');
  const [a, b] = [await center(grip), await center(onto)];
  await page.evaluate(offset => window.scrollBy({ top: offset, behavior: 'instant' }), (a.y + b.y) / 2 - page.viewportSize()!.height / 2);
  const from = await center(grip);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 8, from.y + 8);
  await expect(async () => {
    const to = await center(onto);
    await page.mouse.move(to.x, to.box.y + to.box.height * ratio, { steps: 6 });
    await page.waitForTimeout(100);
    expect(Math.abs((await center(onto)).y - to.y)).toBeLessThan(15);
    await expect(page.getByTestId('drop-line')).toHaveCount(1, { timeout: 500 });
  }).toPass();
  await page.mouse.up();
}
const settled = (page: Page) => expect(page.getByText('Đang lưu…')).toHaveCount(0);

for (const [name, viewport] of VIEWPORTS) {
  test.describe(name, () => {
    test('dragging stores the order and works the times out again', async ({ page }) => {
      const state = await setup(page, viewport);
      await drag(page, 'Quán Cơm Lam', row(page, 'Dinh I'), 0.2);
      await expect(day(page, 1).locator('[data-testid^="item-"]').first()).toContainText('Quán Cơm Lam');
      await settled(page);
      await expect(row(page, 'Quán Cơm Lam')).toContainText('10:05 – 10:55');
      await expect(day(page, 1).getByText('Quán Cơm Lam: Địa điểm đóng cửa vào giờ này')).toBeVisible();
      expect(state.evaluations).toHaveLength(1);
      expect(state.evaluations[0]).toMatchObject({ base: { latitude: 11.9404, longitude: 108.4583 }, startDate: '2027-01-10', endDate: '2027-01-10' });

      await drag(page, 'Dinh I', row(page, 'Hồ Tuyền Lâm'), 0.2);
      await expect(day(page, 2).locator('[data-testid^="item-"]')).toHaveCount(2);
      await settled(page);
      expect(state.days.map(d => d.items.map(i => i.id))).toEqual([['i-p2'], ['i-p1', 'i-p3']]);
      expect(state.days.flatMap(d => d.items).every(i => i.plannedStart)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });

    test('a move is kept when the times cannot be worked out', async ({ page }) => {
      const state = await setup(page, viewport, { evaluateFails: true });
      await drag(page, 'Quán Cơm Lam', row(page, 'Dinh I'), 0.2);
      await expect(page.getByText('Thay đổi đã được lưu, nhưng chưa tính lại được giờ.', { exact: false })).toBeVisible();
      expect(state.days[0].items.map(i => i.id)).toEqual(['i-p2', 'i-p1']);
      await expect(row(page, 'Dinh I')).toBeVisible();
    });

    test('an item is edited: time, note and day', async ({ page }) => {
      const state = await setup(page, viewport);
      await page.getByRole('button', { name: 'Sửa Dinh I' }).click();
      const form = page.getByRole('form', { name: 'Sửa mục' });
      await form.getByLabel('Kết thúc').fill('08:00');
      await expect(form.getByRole('button', { name: 'Lưu mục' })).toBeDisabled();
      await form.getByLabel('Bắt đầu').fill('09:30');
      await form.getByLabel('Kết thúc').fill('10:45');
      await form.getByLabel('Ghi chú').fill('Mua vé trước');
      await form.getByRole('button', { name: 'Lưu mục' }).click();
      await expect(form).toHaveCount(0);
      await expect(row(page, 'Dinh I')).toContainText('09:30 – 10:45');
      await expect(row(page, 'Dinh I')).toContainText('Mua vé trước');
      expect(state.evaluations).toHaveLength(0);
      await settled(page);
      await expect(page.getByText('bắt đầu trước khi', { exact: false })).toHaveCount(0);
      await page.getByRole('button', { name: 'Sửa Dinh I' }).click();
      await form.getByLabel('Ngày').selectOption('d2');
      await form.getByRole('button', { name: 'Lưu mục' }).click();
      await expect(day(page, 2).getByText('Dinh I')).toBeVisible();
    });

    test('the trip is renamed, a refused date change is explained, and it can be deleted', async ({ page }) => {
      const state = await setup(page, viewport);
      await page.getByRole('button', { name: 'Sửa chuyến đi' }).click();
      const form = page.getByRole('form', { name: 'Sửa chuyến đi' });
      await form.getByLabel('Tên chuyến đi').fill('Nghỉ đông');
      await form.getByRole('button', { name: 'Lưu thay đổi' }).click();
      await expect(page.getByRole('heading', { name: 'Nghỉ đông' })).toBeVisible();
      expect(state.trip).toMatchObject({ title: 'Nghỉ đông', version: 2 });
      await settled(page);
      await page.getByRole('button', { name: 'Sửa chuyến đi' }).click();
      await form.getByRole('button', { name: 'Xóa chuyến đi' }).click();
      expect(state.deleted).toBe(false);
      await form.getByRole('button', { name: 'Xóa', exact: true }).click();
      await page.waitForURL('**/trips');
      expect(state.deleted).toBe(true);
    });

    test('a suggested room is added, ticked for booking, and replaced by another one', async ({ page }) => {
      const state = await setup(page, viewport);
      const stays = page.getByRole('region', { name: 'Gợi ý chỗ ở' });
      await stays.getByRole('button', { name: 'Chọn Đồi Thông Villa' }).click();
      await expect(page.getByTestId('item-HOTEL_STAY')).toContainText('Đồi Thông Villa');
      await expect(page.getByText('Đã chọn 1/1 dịch vụ để đặt.')).toBeVisible();
      expect(Object.fromEntries(state.searches[0])).toMatchObject({ cityId: 'c1', checkIn: '2027-01-10', checkOut: '2027-01-11' });
      await settled(page);
      const book = (await page.getByRole('button', { name: 'Đặt gói chuyến đi' }).boundingBox())!;
      const assistant = (await page.getByRole('button', { name: 'Mở trợ lý CheckInn' }).boundingBox())!;
      expect(book.x + book.width <= assistant.x || book.y + book.height <= assistant.y || assistant.y + assistant.height <= book.y).toBe(true);
      await page.screenshot({ path: `test-results/itinerary/trip-${viewport.width}.png`, fullPage: true });
      await stays.getByRole('button', { name: 'Chọn Nhà Gỗ' }).click();
      await expect(page.getByTestId('item-HOTEL_STAY')).toContainText('Nhà Gỗ');
      await expect(page.getByTestId('item-HOTEL_STAY')).toHaveCount(1);
    });
  });
}

test('dates that would drop a day with items are refused with a reason', async ({ page }) => {
  await setup(page, VIEWPORTS[1][1], { updateFails: 'TRIP_DAYS_NOT_EMPTY' });
  await page.getByRole('button', { name: 'Sửa chuyến đi' }).click();
  await page.getByLabel('Ngày về').fill('2027-01-10');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Không thể bỏ những ngày đang có mục trong lịch trình.', { exact: false })).toBeVisible();
});

test('a stay inside a live order is neither replaced nor suggested over', async ({ page }) => {
  await setup(page, VIEWPORTS[1][1], { stays: [stay({ hotelId: 'h1', roomTypeId: 'r-h1', checkInDate: '2027-01-10', checkOutDate: '2027-01-11', quantity: 1, adults: 2, children: 0 }, { activeOrderId: 'o1' })] });
  await expect(page.getByText('Đang nằm trong một đơn')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('region', { name: 'Gợi ý chỗ ở' })).toHaveCount(0);
});
