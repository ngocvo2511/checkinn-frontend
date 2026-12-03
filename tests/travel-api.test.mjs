import test from 'node:test';
import assert from 'node:assert/strict';
import { transportApi } from '../lib/api/transport.ts';
import { tourApi } from '../lib/api/tours.ts';
import { TravelApiError, formatVnd, query } from '../lib/api/travel-request.ts';

async function mocked(fetcher, run) {
  const previous = globalThis.fetch;
  globalThis.fetch = fetcher;
  try { await run(); } finally { globalThis.fetch = previous; }
}

const json = (status, body) => async () => new Response(body === undefined ? '' : JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
});

const departure = (overrides = {}) => ({
  id: 'd1', routeId: 'r1', operatorName: 'Nhà xe A', originCityId: 'c1', originCityName: 'Hà Nội',
  destinationCityId: 'c2', destinationCityName: 'Sa Pa', departureAt: '2026-12-10T22:00:00Z',
  arrivalAt: '2026-12-11T04:00:00Z', seatPrice: 300000, currency: 'VND', layoutCode: 'SLEEPER_34_V1',
  layoutName: 'Giường nằm 34', seatCapacity: 34, availableSeats: 30, policyCode: 'BUS_STANDARD', ...overrides,
});

test('public search sends no token and validates the page', async () => {
  let seen;
  await mocked(async (url, init) => {
    seen = { url: String(url), auth: init.headers.Authorization };
    return json(200, { items: [departure()], page: 0, size: 20, totalItems: 1 })();
  }, async () => {
    const page = await transportApi.search({ originCityId: 'c1', destinationCityId: 'c2', date: '2026-12-10' });
    assert.equal(page.items[0].availableSeats, 30);
  });
  assert.match(seen.url, /\/api\/transport\/departures\/search\?originCityId=c1&destinationCityId=c2&date=2026-12-10$/);
  assert.equal(seen.auth, undefined);
});

test('a malformed departure is rejected as INVALID_RESPONSE', async () => {
  await mocked(json(200, departure({ availableSeats: -1 })), async () => {
    await assert.rejects(transportApi.departure('d1'), e => e instanceof TravelApiError && e.code === 'INVALID_RESPONSE');
  });
});

test('seat maps accept only known seat states', async () => {
  const map = (status) => ({ layoutCode: 'COACH_45_V1', decks: 1, rows: 1, columns: 1,
    seats: [{ code: 'A01', deck: 0, row: 0, column: 0, status }] });
  await mocked(json(200, map('UNAVAILABLE')), async () => {
    assert.equal((await transportApi.seatMap('d1')).seats[0].status, 'UNAVAILABLE');
  });
  await mocked(json(200, map('RESERVED_BY_X')), async () => {
    await assert.rejects(transportApi.seatMap('d1'), e => e.code === 'INVALID_RESPONSE');
  });
});

test('server conflict codes map to Vietnamese messages', async () => {
  await mocked(json(409, { status: 409, error: 'ROUTE_INACTIVE', message: 'x' }), async () => {
    await assert.rejects(
      transportApi.operator.createDeparture('t', { routeId: 'r1', vehicleId: 'v1', departureAt: 'a', arrivalAt: 'b', seatPrice: 1 }),
      e => e.code === 'CONFLICT' && e.status === 409 && e.message.includes('tạm ẩn'));
  });
  await mocked(json(409, { status: 409, error: 'SOMETHING_NEW' }), async () => {
    await assert.rejects(transportApi.operator.routes('t'), e => e.code === 'CONFLICT' && e.message.includes('tải lại'));
  });
});

test('operator calls send the bearer token and field errors name the field', async () => {
  let auth;
  await mocked(async (url, init) => {
    auth = init.headers.Authorization;
    return json(400, { status: 400, error: 'VALIDATION', fields: { minGroupSize: 'bad' } })();
  }, async () => {
    await assert.rejects(transportApi.operator.vehicles('secret-token'), e => e.code === 'VALIDATION' && e.field === 'minGroupSize');
  });
  assert.equal(auth, 'Bearer secret-token');
});

test('network failures and empty error bodies are typed', async () => {
  await mocked(async () => { throw new TypeError('fetch failed'); }, async () => {
    await assert.rejects(tourApi.tour('x'), e => e.code === 'NETWORK');
  });
  await mocked(async () => new Response('', { status: 404 }), async () => {
    await assert.rejects(tourApi.tour('x'), e => e.code === 'NOT_FOUND' && e.status === 404);
  });
});

test('query drops empty values and formatVnd uses the Vietnamese grouping', () => {
  assert.equal(query({ a: 'x', b: '', c: null, d: undefined, e: 0 }), '?a=x&e=0');
  assert.equal(query({}), '');
  assert.equal(formatVnd(1200000), '1.200.000 ₫');
});
