import test from 'node:test';
import assert from 'node:assert/strict';
import { itineraryApi } from '../lib/api/itineraries.ts';
import { parseConversation } from '../lib/api/agent.ts';
import { tripApi } from '../lib/api/trips.ts';
import { TravelApiError } from '../lib/api/travel-request.ts';
import {
  addPlace, clearDraft, createSaveAttempt, duration, exclude, hasViolations, include, loadDraft, moveStop, moveToDay, mustVisitOf, orderOf,
  photoCreditUrl, placeStop, previewDays, removeStop, storeDraft, toggleLock, tripInput,
} from '../lib/trips/itinerary.ts';
import { exportFileName, exportItinerary, exportTrip, toCalendar, toPdfDocument } from '../lib/trips/export.ts';
import { placeItem, searchedNights, timeOverlaps, timingRequest, timingResult } from '../lib/trips/saved.ts';
import { cityByName, distanceKm, hasStay, nearestCity, rankByDistance, startFrom, stayDates, stayItem, withStay } from '../lib/trips/stays.ts';

const stop = (placeId, overrides = {}) => ({
  placeId, kind: 'SIGHT', mealType: null, name: `Nơi ${placeId}`, category: 'HISTORICAL', theme: 'HISTORICAL', latitude: 11.9, longitude: 108.4,
  coverImageUrl: null, descriptionUrl: null, arrival: '09:00', start: '09:00', end: '10:00', travelMinutes: 7, travelKm: 2.1, waitMinutes: 0,
  freeMinutes: 0, hoursSource: 'RECORDED', travelEstimated: false, violations: [], ...overrides,
});
const lunch = stop('m', { kind: 'MEAL', mealType: 'LUNCH', category: 'RESTAURANT', theme: null, start: '11:30', end: '12:30' });
const day = (date, stops, overrides = {}) => ({
  date, startTime: '08:00', endTime: '18:00', travelMinutes: 20, waitMinutes: 0, returnTravelMinutes: 9, returnTravelEstimated: false, violations: [], stops, ...overrides,
});
const plan = (overrides = {}) => ({
  base: { latitude: 11.94, longitude: 108.45, label: 'Đà Lạt' }, startDate: '2027-01-10', endDate: '2027-01-11', pace: 'BALANCED',
  days: [day('2027-01-10', [stop('a'), lunch, stop('b')]), day('2027-01-11', [stop('c')])],
  totals: { sights: 3, travelMinutes: 40, waitMinutes: 0 }, unscheduled: [], warnings: [], timeLimited: false, ...overrides,
});
const request = (overrides = {}) => ({ base: { latitude: 11.94, longitude: 108.45, label: 'Đà Lạt' }, startDate: '2027-01-10', endDate: '2027-01-11', ...overrides });
const ids = days => days.map(d => d.stops.map(s => s.placeId));

async function replying(status, body, run) {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init, body: init.body ? JSON.parse(init.body) : null });
    return new Response(body === null ? '' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  };
  try { await run(calls); } finally { globalThis.fetch = previous; }
}
const failure = async (status, body, call) => {
  let caught;
  await replying(status, body, async () => { await assert.rejects(call, e => { caught = e; return e instanceof TravelApiError; }); });
  return caught;
};

test('plan sends the request with the bearer token and accepts the contract shape', async () => {
  await replying(200, plan(), async calls => {
    assert.equal((await itineraryApi.plan('tok', request())).days.length, 2);
    assert.match(calls[0].url, /\/api\/agent\/itineraries\/plan$/);
    assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
    assert.deepEqual(calls[0].body, request());
  });
});

test('evaluate sends the edited order and keeps violations', async () => {
  const violated = plan({ days: [day('2027-01-10', [stop('b', { violations: ['CLOSED'] })], { violations: ['DAY_END_EXCEEDED'] }), day('2027-01-11', [])] });
  await replying(200, violated, async calls => {
    const result = await itineraryApi.evaluate('tok', request(), [{ date: '2027-01-10', stops: [{ placeId: 'b', kind: 'SIGHT' }] }, { date: '2027-01-11', stops: [] }]);
    assert.equal(hasViolations(result), true);
    assert.deepEqual(ids(calls[0].body.days), [['b'], []]);
  });
  assert.equal(hasViolations(plan()), false);
});

