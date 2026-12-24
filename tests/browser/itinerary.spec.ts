import { readFile } from 'node:fs/promises';
import { test, expect, type Locator, type Page, type Route } from '@playwright/test';

const origin = 'http://127.0.0.1:3341';
const userId = '00000000-0000-4000-8000-0000000000a1';
const T = '2027-01-01T00:00:00Z';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization,Content-Type', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
const VIEWPORTS = [['mobile 390px', { width: 390, height: 844 }], ['desktop 1280px', { width: 1280, height: 900 }]] as const;

const PLACES: Record<string, { name: string; category: string; theme: string | null; latitude: number; longitude: number }> = {
  s1: { name: 'Dinh I', category: 'HISTORICAL', theme: 'HISTORICAL', latitude: 11.93, longitude: 108.46 },
  s2: { name: 'Bảo tàng Lâm Đồng', category: 'HISTORICAL', theme: 'MUSEUM', latitude: 11.94, longitude: 108.47 },
  s3: { name: 'Hồ Tuyền Lâm', category: 'ATTRACTION', theme: 'NATURE', latitude: 11.9, longitude: 108.43 },
  s4: { name: 'Thác Datanla', category: 'ATTRACTION', theme: 'NATURE', latitude: 11.9, longitude: 108.45 },
  m1: { name: 'Quán Cơm Lam', category: 'RESTAURANT', theme: null, latitude: 11.945, longitude: 108.44 },
};
type Ordered = { date: string; stops: { placeId: string; kind: string; mealType?: string }[] }[];

function itinerary(days: Ordered, closed: string | null = null, extra: object = {}) {
  let sights = 0;
  return {
    base: { latitude: 11.9404, longitude: 108.4583, label: 'Đà Lạt' }, startDate: days[0].date, endDate: days.at(-1)!.date, pace: 'BALANCED',
    days: days.map(d => ({
      date: d.date, startTime: '08:00', endTime: '15:00', travelMinutes: 30, waitMinutes: 0, returnTravelMinutes: 9, returnTravelEstimated: true, violations: [],
      stops: d.stops.map((s, i) => {
        if (s.kind === 'SIGHT') sights += 1;
        return { placeId: s.placeId, kind: s.kind, mealType: s.kind === 'MEAL' ? 'LUNCH' : null, ...PLACES[s.placeId],
          coverImageUrl: s.placeId === 's1' ? 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/08/Dinh.jpg/960px-Dinh.jpg' : null, descriptionUrl: null,
          arrival: `${String(8 + i * 2).padStart(2, '0')}:10`, start: `${String(8 + i * 2).padStart(2, '0')}:10`, end: `${String(9 + i * 2).padStart(2, '0')}:10`,
          travelMinutes: 10, travelKm: 2.1, waitMinutes: 0, freeMinutes: 0, hoursSource: s.placeId === 's3' ? 'ASSUMED' : 'RECORDED',
          travelEstimated: s.placeId === 's3', violations: s.placeId === closed ? ['CLOSED'] : [] };
      }),
    })),
    totals: { sights, travelMinutes: 60, waitMinutes: 0 }, unscheduled: [], warnings: [], timeLimited: false, ...extra,
  };
}

const FIRST: Ordered = [
  { date: '2027-01-10', stops: [{ placeId: 's1', kind: 'SIGHT' }, { placeId: 'm1', kind: 'MEAL', mealType: 'LUNCH' }, { placeId: 's2', kind: 'SIGHT' }] },
  { date: '2027-01-11', stops: [{ placeId: 's3', kind: 'SIGHT' }] },
];
type Reply = { status: number; json: object };
type Body = Record<string, unknown>;

const HOTELS = [
  { id: 'h-far', name: 'Khách sạn Xa', latitude: 12.1, longitude: 108.7, price: 500000 },
  { id: 'h-near', name: 'Đồi Thông Villa', latitude: 11.92, longitude: 108.45, price: 900000 },
];
function offers(query: URLSearchParams, hotels = HOTELS) {
  const rooms = Number(query.get('rooms'));
  return {
    page: 0, size: Number(query.get('size')), sort: 'DEFAULT', totalElements: hotels.length, totalPages: Math.ceil(hotels.length / Number(query.get('size'))), availableAmenities: [],
    content: hotels.map(h => ({
      hotel: { id: h.id, cityId: 'c1', name: h.name, starRating: 4, address: { latitude: h.latitude, longitude: h.longitude }, isActive: true, approvedStatus: 'APPROVED', createdAt: T, updatedAt: T,
        textEncoding: 'PLAIN_V1', roomTypes: [{ id: `r-${h.id}`, name: 'Phòng đôi', basePrice: h.price }], mediaAssets: [] },
      offer: { roomTypeId: `r-${h.id}`, quantity: rooms, unitPrice: h.price, totalPerNight: h.price * rooms, availableRooms: 5, checkIn: query.get('checkIn'), checkOut: query.get('checkOut'), checkedAt: T },
      reviews: { hotelId: h.id, totalReviews: 0, averageRating: null },
    })),
  };
}

