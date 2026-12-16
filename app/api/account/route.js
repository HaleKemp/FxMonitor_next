import { NextResponse } from 'next/server';
import { getSession } from '../../../lib/auth';
import { supabase } from '../../../lib/supabase';

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: '未登录' }, { status: 401 });
  const [{ data: user, error: userError }, { data: positions, error: positionError }, { data: notifications, error: notificationError }] = await Promise.all([
    supabase.from('fx_users').select('username,cash,role').eq('username', session.username).single(),
    supabase.from('fx_positions').select('*').eq('username', session.username),
    supabase.from('fx_notifications').select('*').eq('username', session.username).order('created_at', { ascending: false }).limit(100),
  ]);
  const error = userError || positionError || notificationError;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ username: user.username, cash: user.cash, isAdmin: user.role === 'admin', positions: positions || [], notifications: notifications || [] });
}
