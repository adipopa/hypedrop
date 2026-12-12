// Phone bidding page. Renders one view per phase from a get_state()-shaped snapshot.
// Runs on the in-browser mock until the Supabase client is wired in (same surface).
import { createMockLive } from './mock-live.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const live = createMockLive({ seconds: +params.get('seconds') || 45 });
const ME_KEY = 'hypedrop-me-v3';

const ERRORS = {
  NICK_INVALID: 'Use 1 to 16 characters.',
  NICK_BLOCKED: 'Pick a different nickname.',
  AUCTION_CLOSED: 'This auction has closed. Wait for the next one.',
  UNKNOWN_BIDDER: 'Your spot was reset. Join again.',
  AUCTION_NOT_OPEN: 'Bidding is not open yet.',
  AUCTION_ENDED: 'Too late, the timer ran out.',
  BID_NOT_STEP: 'Bids go up in steps of 10 €.',
  BID_TOO_LOW: 'Someone got there first. Your amount moved up.',
  OVER_BUDGET: "That's more than your budget.",
  ALREADY_TOP: "You already have the top bid."
};
const copy = err => ERRORS[err && err.message] || 'Could not reach the auction. Try again.';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = n => Math.round(n).toLocaleString('en-US') + ' €';
const money = n => '<span class="n">' + Math.round(n).toLocaleString('en-US') + '</span><span class="cur">€</span>';

let me = null;
try { me = JSON.parse(localStorage.getItem(ME_KEY) || 'null'); } catch (e) {}
const saveMe = () => { try { me ? localStorage.setItem(ME_KEY, JSON.stringify(me)) : localStorage.removeItem(ME_KEY); } catch (e) {} };

let state = null, offset = 0, amount = 0, pending = false, lastTopId = null, wasTop = false, shown = '';

/* ---------- derived views ---------- */
function board(s) {
  const best = new Map();
  for (const b of s.bids) {
    const cur = best.get(b.bidder_id);
    if (!cur || b.amount > cur.amount) best.set(b.bidder_id, b);
  }
  const names = new Map(s.bidders.map(b => [b.id, b.nickname]));
  return [...best.values()]
    .sort((a, b) => b.amount - a.amount || Date.parse(a.created_at) - Date.parse(b.created_at))
    .map(b => ({ ...b, nickname: names.get(b.bidder_id) || '?' }));
}
const timeLeft = s => s.auction.ends_at ? Math.max(0, Date.parse(s.auction.ends_at) - (Date.now() + offset)) : 0;
const minNext = (s, top) => top ? top.amount + s.auction.min_raise : s.auction.opening_bid;
function mode(s) {
  if (!me) return 'join';
  if (s.auction.status === 'lobby') return 'waiting';
  if (s.auction.status === 'open') return 'live';
  const w = s.bids.find(b => b.id === s.auction.winner_bid_id);
  if (!w) return 'unsold';
  return w.bidder_id === me.bidderId ? 'won' : 'lost';
}

/* ---------- data ---------- */
async function refresh() {
  const snap = await live.snapshot();
  offset = Date.parse(snap.server_now) - Date.now();
  state = snap;
  // After a reset (or a fresh backend) our bidder is gone: back to Join.
  if (me && !state.bidders.some(b => b.id === me.bidderId)) { me = null; saveMe(); }
  render();
}
live.subscribe(refresh);

/* ---------- views ---------- */
function show(view) {
  if (view === shown) return;
  document.querySelectorAll('section[data-view], .dock[data-view]').forEach(el => { el.hidden = el.dataset.view !== view; });
  document.body.dataset.view = view;
  shown = view;
  if (view === 'join') setTimeout(() => $('nick').focus(), 50);
  if (view === 'won') { try { navigator.vibrate && navigator.vibrate([120, 60, 240]); } catch (e) {} }
}

function render() {
  if (!state) return;
  const view = mode(state);
  show(view);
  const rows = board(state), top = rows[0] || null;
  const winner = rows.find(r => r.id === state.auction.winner_bid_id);

  if (view === 'waiting') {
    $('wName').textContent = "You're in, " + me.nickname;
    $('wBudget').innerHTML = money(me.budget);
    const n = state.bidders.length;
    $('wCount').textContent = n === 1 ? 'Just you so far' : n + ' people in';
  }

  if (view === 'live') renderLive(rows, top);

  if (view === 'won') {
    $('wonAmt').innerHTML = money(winner.amount);
  }
  if (view === 'lost') {
    $('lostWho').textContent = winner.nickname + ' won';
    $('lostAmt').innerHTML = money(winner.amount);
    const mine = rows.find(r => r.bidder_id === me.bidderId);
    $('lostMine').textContent = mine ? 'Your best bid was ' + eur(mine.amount) + '.' : "You didn't bid this round.";
  }
  tick();
}