async function setup(page: Page, viewport: { width: number; height: number }, options: { plan?: (body: Body, call: number) => Reply; evaluate?: (body: Body) => Reply; agent?: (path: string, body: Body, method: string) => object;
  offers?: (query: URLSearchParams) => Reply; addItem?: (body: Body) => Reply } = {}) {
  await page.setViewportSize(viewport);
  const payload = Buffer.from(JSON.stringify({ sub: userId, role: 'CUSTOMER', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(({ userId, payload }) => {
    localStorage.setItem('token', 'fixture.' + payload + '.unsigned');
    localStorage.setItem('user', JSON.stringify({ userId, role: 'CUSTOMER', fullName: 'Khách Thử', email: 'guest@example.invalid' }));
  }, { userId, payload });
  const state = { plans: [] as Body[], evaluations: [] as Body[], saves: [] as Body[], searches: [] as URLSearchParams[], items: [] as Body[], tilesBlocked: 0 };
  const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, headers: cors, json: body });
  await page.route('**/*', async route => {
    const incoming = route.request();
    const url = new URL(incoming.url());
    if (url.port === '8080') {
      if (incoming.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const body = (incoming.postData() ? incoming.postDataJSON() : {}) as Body;
      if (url.pathname === '/api/auth/refresh') return route.fulfill({ status: 401, headers: { ...cors, 'access-control-allow-origin': incoming.headers()['origin'] ?? origin, 'access-control-allow-credentials': 'true' }, json: { status: 401, error: 'UNAUTHORIZED', message: 'no session' } });
      if (url.pathname === '/cities/search/locations') return json(route, 200, [{ id: 'c1', name: 'Đà Lạt', latitude: 11.9404, longitude: 108.4583, parentName: 'Lâm Đồng', type: 'CITY' }, { id: 'c2', name: 'Đà Lạt chưa có toạ độ', latitude: null, longitude: null }]);
      if (url.pathname === '/cities') return json(route, 200, [{ id: 'c9', name: 'Hà Nội', latitude: 21.03, longitude: 105.85 }, { id: 'c1', name: 'Đà Lạt', latitude: 11.9404, longitude: 108.4583 }]);
      if (url.pathname === '/api/hotel/hotels/offers/page') {
        state.searches.push(url.searchParams);
        const reply = options.offers?.(url.searchParams) ?? { status: 200, json: offers(url.searchParams) };
        return json(route, reply.status, reply.json);
      }
      if (/^\/api\/trips\/t1\/days\/[^/]+\/items$/.test(url.pathname)) {
        state.items.push({ path: url.pathname, ...body });
        const reply = options.addItem?.(body) ?? { status: 201, json: hotelItem(body) };
        return json(route, reply.status, reply.json);
      }
      if (url.pathname === '/api/places/search') return json(route, 200, { items: [{ id: 's4', ...PLACES.s4, address: 'Đèo Prenn', provinceName: 'Lâm Đồng' }], nextCursor: null });
      if (options.agent && url.pathname.startsWith('/api/agent/conversations')) return json(route, 200, options.agent(url.pathname, body, incoming.method()));
      if (url.pathname === '/api/agent/itineraries/plan') {
        expect(incoming.headers().authorization).toMatch(/^Bearer fixture\./);
        state.plans.push(body);
        const reply = options.plan?.(body, state.plans.length) ?? { status: 200, json: itinerary(FIRST) };
        return json(route, reply.status, reply.json);
      }
      if (url.pathname === '/api/agent/itineraries/evaluate') {
        state.evaluations.push(body);
        const reply = options.evaluate?.(body) ?? { status: 200, json: itinerary(body.days as Ordered) };
        return json(route, reply.status, reply.json);
      }
      if (url.pathname === '/api/trips/from-itinerary') {
        state.saves.push(body);
        return json(route, 201, savedTrip(body));
      }
      if (url.pathname === '/api/trips/t1') return json(route, 200, savedTrip(state.saves.at(-1)!));
      return json(route, 404, { status: 404, error: 'NOT_FOUND', message: 'fixture' });
    }
    if (url.hostname.endsWith('tile.openstreetmap.org')) { state.tilesBlocked += 1; return route.abort(); }
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/auth/session') return route.fulfill({ json: null });
    return route.continue();
  });
  return state;
}

function savedTrip(body: Body) {
  const days = body.days as { date: string; items: { placeId: string; plannedStart?: string; plannedEnd?: string }[] }[];
  return {
    id: 't1', title: body.title, destination: body.destination, startDate: body.startDate, endDate: body.endDate, dayCount: days.length,
    itemCount: days.flatMap(d => d.items).length, sellableItemCount: 0, createdAt: T, updatedAt: T, version: 0,
    days: days.map((d, i) => ({ id: `d${i}`, dayIndex: i, date: d.date, items: d.items.map((item, n) => ({
      id: `${i}-${n}`, dayId: `d${i}`, type: 'PLACE', sortOrder: n, title: null, note: null, required: null, activeOrderId: null, version: 0, createdAt: T, updatedAt: T,
      selection: { placeId: item.placeId }, display: { name: PLACES[item.placeId].name, address: null, imageUrl: null }, plannedStart: item.plannedStart ?? null, plannedEnd: item.plannedEnd ?? null })) })),
  };
}

const hotelItem = (body: Body) => ({
  id: 'i-hotel', dayId: 'd0', type: 'HOTEL_STAY', sortOrder: 9, title: null, note: null, required: true, activeOrderId: null, version: 0, createdAt: T, updatedAt: T,
  selection: body.selection, display: { hotelName: 'Đồi Thông Villa', roomTypeName: 'Phòng đôi', cityName: 'Đà Lạt', imageUrl: null },
});

const handle = (page: Page, name: string) => page.getByTestId('plan-stop').filter({ hasText: name }).getByTestId('drag-handle');
const middle = async (target: Locator) => { const box = (await target.boundingBox())!; return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }; };

async function drag(page: Page, name: string, onto: Locator, side: 'above' | 'below' | 'middle' = 'middle') {
  const grip = handle(page, name);
  const [a, b] = [await middle(grip), await middle(onto)];
  await page.evaluate(offset => window.scrollBy({ top: offset, behavior: 'instant' }), (a.y + b.y) / 2 - page.viewportSize()!.height / 2);
  const from = await middle(grip);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 8, from.y + 8);
  // The page scrolls by itself near an edge, so the target is looked up again until the pointer rests on it.
  await expect(async () => {
    const to = await middle(onto);
    const y = side === 'middle' ? to.y : to.box.y + to.box.height * (side === 'above' ? 0.3 : 0.8);
    await page.mouse.move(to.x, y, { steps: 6 });
    await page.waitForTimeout(100);
    expect(Math.abs((await middle(onto)).y - to.y)).toBeLessThan(15);
    await expect(page.getByTestId('drop-line')).toHaveCount(1, { timeout: 500 });
  }).toPass();
  await page.mouse.up();
}

