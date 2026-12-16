const crypto = require('node:crypto');

const secret = process.env.SESSION_SECRET || 'development-only-change-me';

function encode(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function sign(value) {
  return crypto.createHmac('sha256', secret).update(value).digest('base64url');
}

function createSession(user) {
  const payload = encode({ username: user.username, isAdmin: user.role === 'admin', exp: Date.now() + 1000 * 60 * 60 * 12 });
  return `${payload}.${sign(payload)}`;
}

function readSession(value) {
  if (!value) return null;
  const [payload, signature] = value.split('.');
  if (!payload || !signature) return null;
  const expected = sign(payload);
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  return data.exp > Date.now() ? data : null;
}

module.exports = { createSession, readSession };