test('a malformed itinerary is rejected instead of rendered', async () => {
  for (const broken of [
    plan({ days: [day('2027-01-10', [stop('a', { start: '9h' })])] }), plan({ days: [] }), plan({ days: [day('2027-01-10', [stop('a', { hoursSource: 'GUESSED' })])] }),
    plan({ unscheduled: [{ placeId: 'x', name: 'X', reason: 'OTHER' }] }), plan({ timeLimited: undefined }),
  ]) assert.equal((await failure(200, broken, () => itineraryApi.plan('tok', request()))).code, 'INVALID_RESPONSE');
});

test('planner errors are explained from the agent envelope', async () => {
  const none = await failure(422, { code: 'NO_CANDIDATES', message: 'x', retryable: false }, () => itineraryApi.plan('tok', request()));
  assert.equal(none.serverCode, 'NO_CANDIDATES');
  assert.match(none.message, /Chưa có điểm tham quan/);
  assert.match((await failure(503, { code: 'PLANNER_BUSY', message: 'x', retryable: true }, () => itineraryApi.plan('tok', request()))).message, /cùng lúc/);
  assert.equal((await failure(429, null, () => itineraryApi.plan('tok', request()))).code, 'RATE_LIMITED');
  const expired = await failure(401, { code: 'UNAUTHORIZED', message: 'x', retryable: false }, () => itineraryApi.plan('tok', request()));
  assert.equal(expired.code, 'UNAUTHORIZED');
  assert.match(expired.message, /đăng nhập/);
});

test('moving a stop keeps the other days and stops at the edges', () => {
  const order = orderOf(plan());
  assert.deepEqual(ids(moveStop(order, 'b', -1)), [['a', 'b', 'm'], ['c']]);
  assert.deepEqual(ids(moveStop(order, 'a', -1)), ids(order));
  assert.deepEqual(ids(moveStop(order, 'b', 1)), ids(order));
  assert.deepEqual(ids(moveStop(order, 'missing', 1)), ids(order));
  assert.deepEqual(ids(order), [['a', 'm', 'b'], ['c']]);
});

test('only a moved meal loses its lunch or dinner label', () => {
  const order = orderOf(plan());
  assert.equal(order[0].stops[1].mealType, 'LUNCH');
  assert.equal(moveStop(order, 'b', -1)[0].stops[2].mealType, 'LUNCH');
  assert.equal('mealType' in moveStop(order, 'm', 1)[0].stops[2], false);
  assert.equal('mealType' in moveToDay(order, 'm', '2027-01-11')[1].stops[1], false);
});

test('moving to a day, removing and adding never duplicate a place', () => {
  const order = orderOf(plan());
  assert.deepEqual(ids(moveToDay(order, 'a', '2027-01-11')), [['m', 'b'], ['c', 'a']]);
  assert.deepEqual(ids(moveToDay(order, 'a', '2030-01-01')), ids(order));
  assert.deepEqual(ids(removeStop(order, 'c')), [['a', 'm', 'b'], []]);
  assert.equal(addPlace(order, '2027-01-11', { id: 'a', category: 'HISTORICAL' }), order);
  const added = addPlace(order, '2027-01-11', { id: 'n', category: 'CAFE' });
  assert.deepEqual(added[1].stops.at(-1), { placeId: 'n', kind: 'MEAL' });
  assert.equal(addPlace(order, '2027-01-11', { id: 'n', category: 'ATTRACTION' })[1].stops.at(-1).kind, 'SIGHT');
});

