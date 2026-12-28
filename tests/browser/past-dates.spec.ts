import { expect, test, type Page } from '@playwright/test';
import { PAST_DATE_MESSAGE } from '../../lib/booking/bookable-date.ts';
import { vietnamToday } from '../../lib/booking/stay-lifecycle.ts';
import { addDays } from '../../lib/trips/flow.ts';

const today = vietnamToday();
const yesterday = addDays(today, -1);
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

async function setup(page: Page) {
  const calls: URL[] = [];
  const payload = Buffer.from(JSON.stringify({ sub: 'u1', role: 'CUSTOMER', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  await page.addInitScript(token => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify({ userId: 'u1', role: 'CUSTOMER', fullName: 'Khách Thử', email: 'guest@example.invalid' }));
  }, `fixture.${payload}.unsigned`);
  await page.route(url => /^\/(api|hotels|cities)\//.test(url.pathname) && url.port === '8080', route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    calls.push(new URL(route.request().url()));
    return route.fulfill({ headers: cors, json: { items: [], page: 0, size: 10, totalItems: 0, content: [], totalElements: 0, totalPages: 0 } });
  });
  return calls;
}

test('a stale bus link is searched from today and the field refuses earlier days', async ({ page }) => {
  const calls = await setup(page);
  await page.goto(`/transport?from=a&fromName=Hue&to=b&toName=DaNang&date=${yesterday}`);
  const date = page.getByLabel('Ngày đi');
  await expect(date).toHaveValue(today);
  await expect(date).toHaveAttribute('min', today);
  await expect.poll(() => calls.find(url => url.pathname.endsWith('/departures/search'))?.searchParams.get('date')).toBe(today);

  const searched = calls.length;
  await date.fill(yesterday);
  await page.getByRole('button', { name: 'Tìm chuyến' }).click();
  await expect(page).toHaveURL(new RegExp(`date=${yesterday}`));
  expect(await date.evaluate((input: HTMLInputElement) => input.validity.rangeUnderflow)).toBe(true);
  expect(calls.slice(searched).some(url => url.pathname.endsWith('/departures/search'))).toBe(false);
});

test('tour dates start today and past link dates are dropped', async ({ page }) => {
  const calls = await setup(page);
  await page.goto(`/tours?city=a&cityName=Hue&from=${addDays(today, -5)}&to=${yesterday}`);
  await expect(page.getByLabel('Từ ngày')).toHaveValue(today);
  await expect(page.getByLabel('Từ ngày')).toHaveAttribute('min', today);
  await expect(page.getByLabel('Đến ngày')).toHaveValue('');
  await expect.poll(() => calls.find(url => url.pathname.endsWith('/tours/search'))?.searchParams.get('from')).toBe(today);
});

for (const { path, start, end } of [{ path: '/trips/new', start: '#trip-start', end: '#trip-end' }, { path: '/trips/plan', start: '#plan-start', end: '#plan-end' }]) {
  test(`${path} refuses a start day that has passed`, async ({ page }) => {
    await setup(page);
    await page.goto(path);
    await expect(page.locator(start)).toHaveAttribute('min', today);
    await page.locator(start).fill(yesterday);
    await page.locator(end).fill(addDays(today, 1));
    await expect(page.getByText(PAST_DATE_MESSAGE)).toBeVisible();
    await page.locator(start).fill(today);
    await expect(page.getByText(PAST_DATE_MESSAGE)).toBeHidden();
  });
}

test('a stale hotel search link explains itself and does not call the search', async ({ page }) => {
  const calls = await setup(page);
  await page.goto(`/search?cityId=a&cityName=Hue&checkIn=${yesterday}&checkOut=${addDays(today, 1)}&rooms=1&adults=2&children=0`);
  await expect(page.getByText(PAST_DATE_MESSAGE)).toBeVisible();
  await expect(page.getByText('Chọn ngày').first()).toBeVisible();
  expect(calls.some(url => url.pathname.includes('/offers'))).toBe(false);
});
