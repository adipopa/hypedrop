const crypto = require('node:crypto');

const COOKIE_NAME = 'hd_presenter';
const SESSION_SECONDS = 8 * 60 * 60;

function send(res, status, payload, headers) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (headers) for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(JSON.stringify(payload));
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!origin || !host) return false;
  try { return new URL(origin).host.toLowerCase() === String(host).toLowerCase(); }
  catch { return false; }
}

function constantTimeEqual(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function cookieValue(req) {
  const cookies = String(req.headers.cookie || '').split(';');
  const prefix = COOKIE_NAME + '=';
  const match = cookies.map(s => s.trim()).find(s => s.startsWith(prefix));
  return match ? match.slice(prefix.length) : '';
}

function signSession(expiry, secret) {
  return crypto.createHmac('sha256', secret).update(String(expiry)).digest('hex');
}

function isPresenter(req) {
  const secret = process.env.PRESENTER_SESSION_SECRET;
  if (!secret || secret.length < 32) return false;
  const [expiry, signature] = cookieValue(req).split('.');
  if (!expiry || !signature || !/^\d+$/.test(expiry) || Number(expiry) < Date.now() / 1000) return false;
  return constantTimeEqual(signature, signSession(expiry, secret));
}

function sessionCookie(req) {
  const expiry = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const secret = process.env.PRESENTER_SESSION_SECRET;
  const secure = req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';
  return COOKIE_NAME + '=' + expiry + '.' + signSession(expiry, secret) +
    '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' + SESSION_SECONDS + (secure ? '; Secure' : '');
}

function rpc(name, args) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SERVER_NOT_CONFIGURED');
  return fetch(url.replace(/\/$/, '') + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(args)
  }).then(async response => {
    const text = await response.text();
    if (!response.ok) {
      let message = 'BACKEND_ERROR';
      try {
        const code = JSON.parse(text).message;
        if (typeof code === 'string' && /^[A-Z][A-Z0-9_]*$/.test(code)) message = code;
      } catch {}
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }
    return text ? JSON.parse(text) : null;
  });
}

module.exports = {
  COOKIE_NAME,
  constantTimeEqual,
  isPresenter,
  rpc,
  sameOrigin,
  send,
  sessionCookie
};
