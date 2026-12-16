import { NextResponse } from 'next/server';
import { getSession } from '../../../lib/auth';
import { supabase } from '../../../lib/supabase';
import { controls } from '../../../lib/market';

export async function POST(request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: '未登录' }, { status: 401 });
  const { data: user, error } = await supabase.from('fx_users').select('role').eq('username', session.username).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (user.role !== 'admin') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const payload = await request.json();
  if (payload.symbol && !['USDCNY', 'EURUSD', '000001', '600036'].includes(payload.symbol)) return NextResponse.json({ error: '未知标的' }, { status: 400 });
  if (payload.type === 'draw') controls[payload.symbol] = { curvePoints: payload.curvePoints, afterCurve: payload.afterCurve };
  else controls[payload.symbol] = { trend: Number(payload.params?.trend) || 0, volatility: Number(payload.params?.volatility) || 0 };
  return NextResponse.json({ ok: true });
}
