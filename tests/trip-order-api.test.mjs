import test from 'node:test';
import assert from 'node:assert/strict';
import { tripApi } from '../lib/api/trips.ts';
import { orderApi, newIdempotencyKey } from '../lib/api/orders.ts';
import { TravelApiError } from '../lib/api/travel-request.ts';

async function mocked(fetcher, run) {
  const previous = globalThis.fetch;
  globalThis.fetch = fetcher;
  try { await run(); } finally { globalThis.fetch = previous; }
}

const json = (status, body) => async () => new Response(body === undefined ? '' : JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
});

const T = '2027-01-01T00:00:00Z';

const busItem = (overrides = {}) => ({
  id: 'i1', dayId: 'd1', type: 'BUS_DEPARTURE', sortOrder: 0, title: null, note: null, required: true,
  selection: { departureId: 'dep1', seatCodes: ['A01', 'A02'] },
  display: { operatorName: 'Nhà xe A', originCityName: 'Hà Nội', destinationCityName: 'Sa Pa',
    departureAt: '2027-01-10T15:00:00Z', arrivalAt: '2027-01-10T21:00:00Z', seatPrice: 300000 },
  activeOrderId: null, version: 0, createdAt: T, updatedAt: T, ...overrides,
});

const trip = (items = [busItem()]) => ({
  id: 't1', title: 'Sa Pa', destination: 'Lào Cai', startDate: '2027-01-10', endDate: '2027-01-13',
  dayCount: 4, itemCount: items.length, sellableItemCount: items.length, createdAt: T, updatedAt: T, version: 1,
  days: [{ id: 'd1', dayIndex: 0, date: '2027-01-10', items }],
});

const hotelLeg = (overrides = {}) => ({
  id: 'l1', type: 'HOTEL', state: 'HELD', required: true, tripItemId: 'i2', replacesLegId: null, replacedByLegId: null,
  selection: { hotelId: 'h1', roomTypeId: 'r1', checkInDate: '2027-01-10', checkOutDate: '2027-01-13', quantity: 1, adults: 2, children: 0 },
  display: { hotelName: 'Khách sạn A', roomTypeName: 'Deluxe', cityName: 'Sa Pa', imageUrl: null },
  unitPrice: 1000000, totalPrice: 3000000, holdExpiresAt: '2027-01-01T00:15:00Z', policyCode: 'HOTEL_STANDARD', policyVersion: 1,
  failureCode: null, cancelInitiator: null, cancelReason: null,
  allocation: { grossAmount: 3000000, discountAmount: 60000, netAmount: 2940000, refundedAmount: 0, pointsAllocated: 600 },
  pendingAction: null, serviceStartsAt: null, serviceEndsAt: null, completedAt: null, ...overrides,
});

const order = (overrides = {}) => ({
  id: 'o1', tripId: 't1', title: 'Sa Pa', state: 'AWAITING_PAYMENT', currency: 'VND',
  grossAmount: 3000000, discountAmount: 60000, netAmount: 2940000, refundedAmount: 0,
  points: { points: 600, discountAmount: 60000, state: 'HELD' }, expiresAt: '2027-01-01T00:13:00Z',
  replacementsUsed: 0, replacementsRemaining: 2, needsReview: false,
  contact: { fullName: 'Nguyễn Văn A', email: 'a@example.com', phone: '0900000000' },
  paidAt: null, createdAt: T, updatedAt: T, legs: [hotelLeg()], payments: [], refunds: [],
  transitions: [{ entity: 'ORDER', legId: null, fromState: 'HOLDING', toState: 'AWAITING_PAYMENT', reason: 'ALL_HELD', occurredAt: T }],
  ...overrides,
});

test('trip detail is accepted and sellable items must carry a required flag', async () => {
  await mocked(json(200, trip()), async () => {
    assert.equal((await tripApi.get('tok', 't1')).days[0].items[0].selection.seatCodes.length, 2);
  });
  await mocked(json(200, trip([busItem({ required: null })])), async () => {
    await assert.rejects(tripApi.get('tok', 't1'), e => e instanceof TravelApiError && e.code === 'INVALID_RESPONSE');
  });
  await mocked(json(200, trip([busItem({ type: 'PLACE', required: null })])), async () => {
    await assert.rejects(tripApi.get('tok', 't1'), e => e.code === 'INVALID_RESPONSE');
  });
});