async function fillAndPlan(page: Page) {
  await page.goto('/trips/plan');
  await page.getByLabel('Điểm đến hoặc nơi bạn ở').fill('Đà Lạt');
  const options = page.getByRole('list', { name: 'Kết quả điểm xuất phát' });
  await expect(options.getByText('Đà Lạt chưa có toạ độ')).toHaveCount(0);
  await options.getByRole('button', { name: /^Đà Lạt/ }).click();
  await page.getByLabel('Ngày đi').fill('2027-01-10');
  await page.getByLabel('Ngày về').fill('2027-01-11');
  await page.getByRole('button', { name: 'Thiên nhiên' }).click();
  await page.getByRole('button', { name: 'Gợi ý lịch trình' }).click();
}
const day = (page: Page, n: number) => page.getByRole('region', { name: `Ngày ${n}`, exact: true });

for (const [name, viewport] of VIEWPORTS) {
  test.describe(name, () => {
    test('form to draft with estimate labels, credits and a map that survives missing tiles', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      const state = await setup(page, viewport, { plan: () => ({ status: 200, json: itinerary(FIRST, null, {
        warnings: [{ code: 'DINNER_NOT_PLANNED', date: '2027-01-10' }], unscheduled: [{ placeId: 'zz', name: 'Đỉnh Langbiang', reason: 'TOO_FAR' }] }) }) });
      await fillAndPlan(page);
      await expect(page.getByRole('heading', { name: 'Lịch trình gợi ý: Đà Lạt' })).toBeVisible();
      expect(state.plans[0]).toMatchObject({ base: { latitude: 11.9404, longitude: 108.4583, label: 'Đà Lạt' }, startDate: '2027-01-10', endDate: '2027-01-11',
        dayStart: '08:00', dayEnd: '21:00', pace: 'BALANCED', interests: ['NATURE'], meals: true });
      await expect(day(page, 1).getByTestId('plan-stop')).toHaveCount(3);
      await expect(day(page, 1).getByText('Bữa trưa')).toBeVisible();
      await expect(day(page, 2).getByText('Giờ mở cửa ước tính')).toBeVisible();
      await expect(day(page, 2).getByText('Di chuyển 10 phút (ước tính)')).toBeVisible();
      await expect(day(page, 1).getByText('Giờ mở cửa ước tính')).toHaveCount(0);
      await expect(page.getByText('Chưa xếp được bữa tối ngày 10/01/2027.')).toBeVisible();
      await expect(page.getByText('Đỉnh Langbiang: quá xa điểm xuất phát')).toBeVisible();
      await expect(page.getByRole('link', { name: 'những người đóng góp OpenStreetMap' })).toBeVisible();
      if (viewport.width > 640) await expect(page.getByRole('link', { name: 'Ảnh: Wikimedia Commons' })).toHaveAttribute('href', 'https://commons.wikimedia.org/wiki/File:Dinh.jpg');
      await expect(page.getByTestId('plan-map').locator('.leaflet-marker-icon')).toHaveCount(5);
      await page.getByRole('button', { name: 'Ngày 2', exact: true }).click();
      await expect(page.getByTestId('plan-map').locator('.leaflet-marker-icon')).toHaveCount(2);
      expect(state.tilesBlocked).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
      await page.screenshot({ path: `test-results/itinerary/draft-${viewport.width}.png`, fullPage: true });
    });

    test('an edit that breaks opening hours stays in place and shows why', async ({ page }) => {
      const state = await setup(page, viewport, { evaluate: body => ({ status: 200, json: itinerary(body.days as Ordered, 's2') }) });
      await fillAndPlan(page);
      await page.getByRole('button', { name: 'Đưa Bảo tàng Lâm Đồng lên trước' }).click();
      await expect(day(page, 1).getByTestId('plan-stop').nth(1)).toContainText('Bảo tàng Lâm Đồng');
      await expect(day(page, 1).getByText('Địa điểm đóng cửa vào giờ này')).toBeVisible();
      await expect(page.getByText('Lịch trình còn điểm chưa hợp lý.', { exact: false })).toBeVisible();
      expect((state.evaluations[0].days as Ordered)[0].stops.map(s => s.placeId)).toEqual(['s1', 's2', 'm1']);
      await page.getByLabel('Chuyển Dinh I sang ngày khác').selectOption('2027-01-11');
      await expect(day(page, 2).getByText('Dinh I', { exact: true })).toBeVisible();
      expect(state.saves).toHaveLength(0);
    });

    test('dragging changes the order and the day with one check per drop', async ({ page }) => {
      let release = () => {};
      const held = new Promise<void>(resolve => { release = resolve; });
      const state = await setup(page, viewport);
      await fillAndPlan(page);
      await page.route('**/api/agent/itineraries/evaluate', async route => { if (route.request().method() === 'POST' && state.evaluations.length === 0) await held; await route.fallback(); });
      const stops = (n: number) => day(page, n).getByTestId('plan-stop');

      await drag(page, 'Bảo tàng Lâm Đồng', stops(1).nth(0), 'above');
      await expect(stops(1).nth(0)).toContainText('Bảo tàng Lâm Đồng');
      await expect(page.getByText('Đang tính lại giờ…')).toBeVisible();
      release();
      await expect(page.getByText('Đang tính lại giờ…')).toHaveCount(0);
      expect((state.evaluations[0].days as Ordered)[0].stops.map(s => s.placeId)).toEqual(['s2', 's1', 'm1']);

      await drag(page, 'Quán Cơm Lam', stops(2).nth(0), 'below');
      await expect(stops(2)).toHaveCount(2);
      await expect(page.getByText('Đang tính lại giờ…')).toHaveCount(0);
      expect((state.evaluations[1].days as Ordered).map(d => d.stops.map(s => s.placeId))).toEqual([['s2', 's1'], ['s3', 'm1']]);

      await drag(page, 'Dinh I', stops(1).nth(1));
      await handle(page, 'Dinh I').click();
      await page.waitForTimeout(300);
      expect(state.evaluations).toHaveLength(2);
    });

    test('a failed check puts a dragged stop back', async ({ page }) => {
      await setup(page, viewport, { evaluate: () => ({ status: 503, json: { code: 'PLACES_UNAVAILABLE', message: 'x', retryable: true } }) });
      await fillAndPlan(page);
      await drag(page, 'Bảo tàng Lâm Đồng', day(page, 1).getByTestId('plan-stop').nth(0), 'above');
      await expect(page.getByText('Chưa đọc được dữ liệu địa điểm.', { exact: false })).toBeVisible();
      await expect(day(page, 1).getByTestId('plan-stop').nth(0)).toContainText('Dinh I');
    });

    test('the itinerary is downloaded as PDF and calendar before and after saving', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await setup(page, viewport);
      await fillAndPlan(page);
      const save = async (button: string) => {
        const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
        return { name: file.suggestedFilename(), data: await readFile(await file.path()) };
      };
      await page.getByLabel('Tên chuyến đi').fill('Đà Lạt đầu năm');
      const pdf = await save('Tải PDF');
      expect(pdf.name).toBe('da-lat-dau-nam.pdf');
      expect(pdf.data.subarray(0, 5).toString()).toBe('%PDF-');
      const ics = await save('Tải file lịch (.ics)');
      expect(ics.name).toBe('da-lat-dau-nam.ics');
      expect(ics.data.toString().match(/BEGIN:VEVENT/g)).toHaveLength(4);
      expect(ics.data.toString()).toContain('SUMMARY:Dinh I');
      await page.getByRole('button', { name: 'Lưu thành chuyến đi' }).click();
      await page.waitForURL('**/trips/t1');
      expect((await save('Tải PDF')).data.length).toBeGreaterThan(5000);
      expect((await save('Tải file lịch (.ics)')).data.toString().match(/BEGIN:VEVENT/g)).toHaveLength(4);
      expect(errors).toEqual([]);
    });

    test('a suggested hotel becomes the start point and is added to the saved trip', async ({ page }) => {
      const state = await setup(page, viewport);
      await fillAndPlan(page);
      const stays = page.getByRole('region', { name: 'Gợi ý chỗ ở' });
      await expect(stays.getByTestId('stay-option')).toHaveCount(2);
      await expect(stays.getByTestId('stay-option').first()).toContainText('Đồi Thông Villa');
      expect(Object.fromEntries(state.searches[0])).toMatchObject({ cityId: 'c1', checkIn: '2027-01-10', checkOut: '2027-01-11', adults: '2', children: '0', rooms: '1' });
      await expect(stays.getByRole('link', { name: 'Xem chi tiết' }).first()).toHaveAttribute('href', /^\/hotel\/h-near\?checkIn=2027-01-10&checkOut=2027-01-11&rooms=1&adults=2/);
      await stays.getByLabel('Người lớn').fill('3');
      await expect.poll(() => state.searches.at(-1)!.get('adults')).toBe('3');

      await stays.getByRole('button', { name: 'Chọn Đồi Thông Villa' }).click();
      await expect(stays.getByTestId('chosen-stay')).toContainText('Đồi Thông Villa');
      expect(state.evaluations[0].base).toEqual({ latitude: 11.92, longitude: 108.45, label: 'Đà Lạt' });
      await page.screenshot({ path: `test-results/itinerary/stay-${viewport.width}.png`, fullPage: true });
      await stays.getByRole('button', { name: 'Bỏ chọn Đồi Thông Villa' }).click();
      await expect(stays.getByTestId('chosen-stay')).toHaveCount(0);
      expect(state.evaluations[1].base).toEqual({ latitude: 11.9404, longitude: 108.4583, label: 'Đà Lạt' });
      await stays.getByRole('button', { name: 'Chọn Đồi Thông Villa' }).click();
      await expect(stays.getByTestId('chosen-stay')).toBeVisible();
      await page.reload();
      await expect(stays.getByTestId('chosen-stay')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

      await page.getByRole('button', { name: 'Lưu thành chuyến đi' }).click();
      await page.waitForURL('**/trips/t1');
      expect(state.items).toEqual([{ path: '/api/trips/t1/days/d0/items', type: 'HOTEL_STAY', required: true,
        selection: { hotelId: 'h-near', roomTypeId: 'r-h-near', checkInDate: '2027-01-10', checkOutDate: '2027-01-11', quantity: 1, adults: 3, children: 0 } }]);
    });

    test('a hotel that cannot be added does not lose the saved trip', async ({ page }) => {
      const state = await setup(page, viewport, { addItem: () => ({ status: 409, json: { status: 409, code: 'ROOM_UNAVAILABLE', message: 'x' } }) });
      await fillAndPlan(page);
      await page.getByRole('button', { name: 'Chọn Đồi Thông Villa' }).click();
      await expect(page.getByTestId('chosen-stay')).toBeVisible();
      await page.getByRole('button', { name: 'Lưu thành chuyến đi' }).click();
      await page.waitForURL('**/trips/t1?stay=missing');
      await expect(page.getByText('Chuyến đi đã được lưu, nhưng chưa thêm được khách sạn bạn chọn.', { exact: false })).toBeVisible();
      expect(state.saves).toHaveLength(1);
    });

    test('no free room and a failed hotel search leave the itinerary usable', async ({ page }) => {
      let calls = 0;
      await setup(page, viewport, { offers: query => { calls += 1; return calls === 1 ? { status: 503, json: { status: 503 } } : { status: 200, json: offers(query, []) }; } });
      await fillAndPlan(page);
      await expect(page.getByText('Chưa tìm được chỗ ở lúc này.', { exact: false })).toBeVisible();
      await page.getByRole('button', { name: 'Thử lại' }).click();
      await expect(page.getByText('Chưa có phòng trống phù hợp ở Đà Lạt trong những ngày này.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Lưu thành chuyến đi' })).toBeEnabled();
    });

    test('planning again keeps the locked place and leaves out the removed one', async ({ page }) => {
      const state = await setup(page, viewport, { plan: (_body, call) => ({ status: 200, json: itinerary(call === 1 ? FIRST
        : [{ date: '2027-01-10', stops: [{ placeId: 's1', kind: 'SIGHT' }] }, { date: '2027-01-11', stops: [{ placeId: 's4', kind: 'SIGHT' }] }]) }) });
      await fillAndPlan(page);
      await page.getByRole('button', { name: 'Giữ Dinh I khi lập lại' }).click();
      await page.getByRole('button', { name: 'Bỏ Hồ Tuyền Lâm' }).click();
      await expect(day(page, 2).getByText('Chưa có điểm nào trong ngày này.')).toBeVisible();
      await page.getByRole('button', { name: 'Lập lại', exact: true }).click();
      await expect(day(page, 2).getByText('Thác Datanla', { exact: true })).toBeVisible();
      expect(state.plans[1]).toMatchObject({ lockedPlaceIds: ['s1'], excludedPlaceIds: ['s3'] });
      await expect(page.getByRole('button', { name: 'Giữ Dinh I khi lập lại' })).toHaveAttribute('aria-pressed', 'true');
    });

    test('a place found by search is added, and saving opens the trip with planned times', async ({ page }) => {
      const state = await setup(page, viewport);
      await fillAndPlan(page);
      await day(page, 2).getByRole('button', { name: 'Thêm địa điểm' }).click();
      await page.getByLabel('Tìm địa điểm cho ngày 2').fill('Datanla');
      await page.getByRole('button', { name: /Thác Datanla/ }).click();
      await expect(day(page, 2).getByText('Thác Datanla', { exact: true })).toBeVisible();
      expect(state.evaluations[0]).toMatchObject({ lockedPlaceIds: ['s4'] });
      await page.reload();
      await expect(day(page, 2).getByText('Thác Datanla', { exact: true })).toBeVisible();
      expect(state.saves).toHaveLength(0);
      await page.getByLabel('Tên chuyến đi').fill('Đà Lạt đầu năm');
      await page.getByRole('button', { name: 'Lưu thành chuyến đi' }).click();
      await page.waitForURL('**/trips/t1');
      expect(state.saves).toHaveLength(1);
      expect(state.saves[0]).toMatchObject({ title: 'Đà Lạt đầu năm', destination: 'Đà Lạt', startDate: '2027-01-10', endDate: '2027-01-11' });
      expect(state.saves[0].requestId).toMatch(/^[0-9a-f-]{36}$/);
      await expect(page.getByText('08:10 – 09:10').first()).toBeVisible();
      await page.goto('/trips/plan');
      await expect(page.getByRole('button', { name: 'Gợi ý lịch trình' })).toBeVisible();
    });

    test('no sights and a busy planner are explained and keep the form', async ({ page }) => {
      const replies: Reply[] = [
        { status: 422, json: { code: 'NO_CANDIDATES', message: 'x', retryable: false } },
        { status: 503, json: { code: 'PLANNER_BUSY', message: 'x', retryable: true } },
        { status: 200, json: itinerary(FIRST) },
      ];
      await setup(page, viewport, { plan: (_body, call) => replies[call - 1], evaluate: () => ({ status: 503, json: { code: 'PLACES_UNAVAILABLE', message: 'x', retryable: true } }) });
      await fillAndPlan(page);
      await expect(page.getByText('Chưa có điểm tham quan nào quanh khu vực này.', { exact: false })).toBeVisible();
      await expect(page.getByLabel('Ngày đi')).toHaveValue('2027-01-10');
      await page.getByRole('button', { name: 'Gợi ý lịch trình' }).click();
      await expect(page.getByText('Hệ thống đang lập nhiều lịch trình cùng lúc.', { exact: false })).toBeVisible();
      await page.getByRole('button', { name: 'Gợi ý lịch trình' }).click();
      await page.getByRole('button', { name: 'Bỏ Dinh I' }).click();
      await expect(page.getByText('Chưa đọc được dữ liệu địa điểm.', { exact: false })).toBeVisible();
      await expect(day(page, 1).getByText('Dinh I', { exact: true })).toBeVisible();
    });

    test('an expired session asks to sign in and the draft is still there afterwards', async ({ page }) => {
      await setup(page, viewport, { evaluate: () => ({ status: 401, json: { code: 'UNAUTHORIZED', message: 'x', retryable: false } }) });
      await fillAndPlan(page);
      await page.getByRole('button', { name: 'Bỏ Dinh I' }).click();
      await expect(page.getByText('Vui lòng đăng nhập', { exact: false }).first()).toBeVisible();
      await page.reload();
      await expect(day(page, 1).getByText('Dinh I', { exact: true })).toBeVisible();
    });
  });
}

