// The Supabase backend: the only source of truth. No simulated bidders.
// Exposes: kind, snapshot(), join(nick, token), bid(token, amount),
// start(key), close(), reset(key), subscribe(fn), onStatus(fn).
// Without keys in config.js (or if the Supabase script didn't load) every call
// rejects with NOT_CONFIGURED and the status stays 'offline'.

export function pickBackend() {
  const cfg = window.HD_CONFIG || {};
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_KEY || !window.supabase) {
    console.error('HypeDrop: Supabase is not configured. Add SUPABASE_URL and SUPABASE_KEY to config.js.');
    return notConfigured();
  }
  return createSupabaseLive(cfg);
}

function notConfigured() {
  const fail = () => Promise.reject(new Error('NOT_CONFIGURED'));
  return {
    kind: 'none',
    snapshot: fail, join: fail, bid: fail, start: fail, close: fail, reset: fail,
    subscribe() { return () => {}; },
    onStatus(fn) { fn('offline'); }
  };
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
