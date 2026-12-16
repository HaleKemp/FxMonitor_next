const { createClient } = require('@supabase/supabase-js');

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY');
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
module.exports = { supabase };
