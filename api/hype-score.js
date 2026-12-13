const crypto = require('node:crypto');
const { constantTimeEqual, isPresenter, rpc, sameOrigin, send } = require('../server/api-shared.cjs');

function parseTimestamp(value) {
  const parsed = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed) : null;
}

module.exports = async function hypeScore(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' }, { Allow: 'POST' });
  const body = req.body || {};
  const source = req.headers['x-hype-source'] || body.source;
  const score = body.hypeScore;
  const timestamp = source === 'external_feed' ? parseTimestamp(body.timestamp) : new Date();
  if (!Number.isFinite(score) || score < 0 || score > 1 || !timestamp ||
      (source === 'external_feed' && Math.abs(Date.now() - timestamp.getTime()) > 30000)) {
    return send(res, 400, { error: 'INVALID_HYPE_SCORE' });
  }

  let deviceHash = null;
  if (source === 'mobile') {
    if (!sameOrigin(req)) return send(res, 403, { error: 'ORIGIN_REJECTED' });
    const device = req.headers['x-hype-device'];
    const secret = process.env.HYPE_DEVICE_SECRET;
    if (!secret || secret.length < 32 || typeof device !== 'string' || !/^(?:[0-9a-f]{32}|[0-9a-f-]{36})$/i.test(device)) {
      return send(res, 401, { error: 'INVALID_HYPE_DEVICE' });
    }
    deviceHash = crypto.createHmac('sha256', secret).update(device.toLowerCase()).digest('hex');
  } else if (source === 'external_feed') {
    const expected = process.env.HYPE_FEED_TOKEN;
    const authorization = String(req.headers.authorization || '');
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!expected || expected.length < 32 || !constantTimeEqual(token, expected)) return send(res, 401, { error: 'AUTH_REQUIRED' });
  } else if (source === 'foh' || source === 'simulation') {
    if (!sameOrigin(req)) return send(res, 403, { error: 'ORIGIN_REJECTED' });
    if (!isPresenter(req)) return send(res, 401, { error: 'AUTH_REQUIRED' });
  } else {
    return send(res, 400, { error: 'INVALID_HYPE_SOURCE' });
  }

  try {
    const state = await rpc('submit_hype_score', {
      p_source: source,
      p_score: score,
      p_device_hash: deviceHash,
      p_timestamp: timestamp.toISOString()
    });
    return send(res, 200, {
      sourceMode: state.source_mode,
      hypeScore: Number(state.hype_score),
      activeDevices: state.active_devices,
      peakEtaSeconds: state.peak_eta_seconds == null ? null : Number(state.peak_eta_seconds),
      windowActive: state.window_active,
      updatedAt: state.updated_at
    });
  } catch (error) {
    if (error.message === 'SERVER_NOT_CONFIGURED') return send(res, 503, { error: error.message });
    return send(res, error.status === 401 ? 401 : 400, { error: error.message });
  }
};
