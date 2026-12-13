import { test, expect, type Page } from '@playwright/test';

const userId = '00000000-0000-4000-8000-0000000000f1';
const hotelId = '00000000-0000-4000-8000-0000000000f2';
const roomId = '00000000-0000-4000-8000-0000000000f3';
const day = (offset: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization,Content-Type',
  'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-expose-headers': 'Retry-After' };
const outage = { status: 503, headers: cors, json: { status: 503, code: 'DEPENDENCY_UNAVAILABLE', message: 'down' } };
const retired = { status: 409, headers: cors, json: { status: 409, code: 'IDEMPOTENCY_KEY_RETIRED', message: 'retired' } };

async function signIn(page: Page) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, role: 'CUSTOMER', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(({ userId, payload }) => {
    localStorage.setItem('token', 'fixture.' + payload + '.unsigned');
    localStorage.setItem('user', JSON.stringify({ userId, role: 'CUSTOMER', fullName: 'Synthetic Guest', email: 'stay@example.invalid' }));
  }, { userId, payload });
}

const bookingQuery = (extra: Record<string, string>) => '/booking?' + new URLSearchParams({
  hotelId, hotelName: 'Synthetic Hotel', roomId, roomName: 'Synthetic Room', roomPrice: '1000000', quantity: '1', adults: '2', children: '0', ...extra });

async function mockBooking(page: Page, answers: { status: number; headers: Record<string, string>; json: object }[], keys: string[]) {
  await signIn(page);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.port === '8080') {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (url.pathname === '/api/bookings/cancellation-policy') return route.fulfill({ headers: cors, json: {
        version: 'STANDARD_24H_V1', checkInTime: '14:00', timeZone: 'Asia/Ho_Chi_Minh', freeCancellationHours: 24 } });
      if (url.pathname === `/api/loyalty-points/${userId}`) return route.fulfill({ headers: cors, json: { totalPoints: 0, usedPoints: 0, availablePoints: 0, reservedPoints: 0 } });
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
}

async function fillForm(page: Page) {
  await page.getByRole('checkbox', { name: /Tôi đã đọc/ }).check();
  await page.locator('form input[type="text"]').first().fill('Synthetic Guest');
  await page.locator('input[type="email"]').fill('stay@example.invalid');
  await page.locator('input[type="tel"]').fill('912345678');
}

const submit = (page: Page) => page.getByRole('button', { name: 'Tiếp tục', exact: true });

test('503 then retired key then 201 uses a new key on the third request and keeps the form', async ({ page }) => {
  const keys: string[] = [];
  await mockBooking(page, [outage, retired, { status: 201, headers: cors, json: { id: 'booking-after-retired' } }], keys);
  await page.goto(bookingQuery({ checkIn: day(10), checkOut: day(11) }));
  await fillForm(page);
  await submit(page).click();
  await expect(page.getByText('Hệ thống đặt phòng đang tạm thời gián đoạn', { exact: false })).toBeVisible();
  await submit(page).click();
  await expect(page).toHaveURL(/\/booking\/payment\?bookingId=booking-after-retired/);
  expect(keys).toHaveLength(3);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[1]);
});

test('a second retired answer shows an error and the next manual attempt uses another new key', async ({ page }) => {
  const keys: string[] = [];
  await mockBooking(page, [retired, retired, { status: 201, headers: cors, json: { id: 'booking-later' } }], keys);
  await page.goto(bookingQuery({ checkIn: day(10), checkOut: day(11) }));
  await fillForm(page);
  await submit(page).click();
  await expect(page.getByText('Giữ chỗ trước đó đã hết hiệu lực', { exact: false })).toBeVisible();
  expect(keys).toHaveLength(2);
  await expect(page.locator('input[type="email"]')).toHaveValue('stay@example.invalid');
  await submit(page).click();
  await expect(page).toHaveURL(/booking-later/);
  expect(keys).toHaveLength(3);
  expect(new Set(keys).size).toBe(3);
});

for (const [name, query] of [['missing dates', {}], ['checkout not after checkin', { checkIn: day(10), checkOut: day(10) }], ['malformed dates', { checkIn: 'abc', checkOut: day(11) }], ['past check-in', { checkIn: day(-3), checkOut: day(-1) }]] as const) {
  test(`booking with ${name} shows no price, disables submit and links back with the picker open`, async ({ page }) => {
    const keys: string[] = [];
    await mockBooking(page, [], keys);
    await page.goto(bookingQuery({ ...query }));
    await fillForm(page);
    await expect(page.getByRole('alert').filter({ hasText: 'ngày nhận phòng' })).toContainText('ngày nhận phòng và trả phòng');
    await expect(submit(page)).toBeDisabled();
    await expect(page.getByText('Tổng cộng')).toHaveCount(0);
    await expect(page.getByText('Giá phòng/đêm')).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Quay lại trang khách sạn/ })).toHaveAttribute('href', new RegExp(`^/hotel/${hotelId}\\?.*pickDates=1`));
    expect(keys).toHaveLength(0);
  });
}

const room = (capacity: object) => ({ textEncoding: 'PLAIN_V1', id: roomId, hotelId, name: 'Synthetic Room', description: 'd', isActive: true, basePrice: 500000, totalRooms: 5,
  amenities: [], mediaAssets: [], capacity: { bedType: null, roomSize: null, breakfastIncluded: null, breakfastQuantity: null, ...capacity } });

