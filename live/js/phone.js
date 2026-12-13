// Phone bidding page. Renders one view per phase from a get_state() snapshot.
import { pickBackend } from './backend.js';
import { errorCopy as copy, esc, eur, money, leaderboard, minNextBid, timeLeftMs, clock } from './core.js';

const $ = id => document.getElementById(id);
const live = pickBackend();
const ME_KEY = 'hypedrop-me-v3';
const STAGE_SLOTS = ['Outer Left', 'Main Left', 'Center Stage', 'Main Right', 'Outer Right'];
const OFFER_TYPES = ['flash_deal', 'stand_traffic', 'qr_activation'];
function normalizedSlot(slot) {
  if (STAGE_SLOTS.includes(slot)) return slot;
  return slot === 'Outer Wing' ? 'Outer Right' : 'Main Left';
}
function normalizedOfferType(type) {
  return OFFER_TYPES.includes(type) ? type : 'flash_deal';
}
function generatedPromo(name) {
  const stem = String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
  return (stem || 'DROP') + '30';
}

// A saved identity survives a reload: rejoining with its token returns the same bidder.
let me = null;
try { me = JSON.parse(localStorage.getItem(ME_KEY) || 'null'); } catch (e) {}
const saveMe = () => { try { me ? localStorage.setItem(ME_KEY, JSON.stringify(me)) : localStorage.removeItem(ME_KEY); } catch (e) {} };

let lastClose = 0, state = null, offset = 0, amount = 0, pending = false, lastTopId = null, wasTop = false, shown = '', connErr = false;
const sandbox = new URLSearchParams(location.search).get('sandbox') === '1';
let selectedBrandName = '', selectedSlot = 'Main Left', selectedPromoCode = 'DROP30', selectedOfferType = 'flash_deal', autoBidCap = 1200, autoBidEnabled = false;
let balladGuard = { enabled: false, paused_at: null }, autoBidPausedByGuard = false;
try {
  const pref = JSON.parse(localStorage.getItem('hypedrop-brand-prefs') || 'null');
  if (pref) {
    selectedBrandName = String(pref.brandName || pref.nickname || pref.brand || '').slice(0, 16);
    selectedSlot = normalizedSlot(pref.slot);
    selectedOfferType = normalizedOfferType(pref.offerType);
  }
} catch (e) {}
selectedPromoCode = generatedPromo(selectedBrandName);
if (selectedBrandName) $('nick').value = selectedBrandName;
document.querySelectorAll('.led-panel').forEach(panel => {
  panel.setAttribute('aria-pressed', panel.dataset.slot === selectedSlot ? 'true' : 'false');
});
$('selectedSlotName').textContent = selectedSlot;
$('promoPreview').textContent = selectedPromoCode;
document.querySelectorAll('[data-offer-type]').forEach(button => {
  button.setAttribute('aria-pressed', button.dataset.offerType === selectedOfferType ? 'true' : 'false');
});
let autoBidLastAttempt = 0;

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
const getMyCampaign = () => {
  try { return JSON.parse(localStorage.getItem('hypedrop-brand-prefs-' + me.bidderId) || 'null') ||
    JSON.parse(localStorage.getItem('hypedrop-brand-prefs') || 'null'); } catch (e) { return null; }
};
function updateJoinButton() {
  selectedBrandName = $('nick').value.trim().slice(0, 16);
  selectedPromoCode = generatedPromo(selectedBrandName);
  $('promoPreview').textContent = selectedPromoCode;
  $('joinBtn').disabled = live.kind === 'none' || !selectedBrandName;
  $('joinBtn').textContent = selectedBrandName ? 'Join the auction' : 'Enter a name to continue';
}
function mode(s) {
  if (!me) return s.auction.status === 'closed' ? 'closedWaiting' : 'join';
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
  if (!me && state) {
    updateJoinButton();
  }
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
    const creative = getMyCampaign();
    const campaignName = creative && (creative.brandName || creative.brand_name);
    $('wName').textContent = campaignName ? campaignName + ' campaign' : "You're in, " + me.nickname;
    $('wBudget').innerHTML = money(me.budget);
    const n = state.bidders.length;
    $('wCount').textContent = n === 1 ? 'One brand campaign queued' : n + ' brand campaigns queued';
  }
  if (view === 'closedWaiting') {
    const winner = rows.find(r => r.id === state.auction.winner_bid_id);
    $('closedSummary').textContent = winner ? winner.nickname + ' won ' + eur(winner.amount) : 'This round closed without a winner.';
  }

  if (view === 'live') renderLive(rows, top);

  if (view === 'won') {
    $('wonAmt').innerHTML = money(winner.amount);
    const creative = getMyCampaign();
    $('wonPromo').textContent = 'Crowd promo code: ' + (creative ? creative.promoCode : 'Not set');
  }
  if (view === 'lost') {
    $('lostWho').textContent = winner.nickname + ' took the 15s drop with ' + eur(winner.amount);
  }
  tick();
}

