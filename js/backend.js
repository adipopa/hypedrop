// The Supabase backend: the only source of truth. No simulated bidders.
// Exposes auction RPCs, secure presenter-session actions, Hype Score I/O and subscriptions.
// Without keys in config.js (or if the Supabase script didn't load) every call
// rejects with NOT_CONFIGURED and the status stays 'offline'.

export function pickBackend() {
  const cfg = window.HD_CONFIG || {};
  if (new URLSearchParams(location.search).get('sandbox') === '1') return createSandbox();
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
    authenticatePresenter: fail, presenterReady: fail, setHypeMode: fail, setBalladGuard: fail, guardState: fail, submitHypeScore: fail, hypeState: fail,
    subscribe() { return () => {}; },
    subscribeHype() { return () => {}; },
    onStatus(fn) { fn('offline'); }
  };
}

function createSandbox() {
  const KEY = 'hypedrop-sandbox-v1';
  const CHANNEL = 'hypedrop-sandbox';
  const listeners = new Set();
  const statusFns = new Set();
  let ch = null, memoryState = null;
  try { ch = 'BroadcastChannel' in window ? new BroadcastChannel(CHANNEL) : null; } catch (e) {}
  const read = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || memoryState; } catch (e) { return memoryState; }
  };
  const initial = read() || {
    server_now: new Date().toISOString(),
    auction: { id: 1, status: 'lobby', opening_bid: 500, min_raise: 10, ends_at: null, winner_bid_id: null },
    bidders: [], bids: [], guard_enabled: false, guard_started_at: null
  };
  initial.guard_enabled = !!initial.guard_enabled;
  memoryState = initial;
  const write = s => {
    memoryState = s;
    s.server_now = new Date().toISOString();
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    if (ch) ch.postMessage({ type: 'state', state: s });
    listeners.forEach(fn => fn());
  };
  if (ch) ch.onmessage = e => {
    if (e.data && e.data.type === 'state') {
      memoryState = e.data.state;
      listeners.forEach(fn => fn());
    }
  };
  const notifyStatus = s => statusFns.forEach(fn => fn(s));
  notifyStatus('online');
  const snapshot = async () => read() || initial;
  const mkToken = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
  return {
    kind: 'sandbox',
    async snapshot() { return read() || initial; },
    async join(nickname, token) {
      let s = read() || initial;
      if (s.auction.status === 'closed') throw new Error('AUCTION_CLOSED');
      const clean = String(nickname || '').trim().slice(0, 16);
      if (!clean) throw new Error('NICK_INVALID');
      let b = token ? s.bidders.find(x => x.token === token) : null;
      if (!b) {
        b = { id: s.bidders.length ? Math.max(...s.bidders.map(x => x.id)) + 1 : 1, nickname: clean, token: mkToken(), budget: 1000 };
        s.bidders.push(b);
      }
      write(s);
      return { token: b.token, bidder_id: b.id, nickname: b.nickname, budget: b.budget };
    },
    async bid(token, amount) {
      let s = read() || initial;
      if (s.guard_enabled) throw new Error('AD_PAUSED');
      if (s.auction.status !== 'open') throw new Error('AUCTION_NOT_OPEN');
      if (Date.parse(s.auction.ends_at) <= Date.now()) throw new Error('AUCTION_ENDED');
      const top = [...s.bids].sort((a, b) => b.amount - a.amount || a.id - b.id)[0];
      const me = s.bidders.find(b => b.token === token);
      if (!me) throw new Error('UNKNOWN_BIDDER');
      if (top && top.bidder_id === me.id) throw new Error('ALREADY_TOP');
      const min = top ? top.amount + 10 : s.auction.opening_bid;
      if (amount < min) throw new Error('BID_TOO_LOW');
      if (amount > me.budget) throw new Error('OVER_BUDGET');
      const bid = { id: s.bids.length ? Math.max(...s.bids.map(x => x.id)) + 1 : 1, bidder_id: me.id, amount, created_at: new Date().toISOString() };
      s.bids.push(bid);
      write(s);
      return { bid_id: bid.id };
    },
    async saveBrandCampaign(token, creative) {
      try {
        localStorage.setItem('hypedrop-brand-prefs-' + creative.bidderId, JSON.stringify(creative));
        localStorage.setItem('hypedrop-brand-prefs', JSON.stringify(creative));
      } catch (e) {}
      return { ok: true };
    },
    async winningBrandCampaign(bidderId) {
      try {
        return JSON.parse(localStorage.getItem('hypedrop-brand-prefs-' + bidderId) || 'null') ||
          JSON.parse(localStorage.getItem('hypedrop-brand-prefs') || 'null');
      } catch (e) { return null; }
    },
    async start() {
      let s = read() || initial;
      if (s.guard_enabled) throw new Error('AD_PAUSED');
      s.auction.status = 'open';
      s.auction.started_at = new Date().toISOString();
      s.auction.ends_at = new Date(Date.now() + 25000).toISOString();
      s.auction.winner_bid_id = null;
      write(s);
      return { ok: true };
    },
    async close(force) {
      let s = read() || initial;
      if (s.guard_enabled) throw new Error('AD_PAUSED');
      if (s.auction.status !== 'open') return { ok: true };
      if (!force && Date.parse(s.auction.ends_at) > Date.now()) throw new Error('AUCTION_NOT_ENDED');
      s.auction.status = 'closed';
      s.auction.winner_bid_id = s.bids.length ? [...s.bids].sort((a, b) => b.amount - a.amount || a.id - b.id)[0].id : null;
      write(s);
      return { ok: true };
    },
    async reset() {
      let s = { server_now: new Date().toISOString(), auction: { id: 1, status: 'lobby', opening_bid: 500, min_raise: 10, ends_at: null, winner_bid_id: null }, bidders: [], bids: [], guard_enabled: false, guard_started_at: null };
      write(s);
      return { ok: true };
    },
    async rivalBid() {
      let s = read() || initial;
      if (s.auction.status !== 'open') return;
      let rival = s.bidders.find(b => b.nickname.startsWith('[RIVAL]')) || { id: s.bidders.length ? Math.max(...s.bidders.map(x => x.id)) + 1 : 1, nickname: '[RIVAL] JudgeBot', token: mkToken(), budget: 10000 };
      if (!s.bidders.includes(rival)) s.bidders.push(rival);
      const top = [...s.bids].sort((a, b) => b.amount - a.amount || a.id - b.id)[0];
      const amount = Math.min((top ? top.amount : 500) + 10, rival.budget);
      s.bids.push({ id: s.bids.length ? Math.max(...s.bids.map(x => x.id)) + 1 : 1, bidder_id: rival.id, amount, created_at: new Date().toISOString() });
      write(s);
    },
    async authenticatePresenter() { return { ok: true }; },
    async presenterReady() { return { ok: true }; },
    async setBalladGuard(enabled) {
      const s = read() || initial;
      const now = Date.now();
      if (enabled && !s.guard_enabled) s.guard_started_at = now;
      if (!enabled && s.guard_enabled && s.auction.status === 'open' && s.auction.ends_at) {
        const pausedAt = Number(s.guard_started_at) || now;
        s.auction.ends_at = new Date(Date.parse(s.auction.ends_at) + now - pausedAt).toISOString();
      }
      s.guard_enabled = !!enabled;
      if (!enabled) s.guard_started_at = null;
      write(s);
      return this.guardState();
    },
    async guardState() {
      const s = read() || initial;
      return { enabled: !!s.guard_enabled, paused_at: s.guard_started_at || null };
    },
    async setHypeMode(source, autoOpen) { return { ok: true, source_mode: source, auto_open: !!autoOpen }; },
    async submitHypeScore(source, hypeScore) { return { hypeScore, source_mode: source }; },
    async hypeState() {
      const s = read() || initial;
      const ms = s.auction.ends_at ? Date.parse(s.auction.ends_at) - Date.now() : null;
      return { source_mode: 'simulation', hype_score: ms != null && ms >= 0 ? 0.35 + Math.max(0, (25000 - ms) / 25000) * 0.65 : 0, active_devices: 0, peak_eta_seconds: ms != null ? Math.max(0, ms / 1000 - 6) : null, window_active: ms != null && ms < 10000 };
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    subscribeHype(fn) { this.hypeState().then(fn).catch(() => {}); return () => {}; },
    onStatus(fn) { statusFns.add(fn); fn('online'); }
  };
}

