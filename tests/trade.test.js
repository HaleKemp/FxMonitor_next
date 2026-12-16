const { test } = require('node:test');
const assert = require('node:assert/strict');
const { planTrade } = require('../lib/trade');

test('A股当日买入批次不可卖出，包括清仓请求', () => {
  assert.throws(() => planTrade(100, { quantity: 10, avg_price: 10, lots: [{ qty: 10, day: '2026-12-16' }] }, '000001', 'sell', 10, 10, '2026-12-16'), /T\+1/);
});

test('不能以无效价格或非正数量交易', () => {
  assert.throws(() => planTrade(100, null, 'USDCNY', 'buy', 1, Number.NaN, '2026-12-16'), /参数无效/);
  assert.throws(() => planTrade(100, null, 'USDCNY', 'buy', -1, 1, '2026-12-16'), /参数无效/);
});

test('卖出优先消费旧批次并回传更新后的 lots', () => {
  const result = planTrade(100, { quantity: 15, avg_price: 10, lots: [{ qty: 10, day: '2026-12-15' }, { qty: 5, day: '2026-12-16' }] }, '000001', 'sell', 7, 11, '2026-12-16');
  assert.equal(result.cash, 177);
  assert.equal(result.quantity, 8);
  assert.deepEqual(result.lots, [{ qty: 3, day: '2026-12-15' }, { qty: 5, day: '2026-12-16' }]);
});
