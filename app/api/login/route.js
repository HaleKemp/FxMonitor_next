import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { supabase } from '../../../lib/supabase';
import { createSession } from '../../../lib/session';

export async function POST(request) {
  try {
    const { username, password } = await request.json();
    if (!/^[\w-]{2,32}$/.test(username || '') || typeof password !== 'string' || password.length < 1) return NextResponse.json({ error: '用户名或密码无效' }, { status: 400 });
    const { data: existing, error: lookupError } = await supabase.from('fx_users').select('*').eq('username', username).maybeSingle();
    if (lookupError) throw lookupError;
    let user = existing;
    let newUser = false;
    if (user) {
      if (!(await bcrypt.compare(password, user.password_hash))) return NextResponse.json({ error: '用户名或密码错误' }, { status: 401 });
    } else {
      const password_hash = await bcrypt.hash(password, 12);
      const { data, error } = await supabase.from('fx_users').insert({ username, password_hash, cash: 100000, role: 'user' }).select('*').single();
      if (error) throw error;
      user = data;
      newUser = true;
    }
    const response = NextResponse.json({ ok: true, username, isAdmin: user.role === 'admin', newUser });
    response.cookies.set('fx_session', createSession(user), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 60 * 60 * 12, path: '/' });
    return response;
  } catch (error) { return NextResponse.json({ error: error.message }, { status: 500 }); }
}