const conversationId = 'a'.repeat(22);
const conversation = (revision: number, status: string, extra: object = {}) => ({
  conversationId, revision, status, outcome: null, message: null, criteria: {}, missingCriteria: [], pendingClarification: null, pendingConfirmation: null,
  selection: null, results: [], requiredActions: [], disclosures: [], errors: [], ingressGeneration: null, ...extra,
});
const DRAFT = { request: { base: { latitude: 11.9404, longitude: 108.4583, label: 'Đà Lạt' }, startDate: '2027-01-10', endDate: '2027-01-11', pace: 'BALANCED' }, plan: itinerary(FIRST) };

function chat() {
  let revision = 0;
  let status = 'CREATED';
  return (path: string, body: Body, method: string) => {
    if (method === 'GET') return conversation(revision, 'SNAPSHOT', { itinerary: DRAFT, history: [{ role: 'USER', text: 'Lên lịch trình Đà Lạt' }, { role: 'ASSISTANT', text: 'Lịch trình 2 ngày ở Đà Lạt.' }] });
    if (!path.endsWith('/messages')) return conversation(revision, status);
    revision += 1;
    status = String(body.message).includes('khách sạn') ? 'NEED_DATES' : 'ITINERARY';
    return conversation(revision, status, { message: status === 'ITINERARY' ? 'Lịch trình 2 ngày ở Đà Lạt.' : 'Bạn ở ngày nào?', itinerary: DRAFT });
  };
}

