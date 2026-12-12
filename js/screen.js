// Projector page: lobby with QR → live leaderboard → sold/unsold takeover over the dotted stage (js/screen-stage.js).
// Presenter controls are always on screen: Space or Open bidding starts, Shift+R or Reset round resets.
// The first action asks for the presenter key unless ?key= gave it; a key that works is remembered in this browser.
import { pickBackend } from './backend.js';
import { errorCopy, esc, eur, money, leaderboard, ticker, timeLeftMs, clock, winnerRow } from './core.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const live = pickBackend();
// The presenter key: from ?key=, or remembered in this browser after it once worked.
const KEY_STORE = 'hypedrop-presenter-key';
const storedKey = () => { try { return localStorage.getItem(KEY_STORE); } catch (e) { return null; } };
let key = params.get('key') || storedKey();
const cfg = window.HD_CONFIG || {};

let state = null, offset = 0, shown = '', lastClose = 0, lastEnds = null, lastTopId = null, seq = 0;

/* ---------- QR ---------- */
function phoneUrl() {
  if (cfg.PUBLIC_URL) return cfg.PUBLIC_URL.replace(/\/$/, '') + '/bid';
  // Local static servers have no clean URLs, so keep the .html there.
  const local = /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname) || location.pathname.endsWith('.html');
  return location.origin + (local ? '/bid.html' : '/bid');
}
const url = phoneUrl();
const pretty = url.replace(/^https?:\/\//, '');
$('url').textContent = pretty;
$('urlSmall').textContent = pretty;
for (const id of ['qrBig', 'qrSmall']) {
  try { new QRCode($(id), { text: url, width: 640, height: 640, colorDark: '#000000', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M }); }
  catch (e) { $(id).textContent = pretty; }
}

/* ---------- data ---------- */
async function refresh() {
  const mine = ++seq;
  let snap;
  try { snap = await live.snapshot(); } catch (e) {
    console.warn('snapshot failed', e);
    if (!state) toast(errorCopy(e));   // nothing on screen yet: say why
    return;
  }
  if (mine !== seq) return;
  offset = Date.parse(snap.server_now) - Date.now();
  state = snap;
  render();
}
live.subscribe(refresh);
live.onStatus(st => {
  $('net').classList.toggle('on', st === 'online');
  $('netTxt').textContent = live.kind === 'none' ? 'Not connected' : st === 'online' ? 'Live' : st === 'offline' ? 'Offline' : 'Reconnecting';
});

/* ---------- views ---------- */
function viewOf(s) {
  if (s.auction.status === 'lobby') return 'lobby';
  if (s.auction.status === 'open') return 'live';
  return s.auction.winner_bid_id == null ? 'unsold' : 'sold';
}
function show(view) {
  if (view === shown) return;
  document.querySelectorAll('section[data-view]').forEach(el => { el.hidden = el.dataset.view !== view; });
  document.body.dataset.view = view;
  shown = view;
  if (view === 'live') { $('rows').innerHTML = ''; lastTopId = null; }
  hint();
}

function render() {
  if (!state) return;
  const view = viewOf(state);
  show(view);

  if (view === 'lobby') {
    const n = state.bidders.length;
    $('count').textContent = n;
    $('countTxt').textContent = n === 1 ? 'person in' : 'people in';
    $('names').innerHTML = state.bidders.slice(-14).reverse().map(b => '<li>' + esc(b.nickname) + '</li>').join('');
  }

  if (view === 'live') renderLive();

  if (view === 'sold') {
    const w = winnerRow(state);
    $('winName').textContent = w ? w.nickname : '';
    $('winAmt').innerHTML = w ? money(w.amount) : '';
    document.body.dataset.winner = w ? w.nickname : '';   // the stage lights the name up in its corner slots
  }
  tick();
}

function renderLive() {
  const rows = leaderboard(state).slice(0, 10);
  const list = $('rows');

  // FLIP: remember where each row was, re-render, then slide rows from old to new positions.
  const before = new Map([...list.children].map(li => [li.dataset.b, li.getBoundingClientRect().top]));
  list.innerHTML = rows.length ? rows.map((r, i) =>
    '<li class="row' + (i === 0 ? ' first' : '') + '" data-b="' + r.bidder_id + '" data-bid="' + r.id + '" data-at="' + Date.parse(r.created_at) + '">' +
    '<span class="rk">' + (i + 1) + '</span>' +
    '<span class="nm">' + esc(r.nickname) + '</span>' +
    '<span class="up' + (r.raise == null ? ' open' : '') + '">' + (r.raise == null ? 'Opening bid' : '+' + eur(r.raise)) + '</span>' +
    '<span class="am">' + eur(r.amount) + '</span>' +
    '<span class="ago"></span></li>').join('')
    : '<li class="empty">Bidding is open. First bid starts at ' + eur(state.auction.opening_bid) + '.</li>';
  for (const li of list.children) {
    const old = before.get(li.dataset.b);
    if (old === undefined) { if (before.size) li.classList.add('fresh'); continue; }
    const dy = old - li.getBoundingClientRect().top;
    if (dy) {
      li.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.2,.7,.2,1)' });
      if (dy > 0) li.classList.add('fresh');
    }
  }

  const top = rows[0];
  if (top) {
    $('topAmt').innerHTML = money(top.amount);
    $('topWho').textContent = top.nickname;
    if (lastTopId !== null && top.id !== lastTopId) { const el = $('topAmt'); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    lastTopId = top.id;
  } else {
    $('topAmt').innerHTML = money(state.auction.opening_bid);
    $('topWho').textContent = 'Opening bid';
  }

  $('tick').innerHTML = ticker(state, 6).map(b => '<li><span>' + esc(b.nickname) + '</span><b>' + eur(b.amount) + '</b></li>').join('');
}

function tick() {
  if (!state || shown !== 'live') return;
  const ms = timeLeftMs(state, offset);
  $('timer').textContent = clock(ms);
  $('timerWrap').classList.toggle('hot', ms < 10000);
  // A late bid pushed the end out: make that visible.
  if (lastEnds && state.auction.ends_at !== lastEnds && Date.parse(state.auction.ends_at) > Date.parse(lastEnds)) {
    const w = $('timerWrap'); w.classList.remove('ext'); void w.offsetWidth; w.classList.add('ext');
  }
  lastEnds = state.auction.ends_at;
  const now = Date.now() + offset;
  for (const li of $('rows').children) {
    const at = +li.dataset.at; if (!at) continue;
    li.querySelector('.ago').textContent = Math.max(0, Math.round((now - at) / 1000)) + 's ago';
  }
  if (ms === 0 && Date.now() - lastClose > 1000) { lastClose = Date.now(); live.close().catch(() => {}); }
}
setInterval(tick, 250);

/* ---------- presenter ---------- */
function hint() {
  $('presenter').hidden = !key;
  $('hintTxt').innerHTML = shown === 'lobby' ? '<kbd>Space</kbd> opens bidding &nbsp; <kbd>Shift</kbd>+<kbd>R</kbd> resets'
    : '<kbd>Shift</kbd>+<kbd>R</kbd> resets for the next round';
  $('startBtn').hidden = shown !== 'lobby';
}
hint();

// Runs a presenter action with the known key, or asks for one. A key that works is remembered;
// a rejected one is forgotten so the next action asks again.
async function asPresenter(run, question) {
  const k = key || (prompt('Presenter key') || '').trim();
  if (!k) return;
  if (question && !confirm(question)) return;
  try {
    await run(k);
  } catch (err) {
    if (err.message === 'BAD_KEY') setKey(null);
    throw err;
  }
  setKey(k);
}
function setKey(k) {
  key = k;
  try { k ? localStorage.setItem(KEY_STORE, k) : localStorage.removeItem(KEY_STORE); } catch (e) {}
  hint();
}
const openBidding = () => asPresenter(k => live.start(k));
const resetRound = () => asPresenter(k => live.reset(k), 'Reset the auction and remove everyone?');
for (const [id, action] of [['startBtn', openBidding], ['resetBtn', resetRound]]) {
  $(id).addEventListener('click', async e => {
    e.currentTarget.blur();   // so a later Space goes to the page shortcut, not to this button
    try { await action(); refresh(); } catch (err) { toast(errorCopy(err)); }
  });
}

let toastT = null;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 4000);
}

document.addEventListener('keydown', async e => {
  if (e.repeat) return;
  try {
    if (e.code === 'KeyR' && e.shiftKey) {
      e.preventDefault();
      await resetRound();
    } else if (e.code === 'Space' && shown === 'lobby') {
      e.preventDefault();
      await openBidding();
    } else if (e.code === 'KeyF') {
      document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
    } else return;
    refresh();
  } catch (err) {
    toast(errorCopy(err));
  }
});

refresh();
