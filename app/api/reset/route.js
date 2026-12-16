import { NextResponse } from 'next/server';
import { getSession } from '../../../lib/auth';
import { supabase } from '../../../lib/supabase';
import { controls } from '../../../lib/market';

export async function POST() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: '未登录' }, { status: 401 });
  const { data: user, error } = await supabase.from('fx_users').select('role').eq('username', session.username).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (user.role !== 'admin') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  Object.keys(controls).forEach(key => delete controls[key]);
  return NextResponse.json({ ok: true });
}