function renderLive(rows, top) {
  const min = minNext(state, top);
  const mineTop = !!top && top.bidder_id === me.bidderId;
  const paused = !!balladGuard.enabled;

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
  $('minus').disabled = paused || broke || mineTop || amount - 10 < min;
  $('plus').disabled = paused || broke || mineTop || amount + 10 > me.budget;
  $('minus50').disabled = paused || broke || mineTop || amount - 50 < min;
  $('minus100').disabled = paused || broke || mineTop || amount - 100 < min;
  $('plus50').disabled = paused || broke || mineTop || amount + 50 > me.budget;
  $('plus100').disabled = paused || broke || mineTop || amount + 100 > me.budget;
  $('bidBtn').hidden = mineTop;
  $('holding').hidden = !mineTop;
  $('bidBtn').disabled = pending || broke || paused;
  $('bidBtn').textContent = paused ? 'Paused for artist moment' : broke ? 'Out of budget' : pending ? 'Bidding…' : 'Bid ' + eur(amount);
  if (paused) $('msg').textContent = 'Bidding is paused to protect the artist moment.';
  else if ($('msg').textContent === 'Bidding is paused to protect the artist moment.') $('msg').textContent = '';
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
  const pausedAt = typeof balladGuard.paused_at === 'number' ? balladGuard.paused_at : Date.parse(balladGuard.paused_at);
  const ms = balladGuard.enabled && Number.isFinite(pausedAt)
    ? Math.max(0, Date.parse(state.auction.ends_at) - pausedAt)
    : timeLeft(state);
  $('timer').textContent = clock(ms);
  // At zero, ask the server to close. It refuses until its own clock agrees, so retrying is safe.
  if (!balladGuard.enabled && ms === 0 && Date.now() - lastClose > 1000) { lastClose = Date.now(); live.close().catch(() => {}); }
  $('timerWrap').classList.toggle('hot', ms < 10000);
}
setInterval(tick, 250);

/* ---------- actions ---------- */
function selectSlot(slot) {
  selectedSlot = normalizedSlot(slot);
  document.querySelectorAll('.led-panel').forEach(panel => {
    panel.setAttribute('aria-pressed', panel.dataset.slot === selectedSlot ? 'true' : 'false');
  });
  $('selectedSlotName').textContent = selectedSlot;
}
document.querySelectorAll('.led-panel').forEach(panel => {
  panel.addEventListener('click', () => selectSlot(panel.dataset.slot));
  panel.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectSlot(panel.dataset.slot);
    }
  });
});
document.querySelectorAll('[data-offer-type]').forEach(button => {
  button.addEventListener('click', () => {
    selectedOfferType = normalizedOfferType(button.dataset.offerType);
    document.querySelectorAll('[data-offer-type]').forEach(option => {
      option.setAttribute('aria-pressed', option === button ? 'true' : 'false');
    });
  });
});
$('nick').addEventListener('input', updateJoinButton);
$('switchBrand').addEventListener('click', () => {
  try { localStorage.removeItem(ME_KEY); } catch (e) {}
  try { localStorage.removeItem('hypedrop-brand-prefs'); } catch (e) {}
  me = null;
  saveMe();
  location.reload();
});
$('autoBidToggle').addEventListener('change', e => {
  autoBidEnabled = e.target.checked;
  if (autoBidEnabled) {
    autoBidCap = Math.max(500, Number($('autoBidCap').value) || 1200);
    $('autoBidPill').hidden = false;
    $('autoBidPill').textContent = 'Auto-bidding up to ' + eur(autoBidCap);
    $('autoBidCancel').hidden = false;
  } else {
    $('autoBidPill').hidden = true;
    $('autoBidCancel').hidden = true;
  }
});
$('autoBidCap').addEventListener('input', () => {
  if (autoBidEnabled) {
    autoBidCap = Math.max(500, Number($('autoBidCap').value) || 1200);
    $('autoBidPill').textContent = 'Auto-bidding up to ' + eur(autoBidCap);
  }
});
$('autoBidCancel').addEventListener('click', () => {
  autoBidEnabled = false;
  $('autoBidToggle').checked = false;
  $('autoBidPill').hidden = true;
  $('autoBidCancel').hidden = true;
});
$('nick').addEventListener('input', () => { $('joinErr').textContent = ''; });
$('joinForm').addEventListener('submit', async e => {
  e.preventDefault();
  const nick = $('nick').value.trim().slice(0, 16);
  if (!nick) {
    $('joinErr').textContent = 'Enter your name or brand to join.';
    return;
  }
  selectedBrandName = nick;
  selectedPromoCode = generatedPromo(nick);
  $('promoPreview').textContent = selectedPromoCode;
  $('joinBtn').disabled = true; $('joinBtn').textContent = 'Joining…';
  try {
    const r = await live.join(nick, me && me.token);
    me = { token: r.token, bidderId: r.bidder_id, nickname: r.nickname, budget: r.budget };
    saveMe();
    const creative = {
      brandName: selectedBrandName,
      promoCode: selectedPromoCode,
      slot: selectedSlot,
      offerType: selectedOfferType,
      bidderId: r.bidder_id,
      nickname: r.nickname
    };
    try {
      localStorage.setItem('hypedrop-brand-prefs-' + r.bidder_id, JSON.stringify(creative));
      localStorage.setItem('hypedrop-brand-prefs', JSON.stringify(creative));
    } catch (e) {}
    if (typeof live.saveBrandCampaign === 'function') {
      try { await live.saveBrandCampaign(me.token, creative); }
      catch (error) {
        console.warn('Campaign metadata did not sync to the stage; apply the brand campaign SQL migration.', error);
      }
    }
    await refresh();
  } catch (err) {
    $('joinErr').textContent = copy(err);
  } finally {
    updateJoinButton();
  }
});

