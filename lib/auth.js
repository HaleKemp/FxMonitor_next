const { cookies } = require('next/headers');
const { readSession } = require('./session');
async function getSession() { return readSession((await cookies()).get('fx_session')?.value); }
module.exports = { getSession };