test('deleting a trip accepts an empty 204 and sends the bearer token', async () => {
  let seen;
  await mocked(async (url, init) => { seen = { url: String(url), method: init.method, auth: init.headers.Authorization };
    return new Response(null, { status: 204 }); }, async () => {
    await tripApi.remove('tok', 't1');
  });
  assert.match(seen.url, /\/api\/trips\/t1$/);
  assert.equal(seen.method, 'DELETE');
  assert.equal(seen.auth, 'Bearer tok');
});

test('trip validation errors keep the server code and a Vietnamese message', async () => {
  await mocked(json(400, { status: 400, error: 'ITEM_OUTSIDE_TRIP_DATES', message: 'x' }), async () => {
    await assert.rejects(tripApi.addItem('tok', 't1', 'd1', { type: 'NOTE', note: 'x', selection: {} }),
      e => e.code === 'VALIDATION' && e.serverCode === 'ITEM_OUTSIDE_TRIP_DATES' && e.message.includes('ngoài khoảng ngày'));
  });
});

test('checkout sends the idempotency key and validates the order', async () => {
  let seen;
  await mocked(async (url, init) => {
    seen = { url: String(url), key: init.headers['Idempotency-Key'], body: JSON.parse(init.body) };
    return json(201, order({ state: 'HOLDING', expiresAt: null }))();
  }, async () => {
    const created = await orderApi.checkout('tok', { tripId: 't1', itemIds: ['i2'],
      contact: { fullName: 'A', email: 'a@example.com', phone: '0900000000' } }, 'key-12345678');
    assert.equal(created.state, 'HOLDING');
  });
  assert.match(seen.url, /\/api\/orders$/);
  assert.equal(seen.key, 'key-12345678');
  assert.deepEqual(seen.body.itemIds, ['i2']);
  assert.match(newIdempotencyKey(), /^[0-9a-f-]{36}$/);
});

test('orders with unknown states or broken money invariants are rejected', async () => {
  await mocked(json(200, order({ state: 'SHIPPED' })), async () => {
    await assert.rejects(orderApi.get('tok', 'o1'), e => e.code === 'INVALID_RESPONSE');
  });
  await mocked(json(200, order({ netAmount: 3000000 })), async () => {
    await assert.rejects(orderApi.get('tok', 'o1'), e => e.code === 'INVALID_RESPONSE');
  });
  const overRefunded = hotelLeg({ allocation: { grossAmount: 100, discountAmount: 0, netAmount: 100, refundedAmount: 101, pointsAllocated: 0 } });
  await mocked(json(200, order({ legs: [overRefunded] })), async () => {
    await assert.rejects(orderApi.get('tok', 'o1'), e => e.code === 'INVALID_RESPONSE');
  });
  await mocked(json(200, order({ legs: [hotelLeg({ state: 'HOLD_FAILED', failureCode: 'SOLD_OUT' })] })), async () => {
    await assert.rejects(orderApi.get('tok', 'o1'), e => e.code === 'INVALID_RESPONSE');
  });
});

test('a leg whose selection does not match its type is rejected', async () => {
  await mocked(json(200, order({ legs: [hotelLeg({ type: 'BUS' })] })), async () => {
    await assert.rejects(orderApi.get('tok', 'o1'), e => e.code === 'INVALID_RESPONSE');
  });
});

test('replacement limit conflicts expose the server code', async () => {
  await mocked(json(409, { status: 409, error: 'REPLACEMENT_LIMIT_REACHED', message: 'x' }), async () => {
    await assert.rejects(orderApi.replaceLeg('tok', 'o1', 'l1', { selection: { departureId: 'x', slots: 1 } }),
      e => e.code === 'CONFLICT' && e.serverCode === 'REPLACEMENT_LIMIT_REACHED' && e.message.includes('2 lần'));
  });
});

test('VNPay start requires an https URL and the return call sends no token', async () => {
  await mocked(json(201, { paymentId: 'p1', paymentUrl: 'javascript:alert(1)', amount: 2940000, expiresAt: T }), async () => {
    await assert.rejects(orderApi.startVnPay('tok', 'o1'), e => e.code === 'INVALID_RESPONSE');
  });
  let seen;
  await mocked(async (url, init) => {
    seen = { url: String(url), auth: init.headers.Authorization };
    return json(200, { orderId: 'o1', paymentId: 'p1', outcome: 'SUCCEEDED', orderState: 'PAID' })();
  }, async () => {
    assert.equal((await orderApi.vnpayReturn('vnp_TxnRef=abc&vnp_ResponseCode=00')).outcome, 'SUCCEEDED');
  });
  assert.match(seen.url, /\/api\/orders\/payments\/vnpay\/return\?vnp_TxnRef=abc&vnp_ResponseCode=00$/);
  assert.equal(seen.auth, undefined);
});

