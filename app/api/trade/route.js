import { NextResponse } from 'next/server';
import { getSession } from '../../../lib/auth';
import { supabase } from '../../../lib/supabase';
import { prices, SYMBOLS } from '../../../lib/market';
import { planTrade } from '../../../lib/trade';

export async function POST(request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: '未登录' }, { status: 401 });
  try {
    const { symbol, side, quantity } = await request.json();
    if (!SYMBOLS[symbol]) return NextResponse.json({ error: '未知标的' }, { status: 400 });
  const { data: user, error: userError } = await supabase.from('fx_users').select('cash').eq('username', session.username).single();
    const { data: position, error: positionError } = await supabase.from('fx_positions').select('*').eq('username', session.username).eq('symbol', symbol).maybeSingle();
    if (userError || positionError) throw userError || positionError;
    const price = prices[symbol].price;
    const today = new Date().toISOString().slice(0, 10);
    const result = planTrade(Number(user.cash), position, symbol, side, quantity, price, today);
    const { error: userUpdateError } = await supabase.from('fx_users').update({ cash: result.cash }).eq('username', session.username);
    if (userUpdateError) throw userUpdateError;
    const positionData = { username: session.username, symbol, quantity: result.quantity, avg_price: result.avg_price, lots: result.lots };
    if (result.quantity) {
      const { error } = await supabase.from('fx_positions').upsert(positionData, { onConflict: 'username,symbol' });
      if (error) throw error;
    } else if (position) {
      const { error } = await supabase.from('fx_positions').delete().eq('username', session.username).eq('symbol', symbol);
      if (error) throw error;
    }
    const { error: transactionError } = await supabase.from('fx_transactions').insert({ username: session.username, symbol, side, quantity: Number(quantity), price });
    if (transactionError) throw transactionError;
    return NextResponse.json({ ok: true, newCash: result.cash, price });
  } catch (error) { return NextResponse.json({ error: error.message }, { status: 400 }); }
}