test('locks and removals carry over to the next plan and never contradict each other', () => {
  let next = toggleLock(request({ mustVisitPlaceIds: ['a'] }), 'a');
  assert.deepEqual(next.lockedPlaceIds, ['a']);
  next = exclude(next, 'a');
  assert.deepEqual([next.lockedPlaceIds, next.mustVisitPlaceIds, next.excludedPlaceIds], [[], [], ['a']]);
  next = include(next, { id: 'a', category: 'HISTORICAL' });
  assert.deepEqual([next.lockedPlaceIds, next.excludedPlaceIds], [['a'], []]);
  assert.deepEqual(toggleLock(next, 'a').lockedPlaceIds, []);
  assert.deepEqual(include(request(), { id: 'm', category: 'RESTAURANT' }).lockedPlaceIds, undefined);
  const full = request({ lockedPlaceIds: Array.from({ length: 30 }, (_, i) => `p${i}`) });
  assert.equal(toggleLock(full, 'extra'), full);
});

test('must-visit places keep their names whether or not they were scheduled', () => {
  const draft = { request: request({ mustVisitPlaceIds: ['a', 'z'] }), plan: plan({ unscheduled: [{ placeId: 'z', name: 'Nơi Z', reason: 'TOO_FAR' }] }) };
  assert.deepEqual(mustVisitOf(draft), [{ id: 'a', name: 'Nơi a' }, { id: 'z', name: 'Nơi Z' }]);
});

test('saving reuses the request id until the content changes', async () => {
  let next = 0;
  const attempt = createSaveAttempt(() => `id-${++next}`);
  const input = tripInput(plan(), 'Đà Lạt 2 ngày', 'Đà Lạt');
  assert.deepEqual(input.days[0].items[1], { placeId: 'm', plannedStart: '11:30', plannedEnd: '12:30' });
  assert.equal(attempt(input).requestId, 'id-1');
  assert.equal(attempt(tripInput(plan(), 'Đà Lạt 2 ngày', 'Đà Lạt')).requestId, 'id-1');
  assert.equal(attempt({ ...input, title: 'Khác' }).requestId, 'id-2');
  const saved = { id: 't1', title: 'Đà Lạt', destination: 'Đà Lạt', startDate: '2027-01-10', endDate: '2027-01-11', dayCount: 2, itemCount: 0, sellableItemCount: 0,
    createdAt: 'x', updatedAt: 'x', version: 0, days: [] };
  await replying(200, saved, async calls => {
    await tripApi.createFromItinerary('tok', attempt(input));
    assert.match(calls[0].url, /\/api\/trips\/from-itinerary$/);
    assert.equal(calls[0].body.requestId, 'id-3');
  });
});

test('a stop whose time runs past midnight is saved without times', () => {
  const late = plan({ days: [day('2027-01-10', [stop('a', { start: '23:30', end: '00:30' })])] });
  assert.deepEqual(tripInput(late, 'x', 'x').days[0].items, [{ placeId: 'a' }]);
});

test('a stored draft opens only for the account that made it', () => {
  const values = new Map();
  const storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  const draft = { request: request(), plan: plan() };
  assert.equal(storeDraft(storage, 'u1', draft), true);
  assert.deepEqual(loadDraft(storage, 'u1'), draft);
  assert.equal(loadDraft(storage, 'u2'), null);
  assert.equal(values.size, 0);
  storeDraft(storage, 'u1', { request: request(), plan: { days: 'x' } });
  assert.equal(loadDraft(storage, 'u1'), null);
  storeDraft(storage, 'u1', draft);
  clearDraft(storage);
  assert.equal(loadDraft(storage, 'u1'), null);
  assert.equal(storeDraft(null, 'u1', draft), false);
  assert.equal(loadDraft({ getItem() { throw new Error('blocked'); } }, 'u1'), null);
});

