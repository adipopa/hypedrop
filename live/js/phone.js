// Phone bidding page. Renders one view per phase from a get_state() snapshot.
import { pickBackend } from './backend.js';
import { errorCopy as copy, esc, eur, money, leaderboard, minNextBid, timeLeftMs, clock } from './core.js';

const $ = id => document.getElementById(id);
const live = pickBackend();
const ME_KEY = 'hypedrop-me-v3';

// A saved identity survives a reload: rejoining with its token returns the same bidder.
let me = null;
try { me = JSON.parse(localStorage.getItem(ME_KEY) || 'null'); } catch (e) {}
const saveMe = () => { try { me ? localStorage.setItem(ME_KEY, JSON.stringify(me)) : localStorage.removeItem(ME_KEY); } catch (e) {} };

let lastClose = 0, state = null, offset = 0, amount = 0, pending = false, lastTopId = null, wasTop = false, shown = '', connErr = false;

// The presenter reset the auction: drop our bidder and everything we remembered about the last round.
function forget() {
  me = null; saveMe(); amount = 0; lastTopId = null; wasTop = false;
  document.body.classList.remove('winning', 'outbid');
  $('nick').value = ''; $('joinBtn').disabled = true; $('msg').textContent = '';
}

/* ---------- derived views ---------- */
const board = leaderboard;
const timeLeft = s => timeLeftMs(s, offset);
const minNext = minNextBid;
function mode(s) {
  if (!me) return 'join';
  if (s.auction.status === 'lobby') return 'waiting';
  if (s.auction.status === 'open') return 'live';
  const w = s.bids.find(b => b.id === s.auction.winner_bid_id);
  if (!w) return 'unsold';
  return w.bidder_id === me.bidderId ? 'won' : 'lost';
}

/* ---------- data ---------- */
let seq = 0;
async function refresh() {
  const mine = ++seq;
  let snap;
  try { snap = await live.snapshot(); } catch (e) {
    console.warn('snapshot failed', e);
    // Nothing loaded yet: show Join with the reason instead of a blank page.
    if (!state) { show('join'); $('joinErr').textContent = copy(e); connErr = true; }
    return;
  }
  if (mine !== seq) return; // a newer snapshot is already on its way
  offset = Date.parse(snap.server_now) - Date.now();
  state = snap;
  if (connErr) { connErr = false; $('joinErr').textContent = ''; }
  // After a reset our bidder is gone: back to Join.
  if (me && !state.bidders.some(b => b.id === me.bidderId)) forget();
  render();
}
live.subscribe(refresh);

/* ---------- views ---------- */
const themeMeta = document.querySelector('meta[name="theme-color"]');
const wonBackground = getComputedStyle(document.documentElement).getPropertyValue('--won-bg').trim();
function show(view) {
  if (view === shown) return;
  document.querySelectorAll('section[data-view], .dock[data-view]').forEach(el => { el.hidden = el.dataset.view !== view; });
  document.body.dataset.view = view;
  if (view !== 'live') document.body.classList.remove('winning', 'outbid');
  document.documentElement.style.background = '#050506';
  if (themeMeta) themeMeta.content = view === 'won' ? wonBackground : '#000000';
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
  document.body.dataset.winner = (view === 'won' || view === 'lost') && winner ? winner.nickname : '';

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
  const ms = timeLeft(state);
  $('timer').textContent = clock(ms);
  // At zero, ask the server to close. It refuses until its own clock agrees, so retrying is safe.
  if (ms === 0 && Date.now() - lastClose > 1000) { lastClose = Date.now(); live.close().catch(() => {}); }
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

live.onStatus(st => {
  $('net').classList.toggle('on', st === 'online');
  $('netTxt').textContent = live.kind === 'none' ? 'Not connected' : st === 'online' ? 'Live' : st === 'offline' ? 'Offline' : 'Reconnecting';
});
refresh();