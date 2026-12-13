// Pure helpers shared by the phone and the projector. Input is a get_state() snapshot.

export const ERRORS = {
  NICK_INVALID: 'Use 1 to 16 characters.',
  NICK_BLOCKED: 'Pick a different nickname.',
  AUCTION_CLOSED: 'This auction has closed. Wait for the next one.',
  UNKNOWN_BIDDER: 'Your spot was reset. Join again.',
  AUCTION_NOT_OPEN: 'Bidding is not open yet.',
  AUCTION_ENDED: 'Too late, the timer ran out.',
  AUCTION_NOT_ENDED: 'The timer is still running.',
  AUCTION_NOT_LOBBY: 'The auction already started. Reset it first.',
  BID_NOT_STEP: 'Bids go up in steps of 10 €.',
  BID_TOO_LOW: 'Someone got there first. Your amount moved up.',
  OVER_BUDGET: "That's more than your budget.",
  ALREADY_TOP: 'You already have the top bid.',
  AD_PAUSED: 'Bidding is paused to protect the artist moment.',
  BAD_KEY: 'Wrong presenter key.',
  AUTH_REQUIRED: 'Presenter session expired. Enter the key again.',
  SERVER_NOT_CONFIGURED: 'Server secrets are not configured.',
  NOT_CONFIGURED: "The auction isn't connected yet."
};
export const errorCopy = err => ERRORS[err && err.message] || 'Could not reach the auction. Try again.';

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const eur = n => Math.round(n).toLocaleString('en-US') + ' €';
export const money = n => '<span class="n">' + Math.round(n).toLocaleString('en-US') + '</span><span class="cur">€</span>';

// One row per bidder (their best bid), highest first. Each row knows how much it raised
// over the top bid it beat ("raise"), or null when it was the opening bid.
export function leaderboard(s) {
  const names = new Map(s.bidders.map(b => [b.id, b.nickname]));
  const raiseOf = new Map();
  let running = null;
  for (const b of [...s.bids].sort((x, y) => x.id - y.id)) {
    raiseOf.set(b.id, running === null ? null : b.amount - running);
    if (running === null || b.amount > running) running = b.amount;
  }
  const best = new Map();
  for (const b of s.bids) {
    const cur = best.get(b.bidder_id);
    if (!cur || b.amount > cur.amount) best.set(b.bidder_id, b);
  }
  return [...best.values()]
    .sort((a, b) => b.amount - a.amount || a.id - b.id)
    .map(b => ({ ...b, nickname: names.get(b.bidder_id) || '?', raise: raiseOf.get(b.id) }));
}

// Every bid, newest first, with the bidder's name.
export function ticker(s, n = 8) {
  const names = new Map(s.bidders.map(b => [b.id, b.nickname]));
  return [...s.bids].sort((a, b) => b.id - a.id).slice(0, n).map(b => ({ ...b, nickname: names.get(b.bidder_id) || '?' }));
}

export const minNextBid = (s, top) => top ? top.amount + s.auction.min_raise : s.auction.opening_bid;
export const timeLeftMs = (s, offset) => s.auction.ends_at ? Math.max(0, Date.parse(s.auction.ends_at) - (Date.now() + offset)) : 0;
export const clock = ms => { const t = Math.ceil(ms / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
export const winnerRow = s => {
  if (s.auction.winner_bid_id == null) return null;
  return leaderboard(s).find(r => r.id === s.auction.winner_bid_id) || null;
};