async function ask(page: Page, text: string) {
  await page.getByLabel('Tin nhắn cho trợ lý').fill(text);
  await page.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click();
}

for (const [name, viewport] of VIEWPORTS) {
  test(`chat shows the itinerary and opens it on the plan page (${name})`, async ({ page }) => {
    const state = await setup(page, viewport, { agent: chat() });
    await page.goto('/trips');
    await page.getByRole('button', { name: 'Mở trợ lý CheckInn' }).click();
    await ask(page, 'Lên lịch trình 2 ngày ở Đà Lạt từ 10/1/2027');

    const card = page.getByTestId('agent-itinerary-card');
    await expect(card).toContainText('08:10–09:10');
    await expect(card).toContainText('Bữa trưa: Quán Cơm Lam');
    await card.getByText('Ngày 2 ·').click();
    await expect(card.getByText('Hồ Tuyền Lâm')).toBeVisible();
    await expect(card).toContainText('giờ mở cửa giả định');
    await expect(card).toContainText('ước lượng');

    await ask(page, 'Tìm khách sạn ở Đà Lạt');
    await expect(card.getByRole('button', { name: 'Mở để chỉnh và lưu' })).toBeDisabled();
    await expect(page.getByText('Lịch trình đang soạn: Đà Lạt, 2 ngày')).toBeVisible();

    await page.getByRole('button', { name: 'Mở để chỉnh và lưu' }).last().click();
    await expect(page).toHaveURL(/\/trips\/plan$/);
    await expect(page.getByRole('heading', { name: 'Lịch trình gợi ý: Đà Lạt' })).toBeVisible();
    expect(state.plans).toHaveLength(0);
    expect(state.saves).toHaveLength(0);
  });
}

