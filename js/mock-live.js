// In-browser stand-in for the Supabase backend, used for demos and UI work.
// Same surface the real client will have: snapshot(), join(), bid(), subscribe().
// The snapshot has the same shape as the SQL get_state():
//   { server_now, auction: { status, opening_bid, min_raise, duration_s, snipe_s, started_at, ends_at, winner_bid_id },
//     bidders: [{ id, nickname, joined_at }], bids: [{ id, bidder_id, amount, created_at }] }
// Errors are thrown as Error(code) with the same codes the SQL raises.

const BOT_NAMES = ['mara.k', 'DJ Toast', 'Andrei', 'ioana_s', 'bassface', 'Vlad', 'neon cat', 'Teo'];
const BLOCKED = ['fuck', 'shit', 'cunt', 'bitch', 'dick', 'pula', 'pizda', 'muie', 'cacat', 'futu'];

export function createMockLive({ seconds = 45, autoStartMs = 4000, bots = true } = {}) {
  const listeners = new Set();
  const priv = new Map(); // token -> { id, budget, bot, limit }
  let S, bidderSeq, bidSeq, startTimer = null;

  function fresh() {
    S = {
      auction: { status: 'lobby', opening_bid: 500, min_raise: 10, duration_s: seconds, snipe_s: 10, started_at: null, ends_at: null, winner_bid_id: null },
      bidders: [], bids: []
    };
    priv.clear(); bidderSeq = 1; bidSeq = 1;
    clearTimeout(startTimer); startTimer = null;
  }
  fresh();

  const emit = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
  const iso = t => new Date(t).toISOString();
  const budget = () => 1000 + Math.floor(Math.random() * 41) * 100;

  function best() {
    let top = null;
    for (const b of S.bids) if (!top || b.amount > top.amount) top = b;
    return top;
  }
  function minNext() {
    const top = best();
    return top ? top.amount + S.auction.min_raise : S.auction.opening_bid;
  }

  function addBidder(nickname, { bot = false } = {}) {
    let nick = String(nickname || '').trim();
    if (nick.length < 1 || nick.length > 16) throw new Error('NICK_INVALID');
    const flat = nick.toLowerCase().replace(/[^a-z]/g, '');
    if (BLOCKED.some(w => flat.includes(w))) throw new Error('NICK_BLOCKED');
    if (S.auction.status === 'closed') throw new Error('AUCTION_CLOSED');
    const taken = new Set(S.bidders.map(b => b.nickname.toLowerCase()));
    if (taken.has(nick.toLowerCase())) {
      let n = 2; while (taken.has((nick + ' ' + n).toLowerCase())) n++;
      nick = nick + ' ' + n;
    }
    const id = bidderSeq++;
    const token = 'tok-' + id + '-' + Math.random().toString(36).slice(2, 8);
    const b = budget();
    priv.set(token, { id, budget: b, bot, limit: bot ? Math.round(b * (0.45 + Math.random() * 0.5) / 10) * 10 : b });
    S.bidders.push({ id, nickname: nick, joined_at: iso(Date.now()) });
    return { token, bidder_id: id, nickname: nick, budget: b };
  }

  function placeBid(token, amount) {
    const me = priv.get(token);
    if (!me) throw new Error('UNKNOWN_BIDDER');
    const a = S.auction, now = Date.now();
    if (a.status !== 'open') throw new Error('AUCTION_NOT_OPEN');
    if (now >= Date.parse(a.ends_at)) throw new Error('AUCTION_ENDED');
    if (!Number.isInteger(amount) || amount % 10 !== 0) throw new Error('BID_NOT_STEP');
    const top = best();
    if (top && top.bidder_id === me.id) throw new Error('ALREADY_TOP');
    if (amount < minNext()) throw new Error('BID_TOO_LOW');
    if (amount > me.budget) throw new Error('OVER_BUDGET');
    S.bids.push({ id: bidSeq++, bidder_id: me.id, amount, created_at: iso(now) });
    if (Date.parse(a.ends_at) - now < a.snipe_s * 1000) a.ends_at = iso(now + a.snipe_s * 1000);
  }

  function start() {
    if (S.auction.status !== 'lobby') return;
    const now = Date.now();
    Object.assign(S.auction, { status: 'open', started_at: iso(now), ends_at: iso(now + S.auction.duration_s * 1000) });
    emit();
  }
  function close() {
    const top = best();
    Object.assign(S.auction, { status: 'closed', winner_bid_id: top ? top.id : null });
    emit();
  }

  // Simulated crowd: a few bots join the lobby, then bid with their own limits.
  let botTokens = [];
  function seedBots() {
    botTokens = [];
    if (!bots) return;
    BOT_NAMES.slice(0, 6).forEach((n, i) => setTimeout(() => {
      if (S.auction.status === 'closed') return;
      try { botTokens.push(addBidder(n, { bot: true }).token); emit(); } catch (e) {}
    }, 600 + i * 900 + Math.random() * 600));
  }
  seedBots();

  setInterval(() => {
    const a = S.auction;
    if (a.status !== 'open') return;
    const left = Date.parse(a.ends_at) - Date.now();
    if (left <= 0) { close(); return; }
    // Bots go quiet in the last 7 s so rounds end on time and a late human bid can win.
    if (left < 7000 || !botTokens.length || Math.random() > 0.11) return;
    const top = best();
    const ready = botTokens.filter(t => { const p = priv.get(t); return p && (!top || top.bidder_id !== p.id) && minNext() <= p.limit; });
    if (!ready.length) return;
    const t = ready[Math.floor(Math.random() * ready.length)];
    const extra = [0, 0, 0, 10, 20, 50][Math.floor(Math.random() * 6)];
    const amount = Math.min(priv.get(t).limit, minNext() + extra);
    try { placeBid(t, amount); emit(); } catch (e) {}
  }, 250);

  return {
    kind: 'demo',
    async snapshot() {
      return JSON.parse(JSON.stringify({ server_now: iso(Date.now()), ...S }));
    },
    async join(nickname) {
      const r = addBidder(nickname);
      if (autoStartMs && S.auction.status === 'lobby' && !startTimer) startTimer = setTimeout(start, autoStartMs);
      emit();
      return r;
    },
    async bid(token, amount) { placeBid(token, amount); emit(); },
    async start() { if (S.auction.status !== 'lobby') throw new Error('AUCTION_NOT_LOBBY'); start(); },
    async close() {},   // the demo closes itself when the timer runs out
    async reset() { fresh(); seedBots(); emit(); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    onStatus(fn) { fn('online'); }
  };
}
