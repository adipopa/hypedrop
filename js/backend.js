// Picks the backend: the real Supabase one when config.js has keys, otherwise the in-browser demo.
// Add ?demo to any page URL to force the demo (simulated bidders) even when keys are set.
// Both backends expose: kind, snapshot(), join(nick, token), bid(token, amount),
// start(key), close(), reset(key), subscribe(fn), onStatus(fn).
import { createMockLive } from './mock-live.js';

export function pickBackend(demoOpts = {}) {
  const cfg = window.HD_CONFIG || {};
  const params = new URLSearchParams(location.search);
  const forceDemo = params.has('demo');
  if (forceDemo || !cfg.SUPABASE_URL || !cfg.SUPABASE_KEY || !window.supabase) {
    return createMockLive({ seconds: +params.get('seconds') || 45, ...demoOpts });
  }
  return createSupabaseLive(cfg);
}

function createSupabaseLive(cfg) {
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
    auth: { persistSession: false },
    realtime: { params: { eventsPerSecond: 20 } }
  });
  const listeners = new Set(), statusFns = new Set();
  let status = 'connecting', poke = null;

  // Any change anywhere → everyone refetches one snapshot. Bursts are merged.
  const changed = () => { clearTimeout(poke); poke = setTimeout(() => listeners.forEach(fn => fn()), 80); };
  const setStatus = s => { status = s; statusFns.forEach(fn => fn(s)); };

  const rpc = async (name, args) => {
    const { data, error } = await sb.rpc(name, args);
    if (error) throw new Error(error.message);
    return data;
  };

  const ch = sb.channel('hypedrop-auction');
  for (const table of ['auction', 'bidders', 'bids']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, changed);
  ch.subscribe(s => {
    if (s === 'SUBSCRIBED') { setStatus('online'); changed(); }   // also covers reconnects
    else if (s === 'CLOSED') setStatus('offline');
    else setStatus('reconnecting');
  });
  // Safety net for a missed event on bad Wi-Fi.
  setInterval(changed, 5000);

  return {
    kind: 'live',
    snapshot: () => rpc('get_state'),
    join: (nickname, token) => rpc('join_auction', { p_nickname: nickname, p_token: token || null }),
    bid: (token, amount) => rpc('place_bid', { p_token: token, p_amount: amount }),
    start: key => rpc('start_auction', { p_key: key }),
    close: () => rpc('close_auction'),
    reset: key => rpc('reset_auction', { p_key: key }),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    onStatus(fn) { statusFns.add(fn); fn(status); }
  };
}
