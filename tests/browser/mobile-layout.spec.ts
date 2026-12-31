import { expect, test, type Locator, type Page } from '@playwright/test';
import { offerPage } from './offer-fixtures';

const userId = '00000000-0000-4000-8000-0000000000e1';
const hotelId = '00000000-0000-4000-8000-0000000000e2';
const roomId = '00000000-0000-4000-8000-0000000000e3';
const day = (offset: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const hotelName = 'Khách sạn Nghỉ Dưỡng Biển Xanh Thiên Đường Phương Nam Đà Nẵng';
const reviewer = 'Nguyễn Hoàng Phương Thảo Nguyên Anh';
const reviewText = 'Phòng rộng rãi, sạch sẽ, nhân viên nhiệt tình và vị trí rất thuận tiện để đi lại quanh trung tâm thành phố.';

const helpArticle = { id: 'cach-huy-phong', group: 'Hủy và hoàn tiền', title: 'Hủy đặt phòng ở đâu và làm thế nào khi đơn đã thanh toán trước qua VNPay?',
  body: 'Mở trang "Đặt chỗ của tôi", chọn đơn cần hủy rồi xem số tiền được hoàn và hạn hủy miễn phí trước khi bạn xác nhận hủy.' };

const room = { textEncoding: 'PLAIN_V1', id: roomId, hotelId, name: 'Phòng Deluxe giường đôi hướng biển có ban công', description: 'd', isActive: true,
  basePrice: 12500000, totalRooms: 5, amenities: [], mediaAssets: [],
  capacity: { adults: 2, children: 1, bedType: '1 giường đôi cỡ lớn', roomSize: 32, breakfastIncluded: true, breakfastQuantity: 2 } };
const hotel = { textEncoding: 'PLAIN_V1', id: hotelId, name: hotelName, isActive: true, approvedStatus: 'APPROVED', starRating: 4,
  address: { street: '123 Đường Võ Nguyên Giáp, Phường Phước Mỹ', city: 'Đà Nẵng', country: 'Việt Nam' },
  roomTypes: [room], mediaAssets: [], amenityCategories: [], policies: [], faqs: [] };
const reviews = [1, 2, 3].map(n => ({ id: `review-${n}`, hotelId, guestId: userId, guestName: reviewer, rating: 9.5, title: 'Kỳ nghỉ rất đáng nhớ',
  content: reviewText, createdAt: '2026-11-25T03:00:00Z', updatedAt: '2026-11-25T03:00:00Z', helpfulCount: 0, unhelpfulCount: 0, status: 'PUBLISHED' }));
const offers = [1, 2].map(n => ({
  hotel: { id: `${hotelId.slice(0, -1)}${n + 3}`, name: `${hotelName} ${n}`, isActive: true, approvedStatus: 'APPROVED', starRating: 4,
    address: { street: '123 Đường Võ Nguyên Giáp', city: 'Đà Nẵng' }, roomTypes: [],
    amenityCategories: [{ items: [{ title: 'Hồ bơi ngoài trời' }, { title: 'Đưa đón sân bay' }, { title: 'Wi-Fi miễn phí' }] }] },
  offer: { roomTypeId: roomId, quantity: 1, unitPrice: 12500000, totalPerNight: 12500000, availableRooms: null, checkIn: null, checkOut: null, checkedAt: null },
  reviews: { hotelId: `${hotelId.slice(0, -1)}${n + 3}`, totalReviews: 128, averageRating: 9.2 },
}));

async function setup(page: Page, free = 3) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, role: 'CUSTOMER', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(({ userId, payload }) => {
    localStorage.setItem('token', 'fixture.' + payload + '.unsigned');
    localStorage.setItem('user', JSON.stringify({ userId, role: 'CUSTOMER', fullName: 'Khách Thử', email: 'guest@example.invalid' }));
  }, { userId, payload });
  await page.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.port === '8080') {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const reply = (json: unknown) => route.fulfill({ headers: cors, json });
      if (u.pathname === `/api/hotel/hotels/${hotelId}`) return reply(hotel);
      if (u.pathname.endsWith('/hotels/offers/page')) return reply(offerPage(u, offers));
      if (u.pathname === '/api/v1/availability/check') return reply({ available: free > 0, availableRooms: free });
      if (u.pathname.includes('/stats/')) return reply({ hotelId, totalReviews: 3, averageRating: 9.5, averageCleanlinessRating: 9, recentReviews: reviews });
      if (u.pathname === '/api/hotel/help-articles') return reply({ version: 1, articles: [helpArticle] });
      if (u.pathname.endsWith('/response')) return route.fulfill({ status: 404, headers: cors, json: {} });
      return reply({ items: [], content: [], totalItems: 0, totalElements: 0, totalPages: 0, page: 0, size: 10 });
    }
    if (u.origin !== 'http://127.0.0.1:3300') return route.abort();
    if (u.pathname === '/api/auth/session') return route.fulfill({ json: null });
    return route.continue();
  });
}

const excessWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const fitsPage = (page: Page) => expect.poll(() => excessWidth(page)).toBeLessThanOrEqual(0);

/** The page width alone misses content that a clipping frame cuts off. */
async function onScreen(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  const box = (await target.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  const frame = await target.evaluate(element => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement)
      if (getComputedStyle(parent).overflowX !== 'visible') {
        const { left, right } = parent.getBoundingClientRect();
        return { left, right };
      }
    return null;
  });
  if (!frame) return;
  // Sub-pixel layout rounding.
  expect(box.x).toBeGreaterThanOrEqual(frame.left - 0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(frame.right + 0.5);
}