function renderLive(rows, top) {
  const min = minNext(state, top);
  const mineTop = !!top && top.bidder_id === me.bidderId;

  // Hero: the current top bid.
  if (top) {
    $('topAmt').innerHTML = money(top.amount);
    $('topWho').textContent = mineTop ? 'by you' : 'by ' + top.nickname;
  } else {
    $('topAmt').innerHTML = money(state.auction.opening_bid);
    $('topWho').textContent = 'Opening bid. Be the first.';
  }
  if (top && top.id !== lastTopId && lastTopId !== null) {
    const el = $('topAmt'); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  }
  if (wasTop && !mineTop) {
    document.body.classList.remove('outbid'); void document.body.offsetWidth; document.body.classList.add('outbid');
    try { navigator.vibrate && navigator.vibrate(90); } catch (e) {}
    $('msg').textContent = 'You were outbid. Your amount moved up.';
  }
  lastTopId = top ? top.id : lastTopId === null ? 0 : lastTopId;
  wasTop = mineTop;
  document.body.classList.toggle('winning', mineTop);

  // Stepper: never below the minimum, never above the budget.
  if (amount < min) amount = min;
  if (amount > me.budget) amount = me.budget;
  const broke = min > me.budget;
  $('amt').innerHTML = money(broke ? min : amount);
  $('minus').disabled = broke || mineTop || amount - 10 < min;
  $('plus').disabled = broke || mineTop || amount + 10 > me.budget;
  $('bidBtn').hidden = mineTop;
  $('holding').hidden = !mineTop;
  $('bidBtn').disabled = pending || broke;
  $('bidBtn').textContent = broke ? 'Out of budget' : pending ? 'Bidding…' : 'Bid ' + eur(amount);
  $('budget').textContent = 'Budget ' + eur(me.budget);

  // Mini leaderboard, top 5.
  $('board').innerHTML = rows.length
    ? rows.slice(0, 5).map((r, i) =>
        '<li class="' + (r.bidder_id === me.bidderId ? 'me' : '') + '"><span class="rk">' + (i + 1) + '</span><span class="nm">' +
        esc(r.nickname) + (r.bidder_id === me.bidderId ? ' (you)' : '') + '</span><span class="am">' + eur(r.amount) + '</span></li>').join('')
    : '<li class="empty">No bids yet.</li>';
}

function tick() {
  if (!state || shown !== 'live') return;
  const ms = timeLeft(state), s = Math.ceil(ms / 1000);
  $('timer').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  $('timerWrap').classList.toggle('hot', ms < 10000);
}
setInterval(tick, 250);

/* ---------- actions ---------- */
$('nick').addEventListener('input', () => { $('joinBtn').disabled = !$('nick').value.trim(); $('joinErr').textContent = ''; });
$('joinForm').addEventListener('submit', async e => {
  e.preventDefault();
  const nick = $('nick').value.trim();
  if (!nick) return;
  $('joinBtn').disabled = true; $('joinBtn').textContent = 'Joining…';
  try {
    const r = await live.join(nick, me && me.token);
    me = { token: r.token, bidderId: r.bidder_id, nickname: r.nickname, budget: r.budget };
    saveMe();
    await refresh();
  } catch (err) {
    $('joinErr').textContent = copy(err);
  } finally {
    $('joinBtn').disabled = !$('nick').value.trim(); $('joinBtn').textContent = 'Join';
  }
});

$('minus').addEventListener('click', () => { amount -= 10; $('msg').textContent = ''; render(); });
$('plus').addEventListener('click', () => { amount += 10; $('msg').textContent = ''; render(); });
$('bidBtn').addEventListener('click', async () => {
  if (pending || !me) return;
  pending = true; $('msg').textContent = ''; render();
  try {
    await live.bid(me.token, amount);
  } catch (err) {
    $('msg').textContent = copy(err);
  } finally {
    pending = false;
    await refresh();
  }
});

document.querySelectorAll('[data-again]').forEach(b => b.addEventListener('click', () => {
  me = null; saveMe(); amount = 0; lastTopId = null; wasTop = false;
  document.body.classList.remove('winning', 'outbid');
  $('nick').value = ''; $('joinBtn').disabled = true; $('msg').textContent = '';
  live.reset();
}));

$('net').classList.add('on');
$('netTxt').textContent = live.kind === 'demo' ? 'Demo' : 'Live';
document.querySelectorAll('[data-again]').forEach(b => { b.hidden = live.kind !== 'demo'; });
refresh();
