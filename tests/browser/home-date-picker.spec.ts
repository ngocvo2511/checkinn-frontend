import { expect, test, type Page } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

const checkIn = (page: Page) => page.getByText('Nhận phòng', { exact: true });
const checkOut = (page: Page) => page.getByText('Trả phòng', { exact: true });
const calendar = (page: Page) => page.locator('.react-datepicker');
const month = (page: Page) => page.locator('.react-datepicker__current-month');
const nextMonth = (page: Page) => page.getByRole('button', { name: 'Next Month' });
const day = (page: Page, date: number) =>
  page.locator(`.react-datepicker__day--0${String(date).padStart(2, '0')}:not(.react-datepicker__day--outside-month)`);

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-15T05:00:00Z'));
  await page.route(url => url.port === '8080', route => route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: cors })
    : route.fulfill({ headers: cors, json: { items: [], content: [], totalItems: 0, totalElements: 0, totalPages: 0 } }));
  await page.goto('/');
});

test('the check-in calendar stays open while moving two months ahead', async ({ page }) => {
  await checkIn(page).click();
  await expect(month(page)).toHaveText('March 2027');
  await nextMonth(page).click();
  await nextMonth(page).click();
  await expect(month(page)).toHaveText('May 2027');
});

test('the check-out calendar stays open while moving to the next month', async ({ page }) => {
  await checkIn(page).click();
  await day(page, 20).click();
  await checkOut(page).click();
  await expect(month(page)).toHaveText('March 2027');
  await nextMonth(page).click();
  await expect(month(page)).toHaveText('April 2027');
});

test('a past day selects nothing and leaves the calendar open', async ({ page }) => {
  await checkIn(page).click();
  // react-datepicker marks the day aria-disabled, which Playwright would otherwise wait on.
  await day(page, 14).click({ force: true });
  await expect(calendar(page)).toBeVisible();
  await expect(page.getByText('Chọn ngày')).toHaveCount(2);
});

test('picking a day in a later month fills the field and closes the calendar', async ({ page }) => {
  await checkIn(page).click();
  await nextMonth(page).click();
  await day(page, 10).click();
  await expect(calendar(page)).toBeHidden();
  await expect(page.getByText('10 thg 4')).toBeVisible();
});

test('a click outside closes the calendar and keeps the dates', async ({ page }) => {
  await checkIn(page).click();
  await day(page, 20).click();
  await checkIn(page).click();
  await expect(calendar(page)).toBeVisible();
  await page.getByRole('heading', { level: 1 }).click();
  await expect(calendar(page)).toBeHidden();
  await expect(page.getByText('20 thg 3')).toBeVisible();
  await expect(page.getByText('Chọn ngày')).toHaveCount(1);
});

for (const field of [checkIn, checkOut]) {
  test(`picking the selected ${field === checkIn ? 'check-in' : 'check-out'} day again closes the calendar`, async ({ page }) => {
    await checkIn(page).click();
    await day(page, 20).click();
    await checkOut(page).click();
    await day(page, 22).click();
    await field(page).click();
    await day(page, field === checkIn ? 20 : 22).click();
    await expect(calendar(page)).toBeHidden();
    await expect(page.getByText('20 thg 3')).toBeVisible();
    await expect(page.getByText('22 thg 3')).toBeVisible();
  });
}