async function mockHotel(page: Page, free: number, capacity = { adults: 2, children: 1 }) {
  await page.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.port === '8080') {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (u.pathname === `/api/hotel/hotels/${hotelId}`) return route.fulfill({ headers: cors, json: { textEncoding: 'PLAIN_V1', id: hotelId, name: 'Stay hotel', address: {}, isActive: true,
        approvedStatus: 'APPROVED', roomTypes: [room(capacity)], mediaAssets: [], amenityCategories: [], policies: [], faqs: [] } });
      if (u.pathname === '/api/v1/availability/check') {
        const quantity = Number(u.searchParams.get('quantity'));
        return route.fulfill({ headers: cors, json: { available: free >= quantity, availableRooms: free } });
      }
      if (u.pathname.includes('/stats/')) return route.fulfill({ headers: cors, json: { totalReviews: 0, averageRating: 0, recentReviews: [] } });
      if (u.pathname.includes('/reviews/')) return route.fulfill({ headers: cors, json: { content: [], totalElements: 0, totalPages: 0 } });
      return route.fulfill({ headers: cors, json: [] });
    }
    if (u.origin !== 'http://127.0.0.1:3300') return route.abort();
    if (u.pathname === '/api/auth/session') return route.fulfill({ json: null });
    return route.continue();
  });
}

const choose = (page: Page) => page.getByRole('button', { name: 'Chọn', exact: true });
const stayUrl = (extra: string) => `/hotel/${hotelId}?checkIn=${day(10)}&checkOut=${day(12)}${extra}`;

test('no dates keeps Chọn disabled and asks for dates', async ({ page }) => {
  await signIn(page);
  await mockHotel(page, 3);
  await page.goto(`/hotel/${hotelId}`);
  await expect(choose(page)).toBeDisabled();
  await expect(page.getByTestId('room-availability')).toHaveText('Chọn ngày để xem phòng trống');
});

test('two free rooms caps the quantity selector at 2 and enables Chọn', async ({ page }) => {
  await signIn(page);
  await mockHotel(page, 2);
  await page.goto(stayUrl('&adults=2&children=0&rooms=1'));
  const select = page.getByRole('combobox', { name: /Số phòng/ });
  await expect(select).toBeVisible();
  await expect(select.locator('option')).toHaveCount(2);
  await expect(choose(page)).toBeEnabled();
});

test('zero free rooms shows Hết phòng and disables Chọn', async ({ page }) => {
  await signIn(page);
  await mockHotel(page, 0);
  await page.goto(stayUrl('&adults=2&children=0&rooms=1'));
  await expect(page.getByText('Hết phòng', { exact: true })).toBeVisible();
  await expect(choose(page)).toBeDisabled();
});

test('requesting more rooms than are free shows a message', async ({ page }) => {
  await signIn(page);
  await mockHotel(page, 2);
  await page.goto(stayUrl('&adults=2&children=0&rooms=3'));
  await expect(page.getByText('Chỉ còn 2 phòng trống')).toBeVisible();
  await expect(choose(page)).toBeDisabled();
});

test('too many guests for the room capacity shows a message and disables Chọn', async ({ page }) => {
  await signIn(page);
  await mockHotel(page, 3);
  await page.goto(stayUrl('&adults=5&children=0&rooms=1'));
  await expect(page.getByText('Số khách vượt quá sức chứa của phòng đã chọn')).toBeVisible();
  await expect(choose(page)).toBeDisabled();
});

test('pickDates opens the date picker on the hotel page', async ({ page }) => {
  await signIn(page);
  await mockHotel(page, 3);
  await page.goto(`/hotel/${hotelId}?pickDates=1`);
  await expect(page.locator('.react-datepicker').first()).toBeVisible();
});

test('a child beyond the room child capacity is refused even when adult beds would fit', async ({ page }) => {
  await signIn(page);
  await mockHotel(page, 3, { adults: 2, children: 0 });
  await page.goto(stayUrl('&adults=1&children=1&rooms=1'));
  await expect(page.getByText('Số khách vượt quá sức chứa của phòng đã chọn')).toBeVisible();
  await expect(choose(page)).toBeDisabled();
});

test('past dates on the hotel page disable Chọn without calling availability', async ({ page }) => {
  await signIn(page);
  await mockHotel(page, 3);
  let checks = 0;
  await page.route('**/api/v1/availability/check*', route => { checks++; return route.fallback(); });
  await page.goto(`/hotel/${hotelId}?checkIn=${day(-3)}&checkOut=${day(-1)}`);
  await expect(choose(page)).toBeDisabled();
  await expect(page.getByTestId('room-availability')).toHaveText('Chọn ngày để xem phòng trống');
  expect(checks).toBe(0);
});

for (const typed of ['0912345678', '+84 912 345 678', '84912345678']) {
  test(`phone ${typed} is submitted as E.164`, async ({ page }) => {
    const sent: string[] = [];
    await mockBooking(page, [{ status: 201, headers: cors, json: { id: 'booking-phone' } }], []);
    await page.route('**/api/bookings', route => {
      if (route.request().method() === 'POST') sent.push(route.request().postDataJSON().contactPhone);
      return route.fallback();
    });
    await page.goto(bookingQuery({ checkIn: day(10), checkOut: day(11) }));
    await fillForm(page);
    await page.locator('input[type="tel"]').fill(typed);
    await submit(page).click();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toBe('+84912345678');
  });
}

test('an invalid phone blocks submission with a message', async ({ page }) => {
  const sent: string[] = [];
  await mockBooking(page, [], []);
  await page.route('**/api/bookings', route => {
    if (route.request().method() === 'POST') sent.push('post');
    return route.fallback();
  });
  await page.goto(bookingQuery({ checkIn: day(10), checkOut: day(11) }));
  await fillForm(page);
  await page.locator('input[type="tel"]').fill('12345');
  await submit(page).click();
  await expect(page.getByText('Số điện thoại không hợp lệ')).toBeVisible();
  expect(sent).toHaveLength(0);
});
