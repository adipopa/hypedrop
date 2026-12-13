const { isPresenter, rpc, sameOrigin, send } = require('../server/api-shared.cjs');

module.exports = async function presenterAction(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' }, { Allow: 'POST' });
  if (!sameOrigin(req)) return send(res, 403, { error: 'ORIGIN_REJECTED' });
  if (!isPresenter(req)) return send(res, 401, { error: 'AUTH_REQUIRED' });
  const body = req.body || {};
  if (body.action === 'status') return send(res, 200, { ok: true });
  try {
    if (body.action === 'start') {
      await rpc('start_auction', { p_key: process.env.PRESENTER_KEY });
    } else if (body.action === 'reset') {
      await rpc('reset_auction', { p_key: process.env.PRESENTER_KEY });
    } else if (body.action === 'close') {
      await rpc('close_auction', { p_force: body.force === true });
    } else if (body.action === 'set_hype_mode') {
      await rpc('set_hype_mode', {
        p_source: body.source,
        p_auto_open: body.autoOpen === true
      });
    } else if (body.action === 'set_ballad_guard' && typeof body.guardEnabled === 'boolean') {
      await rpc('set_ballad_guard', { p_enabled: body.guardEnabled });
    } else {
      return send(res, 400, { error: 'INVALID_ACTION' });
    }
    return send(res, 200, { ok: true });
  } catch (error) {
    if (error.message === 'SERVER_NOT_CONFIGURED') return send(res, 503, { error: error.message });
    return send(res, error.status === 401 ? 401 : 400, { error: error.message });
  }
};