function createSupabaseLive(cfg) {
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
    auth: { persistSession: false },
    realtime: { params: { eventsPerSecond: 20 } }
  });
  const listeners = new Set(), statusFns = new Set();
  let status = 'connecting', poke = null, channel = null, reconnectTimer = null;
  let channelVersion = 0, reconnectDelay = 1000;

  // Any change anywhere → everyone refetches one snapshot. Bursts are merged.
  const changed = () => { clearTimeout(poke); poke = setTimeout(() => listeners.forEach(fn => fn()), 80); };
  const setStatus = s => { status = s; statusFns.forEach(fn => fn(s)); };

  const rpc = async (name, args) => {
    const { data, error } = await sb.rpc(name, args);
    if (error) throw new Error(error.message);
    return data;
  };
  const api = async (path, body, headers = {}) => {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'API_ERROR');
    return data;
  };
  const presenterAction = action => api('/api/presenter-action', { action });
  const getHypeState = () => rpc('get_hype_state');

  const connectChannel = () => {
    const version = ++channelVersion;
    channel = sb.channel('hypedrop-auction');
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'auction_public_marker' }, changed);
    channel.subscribe(s => {
      if (version !== channelVersion) return;
      if (s === 'SUBSCRIBED') {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
        reconnectDelay = 1000;
        setStatus('online');
        changed();   // also covers reconnects
      } else {
        setStatus(s === 'CLOSED' ? 'offline' : 'reconnecting');
        if (s === 'CLOSED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') scheduleReconnect(version);
      }
    });
  };
  const scheduleReconnect = version => {
    if (version !== channelVersion || reconnectTimer) return;
    const delay = reconnectDelay;
    reconnectDelay = Math.min(reconnectDelay * 2, 30000);
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null;
      if (version !== channelVersion) return;
      const staleChannel = channel;
      ++channelVersion; // Ignore callbacks from the channel being replaced.
      try {
        const result = await sb.removeChannel(staleChannel);
        if (result !== 'ok') console.warn('HypeDrop: stale Realtime channel removal returned', result);
      } catch (e) {
        console.error('HypeDrop: failed to remove stale Realtime channel.', e);
      }
      connectChannel();
    }, delay);
  };
  connectChannel();
  // Safety net for a missed event on bad Wi-Fi.
  setInterval(changed, 5000);

  return {
    kind: 'live',
    snapshot: () => rpc('get_state'),
    join: (nickname, token) => rpc('join_auction', { p_nickname: nickname, p_token: token || null }),
    bid: (token, amount) => rpc('place_bid', { p_token: token, p_amount: amount }),
    saveBrandCampaign: (token, creative) => rpc('save_brand_campaign', {
      p_token: token,
      p_brand_id: creative.brandName,
      p_promo_code: creative.promoCode,
      p_screen_slot: creative.slot,
      p_offer_type: creative.offerType || 'flash_deal'
    }),
    liveTopCampaign: bidderId => rpc('get_live_top_campaign', { p_bidder_id: bidderId }),
    winningBrandCampaign: bidderId => rpc('get_winning_brand_campaign', { p_bidder_id: bidderId }),
    authenticatePresenter: key => api('/api/presenter-session', { key }),
    presenterReady: () => api('/api/presenter-action', { action: 'status' }),
    start: () => presenterAction('start'),
    close: (force = false) => force
      ? api('/api/presenter-action', { action: 'close', force: true })
      : rpc('close_auction'),
    reset: () => presenterAction('reset'),
    setHypeMode: (source, autoOpen) => api('/api/presenter-action', { action: 'set_hype_mode', source, autoOpen }),
    setBalladGuard: enabled => api('/api/presenter-action', { action: 'set_ballad_guard', guardEnabled: !!enabled }),
    guardState: () => rpc('get_ballad_guard'),
    submitHypeScore: (source, hypeScore, deviceToken) => api('/api/hype-score', {
      hypeScore,
      timestamp: Date.now()
    }, {
      'X-Hype-Source': source,
      ...(deviceToken ? { 'X-Hype-Device': deviceToken } : {})
    }),
    hypeState: getHypeState,
    subscribeHype(fn) {
      let active = true;
      getHypeState().then(data => { if (active) fn(data); }).catch(() => {});
      const hypeChannel = sb.channel('hypedrop-hype-state')
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'hype_public_state', filter: 'id=eq.1' },
          payload => fn(payload.new))
        .subscribe();
      return () => {
        active = false;
        sb.removeChannel(hypeChannel);
      };
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    onStatus(fn) { statusFns.add(fn); fn(status); }
  };
}