test('the chat draft returns after a reload and replaces edits only when confirmed', async ({ page }) => {
  await setup(page, { width: 1280, height: 900 }, { agent: chat() });
  await page.goto('/trips/plan');
  await page.getByRole('button', { name: 'Mở trợ lý CheckInn' }).click();
  await ask(page, 'Lên lịch trình 2 ngày ở Đà Lạt từ 10/1/2027');
  await expect(page.getByTestId('agent-itinerary-card')).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Mở trợ lý CheckInn' }).click();
  await expect(page.getByTestId('agent-itinerary-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Mở để chỉnh và lưu' }).click();
  const heading = page.getByRole('heading', { name: 'Lịch trình gợi ý: Đà Lạt' });
  await expect(heading).toBeVisible();

  const stored = () => page.evaluate(() => sessionStorage.getItem('checkinn-itinerary-draft'));
  await page.evaluate(() => {
    const value = JSON.parse(sessionStorage.getItem('checkinn-itinerary-draft')!);
    value.draft.request.pace = 'PACKED';
    sessionStorage.setItem('checkinn-itinerary-draft', JSON.stringify(value));
  });
  const edited = await stored();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Mở để chỉnh và lưu' }).click();
  expect(await stored()).toBe(edited);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Mở để chỉnh và lưu' }).click();
  expect(await stored()).not.toBe(edited);
});

