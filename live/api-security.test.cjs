const test = require('node:test');
const assert = require('node:assert/strict');
const hypeScore = require('./api/hype-score');
const presenterSession = require('./api/presenter-session');
const presenterAction = require('./api/presenter-action');

function makeResponse() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(body) { this.body = body; }
  };
}

test('score and presenter APIs enforce their server-side credentials', async t => {
  const keys = [
    'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'HYPE_FEED_TOKEN',
    'HYPE_DEVICE_SECRET', 'PRESENTER_KEY', 'PRESENTER_SESSION_SECRET', 'NODE_ENV'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const originalFetch = global.fetch;
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    global.fetch = originalFetch;
  });

  process.env.SUPABASE_URL = 'https://project.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'server-only-key';
  process.env.HYPE_FEED_TOKEN = 'f'.repeat(40);
  process.env.HYPE_DEVICE_SECRET = 'd'.repeat(40);
  process.env.PRESENTER_KEY = 'p'.repeat(40);
  process.env.PRESENTER_SESSION_SECRET = 's'.repeat(40);
  process.env.NODE_ENV = 'production';
  const rpcCalls = [];
  global.fetch = async (url, options) => {
    rpcCalls.push({ url, options });
    const body = JSON.parse(options.body);
    const row = url.endsWith('/submit_hype_score')
      ? {
          source_mode: body.p_source,
          hype_score: body.p_score,
          active_devices: body.p_source === 'mobile' ? 3 : 1,
          peak_eta_seconds: 5,
          window_active: true,
          updated_at: new Date().toISOString()
        }
      : null;
    return { ok: true, status: 200, text: async () => JSON.stringify(row) };
  };

  const unauthenticated = makeResponse();
  await hypeScore({
    method: 'POST',
    headers: { authorization: 'Bearer wrong' },
    body: { hypeScore: 0.85, source: 'external_feed', timestamp: Date.now() }
  }, unauthenticated);
  assert.equal(unauthenticated.statusCode, 401);
  assert.equal(rpcCalls.length, 0);

  const external = makeResponse();
  await hypeScore({
    method: 'POST',
    headers: { authorization: 'Bearer ' + process.env.HYPE_FEED_TOKEN },
    body: { hypeScore: 0.85, source: 'external_feed', timestamp: Date.now() }
  }, external);
  assert.equal(external.statusCode, 200);
  assert.equal(JSON.parse(external.body).hypeScore, 0.85);
  assert.equal(rpcCalls[0].options.headers.apikey, process.env.SUPABASE_SERVICE_ROLE_KEY);

  const deviceToken = '123e4567-e89b-12d3-a456-426614174000';
  const mobile = makeResponse();
  await hypeScore({
    method: 'POST',
    headers: {
      origin: 'https://hypedrop.test',
      host: 'hypedrop.test',
      'x-hype-source': 'mobile',
      'x-hype-device': deviceToken
    },
    body: { hypeScore: 0.4 }
  }, mobile);
  assert.equal(mobile.statusCode, 200);
  const mobileArgs = JSON.parse(rpcCalls[1].options.body);
  assert.match(mobileArgs.p_device_hash, /^[a-f0-9]{64}$/);
  assert.notEqual(mobileArgs.p_device_hash, deviceToken);

  const login = makeResponse();
  await presenterSession({
    method: 'POST',
    headers: { origin: 'https://hypedrop.test', host: 'hypedrop.test', 'x-forwarded-proto': 'https' },
    body: { key: process.env.PRESENTER_KEY }
  }, login);
  assert.equal(login.statusCode, 200);
  assert.match(login.headers['Set-Cookie'], /HttpOnly; SameSite=Strict/);
  assert.doesNotMatch(login.headers['Set-Cookie'], new RegExp(process.env.PRESENTER_KEY));

  const action = makeResponse();
  await presenterAction({
    method: 'POST',
    headers: {
      origin: 'https://hypedrop.test',
      host: 'hypedrop.test',
      cookie: login.headers['Set-Cookie'].split(';')[0]
    },
    body: { action: 'start' }
  }, action);
  assert.equal(action.statusCode, 200);
  assert.equal(rpcCalls[2].url.endsWith('/rest/v1/rpc/start_auction'), true);

  const guard = makeResponse();
  await presenterAction({
    method: 'POST',
    headers: {
      origin: 'https://hypedrop.test',
      host: 'hypedrop.test',
      cookie: login.headers['Set-Cookie'].split(';')[0]
    },
    body: { action: 'set_ballad_guard', guardEnabled: true }
  }, guard);
  assert.equal(guard.statusCode, 200);
  assert.equal(rpcCalls[3].url.endsWith('/rest/v1/rpc/set_ballad_guard'), true);
  assert.deepEqual(JSON.parse(rpcCalls[3].options.body), { p_enabled: true });

  const noSession = makeResponse();
  await presenterAction({
    method: 'POST',
    headers: { origin: 'https://hypedrop.test', host: 'hypedrop.test' },
    body: { action: 'reset' }
  }, noSession);
  assert.equal(noSession.statusCode, 401);
  assert.equal(rpcCalls.length, 4);
});