test('refund quotes never promise more than the remaining net allocation', async () => {
  const quote = (refundableAmount) => ({ orderId: 'o1', currency: 'VND', quotedAt: T, totalRefundable: refundableAmount,
    legs: [{ legId: 'l1', type: 'TOUR', netAmount: 784000, alreadyRefunded: 0, providerRefundable: 800000,
      refundableAmount, pointsToReturn: 160, policyCode: 'TOUR_FLEX', policyVersion: 1, cancellable: true, reason: null }] });
  await mocked(json(200, quote(784000)), async () => {
    assert.equal((await orderApi.legRefundQuote('tok', 'o1', 'l1')).totalRefundable, 784000);
  });
  await mocked(json(200, quote(800000)), async () => {
    await assert.rejects(orderApi.refundQuote('tok', 'o1'), e => e.code === 'INVALID_RESPONSE');
  });
});

test('admin refund queue items are validated', async () => {
  const item = (state) => ({ requestId: 'q1', refundId: 'r1', orderId: 'o1', legId: null, ownerUserId: 'u1', amount: 100,
    currency: 'VND', reason: 'LATE_PAYMENT', state, refundState: 'REQUESTED', externalRef: null, failureReason: null,
    payment: { paymentId: 'p1', paidAt: T, amount: 100, providerTransactionNo: '123' }, createdAt: T, decidedAt: null, decidedBy: null });
  let url;
  await mocked(async (u) => { url = String(u); return json(200, { items: [item('PENDING')], page: 0, size: 20, totalItems: 1 })(); }, async () => {
    assert.equal((await orderApi.admin.refunds('tok')).items[0].reason, 'LATE_PAYMENT');
  });
  assert.match(url, /\/api\/admin\/orders\/refunds\?state=PENDING&page=0&size=20$/);
  await mocked(json(200, item('APPROVED')), async () => {
    await assert.rejects(orderApi.admin.markRefundSucceeded('tok', 'q1', 'FT123'), e => e.code === 'INVALID_RESPONSE');
  });
});

test('admin attention accepts the T7d reasons and rejects unknown ones', async () => {
  const row = (reasons) => ({ orderId: 'o1', ownerUserId: 'u1', title: 'Sa Pa', state: 'CONFIRMED', reasons,
    reviewReason: null, netAmount: 100, refundedAmount: 0, openRefundAmount: 0, updatedAt: T });
  const page = (reasons) => json(200, { items: [row(reasons)], page: 0, size: 20, totalItems: 1 });
  await mocked(page(['GUEST_CANCEL_STUCK', 'PROVIDER_CANCELLED_WHILE_CONFIRMING', 'LOYALTY_REVIEW_REQUIRED']), async () => {
    assert.equal((await orderApi.admin.attention('tok')).items[0].reasons.length, 3);
  });
  await mocked(page(['SOMETHING_NEW']), async () => {
    await assert.rejects(orderApi.admin.attention('tok'), e => e.code === 'INVALID_RESPONSE');
  });
});

test('admin refund items accept an optional execution number', async () => {
  const item = (extra) => ({ requestId: 'q1', refundId: 'r1', orderId: 'o1', legId: null, ownerUserId: 'u1', amount: 100,
    currency: 'VND', reason: 'GUEST_CANCEL', state: 'FAILED', refundState: 'FAILED', externalRef: null, failureReason: 'x',
    payment: { paymentId: 'p1', paidAt: T, amount: 100, providerTransactionNo: null }, createdAt: T, decidedAt: T, decidedBy: 'a1',
    ...extra });
  await mocked(json(200, item({ executionNo: 2 })), async () => {
    assert.equal((await orderApi.admin.markRefundFailed('tok', 'q1', 'x')).executionNo, 2);
  });
  await mocked(json(200, item({})), async () => {
    assert.equal((await orderApi.admin.markRefundFailed('tok', 'q1', 'x')).executionNo, undefined);
  });
  await mocked(json(200, item({ executionNo: 0 })), async () => {
    await assert.rejects(orderApi.admin.markRefundFailed('tok', 'q1', 'x'), e => e.code === 'INVALID_RESPONSE');
  });
});

