import { expect, test, type Page } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

const province = (id: string, name: string) => ({ id, name, type: 'PROVINCE' });
const city = (id: string, name: string, parentName: string) => ({ id, name, parentName, type: 'CITY' });
const locations = [
  province('p-dn', 'Đà Nẵng'), city('c-dn', 'Đà Nẵng', 'Đà Nẵng'),
  province('p-hn', 'Hà Nội'), city('c-hn', 'Hà Nội', 'Hà Nội'),
  province('p-kh', 'Khánh Hòa'), city('c-nt', 'Nha Trang', 'Khánh Hòa'), city('c-cr', 'Cam Ranh', 'Khánh Hòa'), city('c-pr', 'Phan Rang', 'Khánh Hòa'),
];

async function setup(page: Page, options: { catalogFailures?: number } = {}) {
  const calls: URL[] = [];
  let failures = options.catalogFailures ?? 0;
  await page.route(url => /^\/(api|cities)(\/|$)/.test(url.pathname) && url.port === '8080', route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const url = new URL(route.request().url());
    calls.push(url);
    if (url.pathname === '/cities/all-locations') {
      if (failures-- > 0) return route.fulfill({ status: 503, headers: cors, json: {} });
      return route.fulfill({ headers: cors, json: locations });
    }
    if (url.pathname === '/cities/search/locations') return route.fulfill({ headers: cors, json: locations.filter(item => item.name === url.searchParams.get('query')) });
    if (url.pathname === '/api/hotel/hotels/search') return route.fulfill({ headers: cors, json: [] });
    return route.fulfill({ headers: cors, json: { items: [], page: 0, size: 10, totalItems: 0 } });
  });
  return calls;
}

test('a province and a city with one name give one suggestion, which searches from the city', async ({ page }) => {
  const calls = await setup(page);
  await page.goto('/transport');
  await page.getByLabel('Điểm đi').fill('Đà Nẵng');
  const options = page.getByRole('option');
  await expect(options).toHaveText(['Đà Nẵng']);
  await options.getByRole('button').click();
  await page.getByLabel('Điểm đến').fill('Nha Trang');
  await page.getByRole('option', { name: /Nha Trang/ }).getByRole('button').click();
  await page.getByRole('button', { name: 'Tìm chuyến' }).click();
  await expect.poll(() => calls.find(url => url.pathname.endsWith('/departures/search'))?.searchParams.get('originCityId')).toBe('c-dn');
});

test('a province name lists its cities', async ({ page }) => {
  await setup(page);
  await page.goto('/transport');
  await page.getByLabel('Điểm đi').fill('Khánh Hòa');
  await expect(page.getByRole('option')).toHaveText(['Nha Trang· Khánh Hòa', 'Cam Ranh· Khánh Hòa', 'Phan Rang· Khánh Hòa']);
});

test('a failed catalog request is retried on the next keystroke', async ({ page }) => {
  const calls = await setup(page, { catalogFailures: 1 });
  const loads = () => calls.filter(url => url.pathname === '/cities/all-locations').length;
  await page.goto('/transport');
  const origin = page.getByLabel('Điểm đi');
  const failed = page.waitForResponse(response => response.url().endsWith('/cities/all-locations') && response.status() === 503);
  await origin.fill('Nha');
  await failed;
  await expect(page.getByRole('option')).toHaveCount(0);
  await origin.fill('Nha T');
  await expect(page.getByRole('option')).toHaveCount(1);
  expect(loads()).toBe(2);
});

test('Hotel search by province', async ({ page }) => {
  await setup(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Bạn muốn đi đâu/ }).click();
  await page.getByPlaceholder('Tìm điểm đến hoặc khách sạn...').fill('Đà Nẵng');
  await expect(page.getByRole('button', { name: /Tỉnh Đà Nẵng, Việt Nam/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Đà Nẵng\s*Đà Nẵng, Việt Nam/ })).toBeVisible();
});

async function chooseDaNang(page: Page) {
  const origin = page.getByLabel('Điểm đi');
  await origin.fill('Đà Nẵng');
  await page.getByRole('option').getByRole('button').click();
  return origin;
}

test('Change the city right after choosing', async ({ page }) => {
  await setup(page);
  await page.goto('/transport');
  const origin = await chooseDaNang(page);
  await expect(origin).toBeFocused();
  await origin.fill('Hà Nội');
  await page.getByRole('option', { name: /Hà Nội/ }).getByRole('button').click();
  await expect(origin).toHaveValue('Hà Nội');
});

test('List closes after a choice', async ({ page }) => {
  await setup(page);
  await page.goto('/transport');
  const origin = await chooseDaNang(page);
  await expect(origin).toBeFocused();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(origin).toHaveAttribute('aria-expanded', 'false');
});

test('Quick return to the field', async ({ page }) => {
  await setup(page);
  await page.goto('/transport');
  await page.clock.install();
  const origin = page.getByLabel('Điểm đi');
  await origin.fill('Nha');
  await expect(page.getByRole('option')).toHaveCount(1);
  await origin.blur();
  await origin.focus();
  await origin.fill('Nha T');
  await page.clock.runFor(500);
  await expect(page.getByRole('option')).toHaveCount(1);
});

test('Search with unfinished text', async ({ page }) => {
  const calls = await setup(page);
  await page.goto('/transport');
  const origin = await chooseDaNang(page);
  await page.getByLabel('Điểm đến').fill('Nha Trang');
  await page.getByRole('option', { name: /Nha Trang/ }).getByRole('button').click();
  await origin.fill('Hà');
  await expect(page.getByRole('button', { name: 'Tìm chuyến' })).toBeDisabled();
  await origin.press('Enter');
  await expect(page).toHaveURL(/\/transport$/);
  expect(calls.some(url => url.pathname.endsWith('/departures/search'))).toBe(false);
});