test('photo credits point to the Commons page and unknown hosts get none', () => {
  assert.equal(photoCreditUrl('https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Da_Lat.jpg/800px-Da_Lat.jpg'), 'https://commons.wikimedia.org/wiki/File:Da_Lat.jpg');
  assert.equal(photoCreditUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab/Da_Lat.jpg'), 'https://commons.wikimedia.org/wiki/File:Da_Lat.jpg');
  assert.equal(photoCreditUrl('https://example.com/a.jpg'), null);
  assert.equal(photoCreditUrl(null), null);
  assert.deepEqual([duration(45), duration(60), duration(95)], ['45 phút', '1 giờ', '1 giờ 35 phút']);
});

test('the chat accepts a valid draft and drops a malformed or absent one', () => {
  const view = extra => parseConversation({
    conversationId: 'a'.repeat(22), revision: 1, status: 'ITINERARY', outcome: null, message: 'x', criteria: {}, missingCriteria: [], pendingClarification: null,
    pendingConfirmation: null, selection: null, results: [], requiredActions: [], disclosures: [], errors: [], ingressGeneration: null, ...extra,
  });
  assert.deepEqual(view({ itinerary: { request: request(), plan: plan(), internal: 'x' } }).itinerary, { request: request(), plan: plan() });
  assert.equal(view({ itinerary: { request: request(), plan: plan({ days: [] }) } }).itinerary, null);
  assert.equal(view({}).itinerary, null);
});

const D1 = '2027-01-10';
const D2 = '2027-01-11';
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
const stay = (overrides = {}) => ({
  hotelId: 'h1', hotelName: 'Đồi Thông', roomTypeId: 'r1', roomTypeName: 'Phòng đôi', checkIn: D1, checkOut: D2, rooms: 1, adults: 2, children: 0,
  totalPerNight: 900000, previousBase: { latitude: 11.94, longitude: 108.45, label: 'Đà Lạt' }, ...overrides,
});

test('a dropped stop lands at the given position of any day', () => {
  const order = orderOf(plan());
  assert.deepEqual(ids(placeStop(order, 'b', D1, 0)), [['b', 'a', 'm'], ['c']]);
  assert.deepEqual(ids(placeStop(order, 'a', D1, 2)), [['m', 'b', 'a'], ['c']]);
  assert.deepEqual(ids(placeStop(order, 'a', D2, 0)), [['m', 'b'], ['a', 'c']]);
  assert.deepEqual(ids(placeStop(order, 'c', D1, 1)), [['a', 'c', 'm', 'b'], []]);
  assert.deepEqual(ids(placeStop(placeStop(order, 'c', D1, 0), 'b', D2, 0)), [['c', 'a', 'm'], ['b']]);
  assert.equal(placeStop(order, 'm', D2, 1)[1].stops[1].mealType, undefined);
  assert.equal(order[0].stops.length, 3);
});

test('a drop that changes nothing returns the same order', () => {
  const order = orderOf(plan());
  assert.equal(placeStop(order, 'm', D1, 1), order);
  assert.equal(placeStop(order, 'zz', D1, 0), order);
  assert.equal(placeStop(order, 'a', '2027-02-01', 0), order);
});

test('the preview shows the new order with the old stop facts', () => {
  const shown = previewDays(plan(), placeStop(orderOf(plan()), 'c', D1, 0));
  assert.deepEqual(ids(shown), [['c', 'a', 'm', 'b'], []]);
  assert.equal(shown[0].stops[0].name, 'Nơi c');
});

test('the nearest city is found and a far one is refused', () => {
  const dalat = { id: 'dl', latitude: 11.9404, longitude: 108.4583 };
  const cities = [{ id: 'hn', latitude: 21.0285, longitude: 105.8542 }, { id: 'x', latitude: null, longitude: null }, dalat];
  assert.equal(nearestCity(cities, { latitude: 11.9, longitude: 108.43 }), dalat);
  assert.equal(nearestCity(cities, { latitude: 16.05, longitude: 108.2 }), null);
  assert.equal(nearestCity([], { latitude: 0, longitude: 0 }), null);
  assert.ok(Math.abs(distanceKm(dalat, cities[0]) - 1048) < 15);
});

test('a one-day itinerary gets one night', () => {
  assert.deepEqual(stayDates({ startDate: D1, endDate: D1 }), { checkIn: D1, checkOut: D2, nights: 1 });
  assert.deepEqual(stayDates({ startDate: '2027-01-30', endDate: '2027-02-02' }), { checkIn: '2027-01-30', checkOut: '2027-02-02', nights: 3 });
});

test('hotels near the stops come first and unknown positions last', () => {
  const hotel = (id, latitude, longitude) => ({ id, address: { latitude, longitude } });
  const ranked = rankByDistance([hotel('none', null, null), hotel('far', 12.2, 108.8), hotel('near', 11.91, 108.41), { id: 'bare' }], plan().days.flatMap(d => d.stops));
  assert.deepEqual(ranked.map(r => r.hotel.id), ['near', 'far', 'none', 'bare']);
  assert.equal(ranked[2].averageKm, null);
  assert.equal(rankByDistance([hotel('a', 1, 1)], [])[0].averageKm, null);
});

test('a stay is kept for its dates and start point, and dropping it restores the old start point', () => {
  const chosen = startFrom(request(), { latitude: 11.93, longitude: 108.44 });
  assert.deepEqual(chosen.base, { latitude: 11.93, longitude: 108.44, label: 'Đà Lạt' });
  const draft = { request: chosen, plan: plan(), stay: stay() };
  assert.deepEqual(withStay(draft, { ...chosen, pace: 'PACKED' }).stay, stay());
  const moved = withStay(draft, { ...chosen, endDate: '2027-01-12' });
  assert.equal(moved.stay, undefined);
  assert.deepEqual(moved.request.base, stay().previousBase);
  const elsewhere = request({ base: { latitude: 16, longitude: 108, label: 'Đà Nẵng' } });
  assert.deepEqual(withStay(draft, elsewhere), { request: elsewhere });
  assert.deepEqual(withStay(null, elsewhere), { request: elsewhere });
});

test('a stored draft keeps a valid stay and a broken one is refused', () => {
  const storage = memory();
  storeDraft(storage, 'u1', { request: request(), plan: plan(), stay: stay() });
  assert.deepEqual(loadDraft(storage, 'u1').stay, stay());
  storeDraft(storage, 'u1', { request: request(), plan: plan(), stay: stay({ checkOut: D1 }) });
  assert.equal(loadDraft(storage, 'u1'), null);
});

test('the stay becomes a trip item once', () => {
  assert.deepEqual(stayItem(stay()), { type: 'HOTEL_STAY', required: true,
    selection: { hotelId: 'h1', roomTypeId: 'r1', checkInDate: D1, checkOutDate: D2, quantity: 1, adults: 2, children: 0 } });
  const trip = items => ({ days: [{ items }] });
  assert.equal(hasStay(trip([{ type: 'PLACE', selection: { placeId: 'a' } }]), stay()), false);
  assert.equal(hasStay(trip([stayItem(stay())]), stay()), true);
});

const lines = ics => ics.replace(/\r\n /g, '').split('\r\n');

test('the calendar has one event per stop in UTC and an all-day stay', () => {
  const ics = toCalendar(exportItinerary(plan(), 'Đà Lạt; 2 ngày', 'Đà Lạt', stay()), new Date('2026-12-23T01:02:03.456Z'));
  const all = lines(ics);
  assert.equal(all.filter(l => l === 'BEGIN:VEVENT').length, 5);
  assert.equal(all.filter(l => l === 'END:VEVENT').length, 5);
  assert.ok(all.includes('X-WR-CALNAME:Đà Lạt\\; 2 ngày'));
  assert.ok(all.includes('DTSTART:20270110T020000Z') && all.includes('DTEND:20270110T030000Z'));
  assert.ok(all.includes('DTSTART;VALUE=DATE:20270110') && all.includes('DTEND;VALUE=DATE:20270112'));
  assert.ok(all.includes('DTSTAMP:20261223T010203Z'));
  assert.ok(all.includes('GEO:11.900000;108.400000'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
});

test('text in the calendar cannot start a new property', () => {
  const nasty = plan({ days: [day(D1, [stop('a', { name: 'Quán A, B\nBEGIN:VEVENT\\' })]), day(D2, [])] });
  const all = lines(toCalendar(exportItinerary(nasty, 'T', 'Đ'), new Date(0)));
  assert.equal(all.filter(l => l === 'BEGIN:VEVENT').length, 1);
  assert.ok(all.includes('SUMMARY:Quán A\\, B\\nBEGIN:VEVENT\\\\'));
});

test('a stop without a usable time becomes an all-day event', () => {
  const late = plan({ days: [day(D1, [stop('a', { start: '23:59', end: '23:59', violations: ['CLOSED'] })]), day(D2, [])] });
  const [entry] = exportItinerary(late, 'T', 'Đ').days[0].entries;
  assert.equal(entry.start, null);
  assert.ok(entry.notes.some(note => note.includes('đóng cửa')));
});

test('estimated hours are marked in the file and explained', () => {
  const guessed = plan({ days: [day(D1, [stop('a', { hoursSource: 'ASSUMED', travelEstimated: true })]), day(D2, [])] });
  const result = exportItinerary(guessed, 'T', 'Đ');
  assert.match(result.days[0].entries[0].notes[0], /giờ mở cửa ước tính/);
  assert.match(result.days[0].entries[0].notes[1], /ước tính/);
  assert.equal(result.remarks.length, 2);
  assert.equal(exportItinerary(plan(), 'T', 'Đ').remarks.length, 1);
});

test('a saved trip exports every item type and leaves notes out of the calendar', () => {
  const item = (id, type, rest) => ({ id, type, title: null, note: null, ...rest });
  const trip = { title: 'Chuyến đi', destination: 'Đà Lạt', startDate: D1, endDate: D2, days: [{ date: D1, items: [
    item('p', 'PLACE', { display: { name: 'Dinh I', address: 'Đà Lạt' }, plannedStart: '09:00', plannedEnd: '10:00' }),
    item('n', 'NOTE', { note: 'Mang áo ấm' }),
    item('h', 'HOTEL_STAY', { display: { hotelName: 'Đồi Thông', roomTypeName: 'Phòng đôi', cityName: 'Đà Lạt' }, selection: stayItem(stay()).selection }),
    item('b', 'BUS_DEPARTURE', { display: { operatorName: null, originCityName: 'TP.HCM', destinationCityName: 'Đà Lạt', departureAt: '2027-01-10T15:00:00Z', arrivalAt: '2027-01-10T22:00:00Z' }, selection: { seatCodes: ['A1'] } }),
    item('t', 'TOUR_DEPARTURE', { display: { tourTitle: 'Săn mây', startDate: D2, durationDays: 1 }, selection: { slots: 2 } }),
  ] }, { date: D2, items: [] }] };
  const result = exportTrip(trip);
  const bus = result.days[0].entries[3];
  assert.deepEqual([bus.date, bus.start, bus.endDate, bus.end], [D1, '22:00', D2, '05:00']);
  const all = lines(toCalendar(result, new Date(0)));
  assert.equal(all.filter(l => l === 'BEGIN:VEVENT').length, 4);
  assert.ok(all.includes('DTSTART:20270110T150000Z') && all.includes('DTEND:20270110T220000Z'));
  assert.match(JSON.stringify(toPdfDocument(result)), /Mang áo ấm/);
});

test('file names are plain ASCII', () => {
  assert.equal(exportFileName('Đà Lạt: 2 ngày/đêm', 'pdf'), 'da-lat-2-ngay-dem.pdf');
  assert.equal(exportFileName('***', 'ics'), 'lich-trinh.ics');
});

const placeOf = (id, extra = {}) => ({ id, dayId: 'd1', type: 'PLACE', version: 3, title: null, selection: { placeId: `p-${id}` }, display: { name: id }, plannedStart: null, plannedEnd: null, ...extra });
const tripDays = () => [
  { id: 'd1', dayIndex: 0, date: D1, items: [placeOf('a'), { id: 'n', type: 'NOTE', dayId: 'd1' }, placeOf('b')] },
  { id: 'd2', dayIndex: 1, date: D2, items: [] },
];
const itemIds = days => days.map(d => d.items.map(i => i.id));

test('an item of a saved trip lands at the given position', () => {
  const days = tripDays();
  assert.deepEqual(itemIds(placeItem(days, 'b', 'd1', 0)), [['b', 'a', 'n'], []]);
  assert.deepEqual(itemIds(placeItem(days, 'a', 'd2', 0)), [['n', 'b'], ['a']]);
  assert.equal(placeItem(days, 'n', 'd1', 1), days);
  assert.equal(placeItem(days, 'zz', 'd1', 1), days);
  assert.deepEqual(itemIds(days), [['a', 'n', 'b'], []]);
});

test('only known places of the day are timed, restaurants as meals', () => {
  const known = new Map([['p-a', { id: 'p-a', category: 'HISTORICAL' }], ['p-b', { id: 'p-b', category: 'RESTAURANT' }]]);
  const base = { latitude: 1, longitude: 2, label: 'X' };
  const [first, second] = tripDays();
  assert.deepEqual(timingRequest(first, base, known), { request: { base, startDate: D1, endDate: D1 }, days: [{ date: D1, stops: [{ placeId: 'p-a', kind: 'SIGHT' }, { placeId: 'p-b', kind: 'MEAL' }] }] });
  assert.equal(timingRequest(first, base, new Map()), null);
  assert.equal(timingRequest(second, base, known), null);
});

test('new times are stored only where they changed and are a valid range', () => {
  const items = [placeOf('a', { plannedStart: '09:00', plannedEnd: '10:00' }), placeOf('b'), placeOf('c')];
  const timed = plan({ days: [day(D1, [stop('p-a'), stop('p-b', { start: '10:10', end: '11:00', violations: ['CLOSED'] }), stop('p-c', { start: '23:59', end: '23:59' })], { violations: ['DAY_END_EXCEEDED'] })] });
  const { updates, problems } = timingResult({ id: 'd1', date: D1, items }, timed);
  assert.deepEqual(updates, [{ itemId: 'b', update: { version: 3, plannedStart: '10:10', plannedEnd: '11:00' } }]);
  assert.equal(problems.length, 2);
  assert.match(problems[0], /^Nơi p-b: /);
});

test('rooms are searched for the only stay or else for the whole trip', () => {
  const trip = (items, endDate = D2) => ({ startDate: D1, endDate, days: [{ items }] });
  const one = { type: 'HOTEL_STAY', selection: { checkInDate: D2, checkOutDate: '2027-01-12' } };
  assert.deepEqual(searchedNights(trip([one]), D2), { checkIn: D2, checkOut: '2027-01-12' });
  assert.deepEqual(searchedNights(trip([one, one]), D2), { checkIn: D1, checkOut: D2 });
  assert.deepEqual(searchedNights(trip([], D1), D2), { checkIn: D1, checkOut: D2 });
});

test('a city is found inside a typed destination', () => {
  const cities = [{ name: 'Hà Nội' }, { name: 'Đà Lạt' }, { name: 'Huế' }];
  assert.equal(cityByName(cities, 'da lat, Lâm Đồng').name, 'Đà Lạt');
  assert.equal(cityByName(cities, 'Sa Pa'), null);
  assert.equal(cityByName(cities, 'Thuế'), null);
});

test('places whose typed times run into each other are named', () => {
  const at = (id, plannedStart, plannedEnd) => placeOf(id, { plannedStart, plannedEnd });
  const day = items => ({ id: 'd1', date: D1, items });
  assert.deepEqual(timeOverlaps(day([at('a', '09:15', '10:05'), placeOf('x'), at('b', '08:57', '10:27'), at('c', '10:27', '11:00')])), ['b bắt đầu trước khi a kết thúc']);
  assert.deepEqual(timeOverlaps(day([placeOf('a'), placeOf('b')])), []);
});