test('admin resolves a payment under review', async () => {
  const body = { orderId: 'o1', paymentId: 'p1', resolution: 'REFUND', note: 'duplicate capture', refundId: 'r9',
    resolvedAt: T, resolvedBy: 'a1', paymentState: 'SUCCEEDED', late: true, orderState: 'AWAITING_PAYMENT', reviewCleared: true };
  let url; let sent;
  await mocked(async (u, init) => { url = String(u); sent = JSON.parse(init.body); return json(200, body)(); }, async () => {
    const result = await orderApi.admin.resolvePayment('tok', 'o1', 'p1', { resolution: 'REFUND', note: 'duplicate capture' });
    assert.equal(result.refundId, 'r9');
  });
  assert.match(url, /\/api\/admin\/orders\/o1\/payments\/p1\/resolve$/);
  assert.deepEqual(sent, { resolution: 'REFUND', note: 'duplicate capture' });
  await mocked(json(200, { ...body, resolution: 'DISMISS' }), async () => {
    await assert.rejects(orderApi.admin.resolvePayment('tok', 'o1', 'p1', { resolution: 'REFUND', note: 'x' }),
      e => e.code === 'INVALID_RESPONSE');
  });
  await mocked(json(409, { status: 409, error: 'PAYMENT_ALREADY_RESOLVED', message: 'x' }), async () => {
    await assert.rejects(orderApi.admin.resolvePayment('tok', 'o1', 'p1', { resolution: 'CONFIRM_PAID', note: 'x' }),
      e => e.status === 409 && e.serverCode === 'PAYMENT_ALREADY_RESOLVED');
  });
});

test('admin re-executes a failed refund', async () => {
  const body = { refundId: 'r1', orderId: 'o1', legId: 'l1', amount: 100, currency: 'VND', reason: 'GUEST_CANCEL',
    state: 'REQUESTED', executionNo: 2, previousFailure: 'bank rejected', reexecutedAt: T, reexecutedBy: 'a1', reviewCleared: false };
  let url; let sent;
  await mocked(async (u, init) => { url = String(u); sent = JSON.parse(init.body); return json(200, body)(); }, async () => {
    assert.equal((await orderApi.admin.reexecuteRefund('tok', 'o1', 'r1', 1)).executionNo, 2);
  });
  assert.match(url, /\/api\/admin\/orders\/o1\/refunds\/r1\/re-execute$/);
  assert.deepEqual(sent, { executionNo: 1 });
  await mocked(json(200, { ...body, executionNo: 0 }), async () => {
    await assert.rejects(orderApi.admin.reexecuteRefund('tok', 'o1', 'r1', 1), e => e.code === 'INVALID_RESPONSE');
  });
});

test('admin re-drives loyalty commands', async () => {
  const command = (kind) => ({ commandId: 'c1', kind, legId: null, refundId: 'r1', points: 120, attempts: 0, lastError: null });
  let url;
  await mocked(async (u) => { url = String(u); return json(200, { orderId: 'o1', commands: [command('RETURN')], reviewCleared: true })(); },
    async () => {
      assert.equal((await orderApi.admin.redriveLoyalty('tok', 'o1')).commands[0].kind, 'RETURN');
    });
  assert.match(url, /\/api\/admin\/orders\/o1\/loyalty\/redrive$/);
  await mocked(json(200, { orderId: 'o1', commands: [command('BURN')], reviewCleared: true }), async () => {
    await assert.rejects(orderApi.admin.redriveLoyalty('tok', 'o1'), e => e.code === 'INVALID_RESPONSE');
  });
});

test('admin acknowledges attention causes without another action', async () => {
  const body = { orderId: 'o1', acknowledged: ['GUEST_CANCEL_STUCK'], legIds: ['l1'], note: 'provider called guest',
    acknowledgedAt: T, acknowledgedBy: 'a1', reviewCleared: true };
  let url; let sent;
  await mocked(async (u, init) => { url = String(u); sent = JSON.parse(init.body); return json(200, body)(); }, async () => {
    assert.deepEqual((await orderApi.admin.acknowledgeAttention('tok', 'o1', 'provider called guest')).legIds, ['l1']);
  });
  assert.match(url, /\/api\/admin\/orders\/o1\/attention\/acknowledge$/);
  assert.deepEqual(sent, { note: 'provider called guest' });
  await mocked(json(200, { ...body, acknowledged: ['REFUND_FAILED'] }), async () => {
    await assert.rejects(orderApi.admin.acknowledgeAttention('tok', 'o1', 'x'), e => e.code === 'INVALID_RESPONSE');
  });
  await mocked(json(409, { status: 409, error: 'NOTHING_TO_ACKNOWLEDGE', message: 'x' }), async () => {
    await assert.rejects(orderApi.admin.acknowledgeAttention('tok', 'o1', 'x'),
      e => e.status === 409 && e.serverCode === 'NOTHING_TO_ACKNOWLEDGE');
  });
});