const hotelUrl = `/hotel/${hotelId}?checkIn=${day(10)}&checkOut=${day(12)}&adults=2&children=0&rooms=1`;
const choose = (page: Page) => page.getByRole('button', { name: 'Chọn', exact: true });

for (const width of [360, 390, 640, 768, 820, 1023]) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('the hotel page shows complete reviews', async ({ page }) => {
      await setup(page);
      await page.goto(hotelUrl);
      await expect(page.locator('#reviews').getByText(reviewText)).toHaveCount(3);
      await fitsPage(page);
      await onScreen(page, page.locator('#reviews').getByText(reviewer).first());
      await onScreen(page, page.locator('#reviews').getByText(reviewText).first());
      await onScreen(page, page.getByText(/^Ngày đánh giá:/).first());
    });

    test('a room can be chosen', async ({ page }) => {
      await setup(page);
      await page.goto(hotelUrl);
      await expect(choose(page)).toBeEnabled();
      // Playwright's own scrolling leaves the button under the tall sticky search bar or the chat launcher.
      await choose(page).evaluate(button => window.scrollBy({ top: button.getBoundingClientRect().top - innerHeight * 0.7, behavior: 'instant' }));
      await onScreen(page, choose(page));
      await onScreen(page, page.getByText('12.500.000 VND', { exact: true }));
      await onScreen(page, page.getByRole('combobox', { name: /Số phòng/ }));
      await onScreen(page, page.getByTestId('room-availability'));
      await fitsPage(page);
      await choose(page).click();
      await expect(page).toHaveURL(/\/booking\?/);
    });

    test('the reason a room is unavailable is on screen', async ({ page }) => {
      await setup(page, 0);
      await page.goto(hotelUrl);
      await onScreen(page, page.getByText('Hết phòng', { exact: true }));
      await expect(choose(page)).toBeDisabled();
    });

    test('search result cards fit', async ({ page }) => {
      await setup(page);
      await page.goto('/search?cityName=Fixture');
      await expect(page.getByRole('heading', { name: `${hotelName} 1` })).toBeVisible();
      await fitsPage(page);
      await onScreen(page, page.getByRole('heading', { name: `${hotelName} 1` }));
      await onScreen(page, page.getByText('9.2/10').first());
      await onScreen(page, page.getByText('12.500.000 VND').first());
      await onScreen(page, page.getByRole('button', { name: 'Chọn phòng' }).first());
    });

    test('the help center articles fit', async ({ page }) => {
      await setup(page);
      await page.goto('/help-center');
      await onScreen(page, page.getByRole('heading', { name: 'Trung tâm trợ giúp', level: 1 }));
      await onScreen(page, page.getByLabel('Lọc theo tiêu đề'));
      await onScreen(page, page.getByRole('heading', { name: helpArticle.group }));
      await page.getByText(helpArticle.title).click();
      await onScreen(page, page.getByText(helpArticle.body));
      await fitsPage(page);
    });

    test('every accommodation type on the home page is reachable', async ({ page }) => {
      await setup(page);
      await page.goto('/');
      await fitsPage(page);
      for (const label of ['Domes', 'Hotel']) {
        const chip = page.getByRole('button', { name: label, exact: true });
        await chip.scrollIntoViewIfNeeded();
        await onScreen(page, chip);
      }
      expect(await page.evaluate(() => window.scrollX)).toBe(0);
    });

    test('the home page pickers open inside the screen', async ({ page }) => {
      await setup(page);
      await page.goto('/');
      await page.getByText('Địa điểm', { exact: true }).click();
      const location = page.locator('div.shadow-2xl', { has: page.getByPlaceholder('Tìm điểm đến hoặc khách sạn...') }).last();
      await onScreen(page, location);
      await fitsPage(page);
      await page.getByRole('heading', { level: 1 }).click();

      await page.getByText('Nhận phòng', { exact: true }).click();
      await onScreen(page, page.locator('.react-datepicker'));
      await fitsPage(page);
      await page.locator('.react-datepicker__day:not(.react-datepicker__day--disabled):not(.react-datepicker__day--outside-month)').first().click();
      await page.getByText('Trả phòng', { exact: true }).click();
      await onScreen(page, page.locator('.react-datepicker'));
      await fitsPage(page);
      await page.getByRole('heading', { level: 1 }).click();

      await page.getByText('Phòng và Khách', { exact: true }).click();
      await onScreen(page, page.locator('div.shadow-2xl', { hasText: 'Số lượng phòng' }).last());
      await fitsPage(page);
    });

    for (const path of ['/transport', '/tours', '/community']) {
      test(`${path} fits`, async ({ page }) => {
        await setup(page);
        await page.goto(path);
        await expect(page.getByRole('heading').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        await fitsPage(page);
      });
    }
  });
}

for (const width of [1024, 1100]) {
  test.describe(`${width} px guest panel`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('the open guest panel stays inside the screen', async ({ page }) => {
      await setup(page);
      await page.goto('/');
      await page.getByText('Phòng và Khách', { exact: true }).click();
      await onScreen(page, page.locator('div.shadow-2xl', { hasText: 'Số lượng phòng' }).last());
      await fitsPage(page);
    });
  });
}

for (const width of [1024, 1280]) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('the room options stay a five-column table', async ({ page }) => {
      await setup(page);
      await page.goto(hotelUrl);
      const header = page.getByText('Lựa chọn phòng', { exact: true });
      await expect(header).toBeVisible();
      const top = (await header.boundingBox())!.y;
      for (const title of ['Khách', 'Giá/phòng/đêm', 'Phòng'])
        expect((await page.getByText(title, { exact: true }).filter({ visible: true }).last().boundingBox())!.y).toBeCloseTo(top, 0);
      await onScreen(page, choose(page));
    });
  });
}
