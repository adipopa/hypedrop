const { constantTimeEqual, sameOrigin, send, sessionCookie } = require('../server/api-shared.cjs');

module.exports = function presenterSession(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' }, { Allow: 'POST' });
  if (!sameOrigin(req)) return send(res, 403, { error: 'ORIGIN_REJECTED' });
  if (!process.env.PRESENTER_KEY || process.env.PRESENTER_KEY.length < 32 ||
      !process.env.PRESENTER_SESSION_SECRET || process.env.PRESENTER_SESSION_SECRET.length < 32) {
    return send(res, 503, { error: 'SERVER_NOT_CONFIGURED' });
  }
  const key = req.body && typeof req.body.key === 'string' ? req.body.key.trim() : '';
  if (key.length > 256) return send(res, 401, { error: 'BAD_KEY' });
  if (!constantTimeEqual(key, process.env.PRESENTER_KEY)) return send(res, 401, { error: 'BAD_KEY' });
  return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req) });
};
