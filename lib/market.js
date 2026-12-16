const SYMBOLS = Object.freeze({ USDCNY: { name: 'USD/CNY', type: 'fx', base: 7.18, volatility: 0.0004 }, EURUSD: { name: 'EUR/USD', type: 'fx', base: 1.08, volatility: 0.0005 }, '000001': { name: '平安银行', type: 'stock', base: 11.42, volatility: 0.0025 }, '600036': { name: '招商银行', type: 'stock', base: 39.16, volatility: 0.002 } });
const prices = Object.fromEntries(Object.entries(SYMBOLS).map(([symbol, config]) => [symbol, { price: config.base, dayOpen: config.base, limitUp: config.base * (config.type === 'stock' ? 1.1 : 1.03), limitDown: config.base * (config.type === 'stock' ? 0.9 : 0.97), change: 0, changePct: 0, history: Array.from({ length: 100 }, (_, index) => [Date.now() - (100 - index) * 1000, config.base * (1 + (Math.random() - 0.5) * 0.01)]) }]));
const controls = Object.create(null);
const clients = new Set();

function tick() {
  const now = Date.now();
  for (const [symbol, config] of Object.entries(SYMBOLS)) {
    const controlled = controls[symbol];
    const move = controlled?.type === 'curve' && controlled.curvePoints?.length
      ? controlled.curvePoints.shift()
      : controlled?.type === 'pro'
        ? (Number(controlled.params?.trendRate) || 0) / 100 + (Math.random() - 0.5) * (Number(controlled.params?.volRate) || 0) / 100
        : controlled
          ? (Number(controlled.trend ?? controlled.params?.trend) || 0) / 10000
          : (Math.random() - 0.5) * config.volatility;
    const volatility = controlled?.volatility != null ? Math.max(0, controlled.volatility) / 100 : controlled?.params?.volatility != null ? Math.max(0, controlled.params.volatility) / 5000 : config.volatility;
    const previous = prices[symbol].price;
    const next = Math.min(prices[symbol].limitUp, Math.max(prices[symbol].limitDown, previous * (1 + move + (Math.random() - 0.5) * volatility)));
    prices[symbol] = { ...prices[symbol], price: Number(next.toFixed(config.type === 'stock' ? 2 : 5)), change: Number((next - prices[symbol].dayOpen).toFixed(5)), changePct: Number(((next / prices[symbol].dayOpen - 1) * 100).toFixed(3)), history: [...prices[symbol].history.slice(-7199), [now, next]] };
    if (controlled?.type === 'curve' && controlled.curvePoints.length === 0) {
      const after = controlled.afterCurve;
      if (after === 'flat') controls[symbol] = { trend: 0, volatility: 5 };
      else if (after === 'trend-up') controls[symbol] = { trend: 50, volatility: 30 };
      else if (after === 'trend-down') controls[symbol] = { trend: -50, volatility: 30 };
      else delete controls[symbol];
    }
  }
  broadcast();
}
function snapshot() { return { t: Date.now(), prices: JSON.parse(JSON.stringify(prices)) }; }
function broadcast() { const data = `data: ${JSON.stringify(snapshot())}\n\n`; for (const client of clients) { try { client.write(data); } catch { clients.delete(client); } } }
setInterval(tick, 1000).unref();
function openStream(client) { client.write('retry: 2000\n\n'); client.write(`data: ${JSON.stringify(snapshot())}\n\n`); clients.add(client); client.close = () => clients.delete(client); }
module.exports = { SYMBOLS, prices, controls, snapshot, openStream };