$('minus').addEventListener('click', () => { amount = Math.max(minNext(state, board(state)[0] || null), amount - 10); $('msg').textContent = ''; render(); });
$('plus').addEventListener('click', () => { amount = Math.min(me ? me.budget : amount, amount + 10); $('msg').textContent = ''; render(); });
$('minus50').addEventListener('click', () => { amount = Math.max(minNext(state, board(state)[0] || null), amount - 50); $('msg').textContent = ''; render(); });
$('plus50').addEventListener('click', () => { amount = Math.min(me ? me.budget : amount, amount + 50); $('msg').textContent = ''; render(); });
$('minus100').addEventListener('click', () => { amount = Math.max(minNext(state, board(state)[0] || null), amount - 100); $('msg').textContent = ''; render(); });
$('plus100').addEventListener('click', () => { amount = Math.min(me ? me.budget : amount, amount + 100); $('msg').textContent = ''; render(); });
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
if (typeof live.guardState === 'function') {
  setInterval(() => {
    live.guardState().then(guard => {
      const changed = !!balladGuard.enabled !== !!guard.enabled;
      balladGuard = guard;
      if (!balladGuard.enabled) autoBidPausedByGuard = false;
      if (changed && state) render();
    }).catch(() => {});
  }, 1500);
}
setInterval(async () => {
  if (!state || !me) return;
  if (state.auction.status !== 'open') {
    if (autoBidEnabled) {
      autoBidEnabled = false;
      $('autoBidToggle').checked = false;
      $('autoBidPill').hidden = true;
      $('autoBidCancel').hidden = true;
    }
    return;
  }
  if (!autoBidEnabled || pending || balladGuard.enabled || autoBidPausedByGuard) return;
  if (Date.now() - autoBidLastAttempt < 500) return;
  const rows = leaderboard(state);
  const top = rows[0];
  if (top && top.bidder_id === me.bidderId) return;
  const target = top ? top.amount + state.auction.min_raise : state.auction.opening_bid;
  if (target > me.budget || target > autoBidCap) {
    autoBidEnabled = false;
    $('autoBidToggle').checked = false;
    $('autoBidPill').hidden = true;
    $('autoBidCancel').hidden = true;
    $('msg').textContent = 'Auto-bid stopped at the budget or maximum cap.';
    return;
  }
  pending = true;
  autoBidLastAttempt = Date.now();
  try { await live.bid(me.token, target); await refresh(); } catch (e) {
    const code = e && e.message;
    if (code === 'AD_PAUSED') autoBidPausedByGuard = true;
    if (code === 'AUCTION_ENDED' || code === 'OVER_BUDGET' || code === 'AUCTION_NOT_OPEN' || code === 'AUCTION_CLOSED' || code === 'UNKNOWN_BIDDER') {
      autoBidEnabled = false;
      $('autoBidToggle').checked = false;
      $('autoBidPill').hidden = true;
      $('autoBidCancel').hidden = true;
    }
    $('msg').textContent = copy(e);
  } finally { pending = false; }
}, 1200);
refresh();