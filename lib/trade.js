const { SYMBOLS } = require('./market');

function planTrade(cash, position, symbol, side, quantity, price, today) {
  const config = SYMBOLS[symbol];
  if (!config) throw new Error('未知标的');
  const qty = Number(quantity);
  const px = Number(price);
  if (!Number.isInteger(qty) || qty <= 0 || !Number.isFinite(px) || px <= 0) throw new Error('交易参数无效');
  if (side === 'buy') {
    const cost = qty * px;
    if (cost > cash) throw new Error('余额不足');
    const oldQty = position?.quantity || 0;
    const lots = (position?.lots || []).filter(lot => lot.qty > 0).map(lot => ({ ...lot }));
    const todayLot = lots.find(lot => lot.day === today);
    if (todayLot) todayLot.qty += qty;
    else lots.push({ qty, day: today });
    return { cash: cash - cost, quantity: oldQty + qty, avg_price: ((position?.avg_price || 0) * oldQty + cost) / (oldQty + qty), lots };
  }
  if (side !== 'sell') throw new Error('交易方向无效');
  if (!position || position.quantity < qty) throw new Error('持仓不足');
  let remaining = qty;
  const lots = (position.lots || []).map(lot => ({ ...lot }));
  for (const lot of lots) {
    if (remaining <= 0 || (config.type === 'stock' && lot.day >= today)) continue;
    const take = Math.min(lot.qty, remaining);
    lot.qty -= take;
    remaining -= take;
  }
  if (remaining > 0) throw new Error(config.type === 'stock' ? 'A股实行T+1，当日买入不可卖出' : '可卖持仓不足');
  return { cash: cash + qty * px, quantity: position.quantity - qty, avg_price: position.avg_price, lots: lots.filter(lot => lot.qty > 0) };
}
module.exports = { planTrade };