test('another account does not see the draft of the chat', async ({ page }) => {
  await setup(page, { width: 1280, height: 900 }, { agent: chat() });
  await page.goto('/trips/plan');
  await page.getByRole('button', { name: 'Mở trợ lý CheckInn' }).click();
  await ask(page, 'Lên lịch trình 2 ngày ở Đà Lạt từ 10/1/2027');
  await page.getByRole('button', { name: 'Mở để chỉnh và lưu' }).click();
  await expect(page.getByRole('heading', { name: 'Lịch trình gợi ý: Đà Lạt' })).toBeVisible();
  await page.evaluate(() => {
    const user = JSON.parse(localStorage.getItem('user')!);
    user.userId = '00000000-0000-4000-8000-0000000000b2';
    localStorage.setItem('user', JSON.stringify(user));
    window.dispatchEvent(new Event('checkinn:auth-changed'));
  });
  await expect(page.getByRole('heading', { name: 'Lịch trình gợi ý: Đà Lạt' })).toHaveCount(0);
  await expect(page.getByTestId('agent-itinerary-card')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('checkinn-itinerary-draft'))).toBeNull();
});

test('a finger drags a stop by its handle', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: origin, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const state = await setup(page, { width: 390, height: 844 });
  await fillAndPlan(page);
  const grip = handle(page, 'Quán Cơm Lam');
  await grip.evaluate(element => element.scrollIntoView({ block: 'center' }));
  const from = await middle(grip);
  const to = await middle(day(page, 1).getByTestId('plan-stop').nth(0));
  const cdp = await context.newCDPSession(page);
  const touch = (type: string, y?: number) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: y === undefined ? [] : [{ x: from.x, y }] });
  await touch('touchStart', from.y);
  const target = to.box.y + to.box.height * 0.3;
  for (let i = 1; i <= 10; i += 1) await touch('touchMove', from.y + (target - from.y) * i / 10);
  await expect(page.getByTestId('drop-line')).toHaveCount(1);
  await touch('touchEnd');
  await expect(day(page, 1).getByTestId('plan-stop').nth(0)).toContainText('Quán Cơm Lam');
  await expect.poll(() => state.evaluations.length).toBe(1);
  await context.close();
});
