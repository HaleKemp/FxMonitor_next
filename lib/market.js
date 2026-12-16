const SYMBOLS = Object.freeze({ USDCNY: { name: 'USD/CNY', type: 'fx', base: 7.18, volatility: 0.0004, sinaCode: 'fx_susdcny' }, EURUSD: { name: 'EUR/USD', type: 'fx', base: 1.08, volatility: 0.0005, sinaCode: 'fx_seurusd' }, '000001': { name: '平安银行', type: 'stock', base: 11.42, volatility: 0.0025, sinaCode: 'sz000001' }, '600036': { name: '招商银行', type: 'stock', base: 39.16, volatility: 0.002, sinaCode: 'sh600036' } });
const prices = Object.fromEntries(Object.entries(SYMBOLS).map(([symbol, config]) => [symbol, { price: config.base, dayOpen: config.base, limitUp: config.base * (config.type === 'stock' ? 1.1 : 1.03), limitDown: config.base * (config.type === 'stock' ? 0.9 : 0.97), change: 0, changePct: 0, history: Array.from({ length: 100 }, (_, index) => [Date.now() - (100 - index) * 1000, config.base * (1 + (Math.random() - 0.5) * 0.01)]) }]));
const controls = Object.create(null);
const clients = new Set();
let seeded = false;

async function seedFromRealWorld() {
  if (seeded) return;
  seeded = true;
  try {
    const url = 'https://hq.sinajs.cn/list=' + Object.values(SYMBOLS).map(c => c.sinaCode).join(',');
    const res = await fetch(url, { headers: { Referer: 'https://finance.sina.com.cn' }, signal: AbortSignal.timeout(5000) });
    const text = await res.text();
    console.log('[市场] 新浪财经响应长度:', text.length);
    const lines = text.split(';').filter(l => l.includes('hq_str_'));
    console.log('[市场] 有效行数:', lines.length);
    lines.forEach(line => {
      const match = line.match(/hq_str_(\w+)="([^"]*)"/);
      if (!match) { console.log('[市场] 匹配失败:', line.slice(0, 80)); return; }
      const fields = match[2].split(',');
      console.log('[市场] 解析:', match[1], '字段数', fields.length, '价格字段[3][8]', fields[3], fields[8]);
      for (const [symbol, config] of Object.entries(SYMBOLS)) {
        if (config.sinaCode !== match[1]) continue;
        const price = config.type === 'fx' ? parseFloat(fields[8]) : parseFloat(fields[3]);
        if (price > 0) {
          prices[symbol].price = prices[symbol].dayOpen = price;
          prices[symbol].limitUp = price * (config.type === 'stock' ? 1.1 : 1.03);
          prices[symbol].limitDown = price * (config.type === 'stock' ? 0.9 : 0.97);
          prices[symbol].history = Array.from({ length: 100 }, (_, i) => [Date.now() - (100 - i) * 1000, price * (1 + (Math.random() - 0.5) * 0.01)]);
        }
      }
    });
    console.log('[市场] 已从新浪财经加载实时价格:', Object.fromEntries(Object.entries(prices).map(([s, p]) => [s, p.dayOpen])));
  } catch (error) {
    console.log('[市场] 实时价格加载失败，使用默认值:', error.message);
  }
}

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
function openStream(client) { seedFromRealWorld(); client.write('retry: 2000\n\n'); client.write(`data: ${JSON.stringify(snapshot())}\n\n`); clients.add(client); client.close = () => clients.delete(client); }
module.exports = { SYMBOLS, prices, controls, snapshot, openStream };
