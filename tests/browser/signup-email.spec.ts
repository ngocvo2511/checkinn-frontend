import { expect, test, type Page } from '@playwright/test';

const hotelId = '00000000-0000-4000-8000-0000000000f2';
const cors = { 'access-control-allow-origin': 'http://127.0.0.1:3300', 'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'Authorization,Content-Type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };

async function setup(page: Page) {
  const registered: string[] = [];
  await page.route('**/*', async route => {
    const request = route.request(), u = new URL(request.url());
    if (u.port === '8080') {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (u.pathname.startsWith('/api/auth/register')) {
        registered.push(request.postDataJSON().email);
        return route.fulfill({ headers: cors, json: { email: request.postDataJSON().email, emailVerified: false } });
      }
      if (u.pathname === '/api/auth/refresh') return route.fulfill({ status: 401, headers: cors, json: {} });
      if (u.pathname === `/api/hotel/hotels/${hotelId}`) return route.fulfill({ headers: cors, json: { textEncoding: 'PLAIN_V1', id: hotelId, name: 'Khách sạn Thử',
        isActive: true, approvedStatus: 'APPROVED', address: { city: 'Huế' }, roomTypes: [], mediaAssets: [], amenityCategories: [], policies: [], faqs: [] } });
      return route.fulfill({ headers: cors, json: { items: [], content: [], totalItems: 0, totalElements: 0, totalPages: 0, page: 0, size: 10 } });
    }
    if (u.origin !== 'http://127.0.0.1:3300') return route.abort();
    if (u.pathname === '/api/auth/session') return route.fulfill({ json: null });
    return route.continue();
  });
  return registered;
}

async function checkForm(page: Page, registered: string[], submit: string) {
  const email = page.locator('input[type=email]').last();
  const text = page.locator('input[type=text]:visible'), password = page.locator('input[type=password]:visible');
  const count = await text.count();
  await text.nth(count - 2).fill('Khách Thử');
  await text.nth(count - 1).fill('khachthu');
  for (const field of [0, 1]) await password.nth(field).fill('Synthetic-long-1');
  await email.fill('khongphaiemail');
  await page.getByRole('button', { name: submit, exact: true }).last().click();
  await expect(page.getByText('Email không hợp lệ', { exact: false })).toBeVisible();
  expect(registered).toEqual([]);
  await email.fill('guest@example.invalid');
  await page.getByRole('button', { name: submit, exact: true }).last().click();
  await expect.poll(() => registered).toEqual(['guest@example.invalid']);
}

test('the home sign-up form refuses an address without @', async ({ page }) => {
  const registered = await setup(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).first().click();
  await checkForm(page, registered, 'Tiếp tục');
});

test('the hotel sign-up form refuses an address without @', async ({ page }) => {
  const registered = await setup(page);
  await page.goto(`/hotel/${hotelId}`);
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).first().click();
  await checkForm(page, registered, 'Continue');
});
