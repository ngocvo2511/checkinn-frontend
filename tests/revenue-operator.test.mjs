import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';

const point = { periodStart: '2027-03-01', amount: 1000 };
const report = { vertical: 'BUS', operatorId: 'op', from: '2027-03-01', to: '2027-03-31', groupBy: 'MONTH', totalRevenue: 1000, totalCommission: 100,
  totalNetRevenue: 900, commissionRate: 0.1, soldUnits: 1, guestCancellations: 0, providerCancellations: 0, series: [point], listings: [] };

let current;
async function withAdapter(respond, run) {
  const originalAdapter = axios.defaults.adapter;
  const originalWindow = globalThis.window;
  const seen = [];
  current = config => {
    seen.push({ url: config.url, params: config.params, auth: config.headers.get('Authorization') });
    return respond(config);
  };
  axios.defaults.adapter = async config => {
    const { status = 200, data } = current(config);
    const response = { data, status, statusText: '', headers: {}, config };
    if (status >= 400) throw Object.assign(new Error('failed'), { config, response });
    return response;
  };
  globalThis.window = { localStorage: { getItem: key => key === 'token' ? 'synthetic-token' : null }, sessionStorage: { getItem: () => null } };
  try {
    const { revenueApi } = await import('../lib/api/revenue.ts');
    await run(revenueApi, seen);
  } finally {
    axios.defaults.adapter = originalAdapter;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
}

test('operator and admin helpers hit the contract paths with bearer and params', async () => {
  await withAdapter(config => ({ data: config.url.endsWith('/verticals') ? { verticals: [] } : report }), async (api, seen) => {
    await api.getOperatorRevenue('2027-03-01', '2027-03-31', 'MONTH');
    await api.getOperatorSummary('2027-03-01', '2027-03-31');
    await api.getAdminOperatorRevenue('op/1', 'TOUR', '2027-03-01', '2027-03-31', 'DAY');
    await api.getAdminVerticals('2027-03-01', '2027-03-31');
    assert.deepEqual(seen.map(s => s.url), [
      '/api/reports/operator/revenue', '/api/reports/operator/summary',
      '/api/reports/admin/operators/op%2F1/revenue', '/api/reports/admin/verticals']);
    assert.deepEqual(seen[0].params, { from: '2027-03-01', to: '2027-03-31', groupBy: 'MONTH' });
    assert.deepEqual(seen[2].params, { vertical: 'TOUR', from: '2027-03-01', to: '2027-03-31', groupBy: 'DAY' });
    assert.ok(seen.every(s => s.auth === 'Bearer synthetic-token'));
  });
});

test('operator revenue rejects a malformed series', async () => {
  await withAdapter(() => ({ data: { ...report, series: [{ periodStart: 'bad', amount: 1 }] } }), async api => {
    await assert.rejects(api.getOperatorRevenue('2027-03-01', '2027-03-31', 'MONTH'), error => error.code === 'INVALID_RESPONSE');
  });
});

test('400 and 503 surface distinct safe messages', async () => {
  for (const [status, expected] of [[400, 'không hợp lệ'], [503, 'tạm thời không khả dụng']]) {
    await withAdapter(() => ({ status, data: { message: 'synthetic-private' } }), async api => {
      await assert.rejects(api.getOperatorRevenue('2027-03-01', '2027-03-31', 'DAY'), error => {
        assert.equal(error.status, status);
        assert.ok(error.message.includes(expected));
        assert.ok(!error.message.includes('synthetic-private'));
        return true;
      });
    });
  }
});
