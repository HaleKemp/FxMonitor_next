import { NextResponse } from 'next/server';
import { getSession } from '../../../lib/auth';
import { supabase } from '../../../lib/supabase';

export async function POST(request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: '未登录' }, { status: 401 });
  try {
    const { type, content } = await request.json();
    const { error } = await supabase.from('fx_notifications').insert({ username: session.username, type: String(type || 'info').slice(0, 32), content: String(content || '').slice(0, 1000) });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error) { return NextResponse.json({ error: error.message }, { status: 400 }); }
}
