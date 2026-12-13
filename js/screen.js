// Projector page: lobby with QR → live leaderboard → sold/unsold takeover over the dotted stage (js/screen-stage.js).
// Presenter controls are always on screen: Space or Open bidding starts, Shift+R or Reset round resets.
// Presenter actions use a short-lived HttpOnly session from the same-origin API.
import { pickBackend } from './backend.js';
import { errorCopy, esc, eur, money, leaderboard, timeLeftMs, clock, winnerRow } from './core.js';
import { simulationScore } from './hype-score.mjs';
import { AudioHypeMonitor } from './hype-sensors.js';

const $ = id => document.getElementById(id);
const live = pickBackend();
const cfg = window.HD_CONFIG || {};

let state = null, offset = 0, shown = '', lastClose = 0, lastEnds = null, lastTopId = null, seq = 0;
let soldCreativeKey = '', soldSince = 0;
const sandbox = new URLSearchParams(location.search).get('sandbox') === '1';
let presenter = sandbox;
let hypeState = null, sourceReady = false, lastHypePost = 0, hypePostPending = false;
let audioMonitor = null, audioActive = false;
let balladGuard = { enabled: false, paused_at: null }, guardBusy = false, guardReadFailed = false;
let liveCampaignBidder = '', liveCampaignOffer = 'flash_deal', liveCampaignReadFailed = false;
const VENUES = {
  beach: { name: 'Beach, Please! Main', crowd: 155000, ledArea: 1100 },
  nibiru: { name: 'NIBIRU Night', crowd: 42000, ledArea: 1100 },
  demo: { name: 'Demo Room', crowd: 1000, ledArea: 1100 }
};
let venueKey = 'beach';
try {
  const savedVenue = localStorage.getItem('hypedrop-venue-profile');
  if (savedVenue && VENUES[savedVenue]) venueKey = savedVenue;
} catch (e) {}
const venueSelect = $('venueProfile');
venueSelect.value = venueKey;
function currentVenue() { return VENUES[venueKey] || VENUES.beach; }
function offerName(type) {
  return ({ flash_deal: 'Flash Deal', stand_traffic: 'Fast-Lane Stand Visit', qr_activation: 'QR Spin / Activation' })[type] || 'Flash Deal';
}
function offerLine(type, promo) {
  if (type === 'stand_traffic') return 'VISIT STAND NOW · SCAN QR';
  if (type === 'qr_activation') return 'SCAN TO UNLOCK · VIP PERK';
  return 'CODE: ' + promo + ' · -30% NEXT 30 MIN';
}
function updateLiveCampaign(top) {
  const bidder = top ? String(top.bidder_id) : '';
  if (bidder === liveCampaignBidder) return;
  liveCampaignBidder = bidder;
  liveCampaignOffer = 'flash_deal';
  if (!top) return;
  const local = localCreative(top.bidder_id);
  if (local) {
    liveCampaignOffer = local.offerType || local.offer_type || 'flash_deal';
    return;
  }
  if (typeof live.liveTopCampaign === 'function') {
    live.liveTopCampaign(top.bidder_id).then(campaign => {
      if (liveCampaignBidder !== bidder || !campaign) return;
      liveCampaignOffer = campaign.offer_type || campaign.offerType || 'flash_deal';
      if (state && shown === 'live') updateEconomics(leaderboard(state)[0]?.amount || state.auction.opening_bid, false);
    }).catch(error => {
      if (!liveCampaignReadFailed) console.warn('Live campaign mode unavailable; apply the campaign offer SQL migration.', error);
      liveCampaignReadFailed = true;
    });
  }
}
function updateEconomics(amount, sold) {
  const profile = currentVenue(), cost = Number(amount) || 0;
  const area = profile.ledArea * .04;
  const cpf = profile.crowd ? cost / profile.crowd : 0;
  const cpfText = '€' + cpf.toFixed(cpf > 0 && cpf < .01 ? 3 : 2);
  const artist = cost * .375;
  const led = Math.round(area * 100) / 100;
  if (!sold) {
    $('liveLedSize').textContent = led + ' m²';
    $('liveLedBase').textContent = '4% of ' + profile.ledArea.toLocaleString('en-US') + ' m² Main Stage';
    $('liveCpf').textContent = cpfText + ' / fan';
    $('liveCrowd').textContent = profile.crowd.toLocaleString('en-US') + ' active crowd';
    $('liveArtistPayout').textContent = '+' + eur(artist);
    $('liveArtistSettlement').textContent = 'to Artist · settled post-show';
    const top = state ? leaderboard(state)[0] : null;
    updateLiveCampaign(top);
    const creative = top && localCreative(top.bidder_id);
    $('liveConversion').textContent = offerName(creative && (creative.offerType || creative.offer_type) || liveCampaignOffer);
    return;
  }
  $('soldVenueTitle').textContent = profile.name + ' · ' + profile.crowd.toLocaleString('en-US') + ' active crowd';
  $('soldEconomics').textContent = eur(cost) + ' winning bid · ' + cpfText +
    ' / fan · +' + eur(artist) + ' to Artist · settled post-show · ' + led + ' m² active LED corner';
}
function updateGuardUi() {
  document.body.classList.toggle('guard-active', !!balladGuard.enabled);
  $('guardToggle').setAttribute('aria-pressed', balladGuard.enabled ? 'true' : 'false');
  $('guardToggle').textContent = balladGuard.enabled ? 'Guard: Resume bidding' : 'Guard: Ballad / Tribute';
  $('guardToggle').disabled = guardBusy;
  $('contextSignal').classList.toggle('paused', !!balladGuard.enabled);
  $('contextSignalLabel').textContent = balladGuard.enabled ? 'PAUSED ON BALLAD / SPEECH' : 'SAFE · HIGH-ENERGY DROP';
  $('contextSignalFill').style.width = balladGuard.enabled ? '100%' : '82%';
  $('guardToggle').hidden = !presenter || (shown !== 'live' && !balladGuard.enabled);
}
async function refreshGuard() {
  if (live.kind === 'none' || typeof live.guardState !== 'function') return;
  try {
    balladGuard = await live.guardState();
    guardReadFailed = false;
    updateGuardUi();
  } catch (error) {
    if (!guardReadFailed) console.warn('Ballad guard state unavailable; apply the campaign and guard SQL migration.', error);
    guardReadFailed = true;
  }
}
const sourceNames = {
  mobile: 'LIVE MOBILE SENSORS',
  foh: 'FOH LOCAL AUDIO',
  simulation: 'SIMULATION MODE',
  external_feed: 'EXTERNAL SENSOR FEED'
};
if (live.kind === 'none') {
  hypeState = {
    source_mode: 'simulation', hype_score: 0, active_devices: 0,
    peak_eta_seconds: null, window_active: false, auto_open: false
  };
}

/* ---------- QR ---------- */
function phoneUrl() {
  if (sandbox) {
    const local = /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname) || location.pathname.endsWith('.html');
    return location.origin + (local ? '/bid.html?sandbox=1' : '/bid?sandbox=1');
  }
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
live.subscribeHype(h => {
  hypeState = h;
  renderHype(h);
  if ($('hypeSource') && document.activeElement !== $('hypeSource')) $('hypeSource').value = h.source_mode;
  if ($('autoOpen')) $('autoOpen').checked = h.auto_open;
  const noMobilePhones = h.source_mode === 'mobile' && h.active_devices === 0;
  $('fohControl').hidden = h.source_mode !== 'foh' && !noMobilePhones;
  $('fohFallback').hidden = !noMobilePhones;
  $('fohMic').hidden = noMobilePhones;
  if (h.source_mode !== 'foh' && audioActive) stopFohAudio();
});
if (live.kind !== 'none' && (sandbox || window.HD_PRESENTER_SESSION_CHECK)) {
  live.presenterReady().then(() => { sourceReady = true; presenter = true; hint(); updateGuardUi(); }).catch(error => {
    if (error.message !== 'AUTH_REQUIRED') console.warn('Presenter session check failed', error);
  });
}

function updateSignals(score, source, activeDevices) {
  const clamped = Math.max(0, Math.min(1, Number(score) || 0));
  const bass = Math.max(0, Math.min(1, clamped * .84 + (Math.sin(Date.now() / 750) + 1) * .08));
  const crowd = Math.max(0, Math.min(1, source === 'mobile' && activeDevices
    ? Math.min(1, Number(activeDevices) / 8)
    : clamped * .72 + (Math.sin(Date.now() / 1100 + 1.4) + 1) * .12));
  $('bassSignal').style.width = (bass * 100).toFixed(0) + '%';
  $('crowdSignal').style.width = (crowd * 100).toFixed(0) + '%';
  $('bassSignalLabel').textContent = bass > .68 ? 'BUILD-UP ' + Math.round(bass * 100) + '%' : 'BASS ' + Math.round(bass * 100) + '%';
  $('crowdSignalLabel').textContent = source === 'foh' && audioActive ? 'MIC ' + Math.round(crowd * 100) + '%' : 'SIM ' + Math.round(crowd * 100) + '%';
}

function renderHype(h) {
  if (!h) return;
  const source = h.source_mode || h.sourceMode;
  const score = Math.max(0, Math.min(1, Number(h.hype_score === undefined ? h.hypeScore : h.hype_score) || 0));
  const activeDevices = h.active_devices === undefined ? h.activeDevices : h.active_devices;
  const eta = h.peak_eta_seconds === undefined ? h.peakEtaSeconds : h.peak_eta_seconds;
  const windowActive = h.window_active === undefined ? h.windowActive : h.window_active;
  updateSignals(score, source, activeDevices);
  $('hypeValue').textContent = score.toFixed(2);
  $('hypeMeterFill').style.width = (score * 100).toFixed(1) + '%';
  $('hypeMeter').setAttribute('aria-valuenow', score.toFixed(2));
  $('hypeBadge').textContent = sourceNames[source] || 'HYPE SCORE';
  $('hypeBadge').classList.toggle('sim', source === 'simulation');
  if (windowActive) {
    $('hypeMeta').textContent = h.auto_open || h.autoOpen
      ? 'Peak window active · auto-open is armed.'
      : 'Peak window active · auto-open is disabled.';
  } else if (eta != null && Number(eta) <= 6.5) {
    $('hypeMeta').textContent = 'Predicted peak in about ' + Math.max(0, Math.round(eta)) + ' s.';
  } else if (source === 'mobile') {
    $('hypeMeta').textContent = activeDevices + ' anonymous phones active · at least 3 are needed to auto-open.';
  } else if (source === 'foh' && !audioActive) {
    $('hypeMeta').textContent = 'Enable local FOH audio to begin measuring.';
  } else {
    $('hypeMeta').textContent = activeDevices + ' active input' + (activeDevices === 1 ? '' : 's') + '.';
  }
}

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
  if (view === 'lobby') { liveCampaignBidder = ''; liveCampaignOffer = 'flash_deal'; }
  if (view === 'sold') {
    soldSince = Date.now();
    soldCreativeKey = '';
  }
  if (view !== 'sold') {
    soldCreativeKey = '';
    document.body.dataset.winner = '';
  }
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
    $('countTxt').textContent = n === 1 ? 'brand in' : 'brands in';
    $('names').innerHTML = state.bidders.slice(-14).reverse().map(b => '<li>' + esc(b.nickname) + '</li>').join('');
  }

  if (view === 'live') {
    renderLive();
    const top = leaderboard(state)[0];
    updateEconomics(top ? top.amount : state.auction.opening_bid, false);
  }

  if (view === 'sold') {
    const w = winnerRow(state);
    if (w) {
      updateEconomics(w.amount, true);
      loadWinningCreative(w);
    }
    $('soldTelemetry').hidden = false;
  } else {
    $('soldBrand').hidden = true;
    $('soldTelemetry').hidden = true;
  }
  tick();
}

function localCreative(bidderId) {
  try {
    const saved = JSON.parse(localStorage.getItem('hypedrop-brand-prefs-' + bidderId) || 'null') ||
      JSON.parse(localStorage.getItem('hypedrop-brand-prefs') || 'null');
    return saved && (!saved.bidderId || String(saved.bidderId) === String(bidderId)) ? saved : null;
  } catch (e) { return null; }
}

async function loadWinningCreative(winner) {
  const key = String(winner.bidder_id) + ':' + String(winner.id);
  if (soldCreativeKey === key) return;
  soldCreativeKey = key;
  let creative = null;
  try {
    if (typeof live.winningBrandCampaign === 'function') creative = await live.winningBrandCampaign(winner.bidder_id);
  } catch (error) {
    console.warn('Winning brand campaign metadata unavailable; using local preview if available.', error);
  }
  if (!creative) creative = localCreative(winner.bidder_id);
  if (soldCreativeKey !== key || shown !== 'sold') return;
  const brandName = String(creative && (creative.brand_name || creative.brandName || creative.nickname || creative.brand) || winner.nickname || '').trim().slice(0, 40);
  const promoCode = String(creative && (creative.promo_code || creative.promoCode) || '').toUpperCase();
  const offerType = creative && (creative.offer_type || creative.offerType) || 'flash_deal';
  const slot = String(creative && (creative.screen_slot || creative.slot) || 'Main Left');
  const validSlots = ['Outer Left', 'Main Left', 'Center Stage', 'Main Right', 'Outer Right'];
  const selectedSlot = validSlots.includes(slot) ? slot : slot === 'Outer Wing' ? 'Outer Right' : 'Main Left';
  if (!brandName || !/^[A-Z0-9]{1,10}$/.test(promoCode)) {
    $('soldBrand').hidden = true;
    document.body.dataset.winner = '';
    return;
  }
  document.body.dataset.winner = brandName;
  document.body.dataset.adSlot = selectedSlot;
  $('soldBrandName').textContent = brandName;
  $('soldBrand').dataset.slot = selectedSlot;
  $('soldPromoText').textContent = offerLine(offerType, promoCode);
  $('soldMode').textContent = 'Conversion mode · ' + offerName(offerType);
  const offerUrl = 'https://www.hypedrop.online/?promo=' + encodeURIComponent(promoCode) +
    '&offer=' + encodeURIComponent(offerType);
  $('soldLink').href = offerUrl;
  $('soldLink').textContent = 'Open offer preview';
  $('soldQr').textContent = '';
  try {
    new QRCode($('soldQr'), { text: offerUrl, width: 256, height: 256, colorDark: '#000000', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
  } catch (error) {
    $('soldQr').textContent = 'QR unavailable';
  }
  $('soldBrand').hidden = false;
}

function renderLive() {
  const rows = leaderboard(state).slice(0, 4);
  const list = $('rows');

  // FLIP: remember where each row was, re-render, then slide rows from old to new positions.
  const before = new Map([...list.children].map(li => [li.dataset.b, li.getBoundingClientRect().top]));
  list.innerHTML = rows.length ? rows.map((r, i) =>
    '<li class="row' + (i === 0 ? ' first' : '') + '" data-b="' + r.bidder_id + '" data-bid="' + r.id + '" data-at="' + Date.parse(r.created_at) + '">' +
    '<span class="rk">' + (i + 1) + '</span>' +
    '<span class="nm">' + esc(r.nickname) + '</span>' +
    '<span class="up">Best bid</span>' +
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

}

function tick() {
  if (shown === 'sold') {
    const remaining = Math.max(0, 15000 - (Date.now() - soldSince));
    $('soldCountdown').textContent = String(Math.ceil(remaining / 1000));
    $('soldProgress').style.transform = 'scaleX(' + (remaining / 15000) + ')';
    if (remaining === 0) {
      $('soldBrand').hidden = true;
      document.body.dataset.winner = '';
    }
    return;
  }
  if (!state || shown !== 'live') return;
  let ms;
  if (balladGuard.enabled && balladGuard.paused_at) {
    const pausedAt = typeof balladGuard.paused_at === 'number'
      ? balladGuard.paused_at
      : Date.parse(balladGuard.paused_at);
    ms = Math.max(0, Date.parse(state.auction.ends_at) - pausedAt);
  } else {
    ms = timeLeftMs(state, offset);
  }
  $('timer').textContent = clock(ms);
  if (shown === 'live' && ms > 0 && ms <= 10000) {
    $('hypeBadge').textContent = 'PEAK DETECTED · DROP IN ' + (ms / 1000).toFixed(1) + 's';
  } else if (!hypeState || hypeState.source_mode === 'simulation') {
    $('hypeBadge').textContent = 'AI DROP PREDICTOR: ANALYZING';
  }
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
  if (!balladGuard.enabled && ms === 0 && Date.now() - lastClose > 1000) { lastClose = Date.now(); live.close().catch(() => {}); }
}
setInterval(tick, 250);

/* ---------- presenter ---------- */
function hint() {
  $('hintTxt').innerHTML = shown === 'lobby' ? '<kbd>Space</kbd> starts 25s round &nbsp; <kbd>E</kbd> award now'
    : '<kbd>E</kbd> award now &nbsp; <kbd>G</kbd> Ballad / Tribute guard &nbsp; <kbd>Shift</kbd>+<kbd>R</kbd> resets';
  $('startBtn').hidden = shown !== 'lobby';
  $('awardBtn').hidden = !(presenter && shown === 'live');
  $('resetBtn').hidden = !presenter;
  $('sandboxRival').hidden = !sandbox || shown !== 'live';
  updateGuardUi();
}
hint();

async function asPresenter(run, question) {
  try { await run(); return true; }
  catch (err) {
    if (err.message !== 'AUTH_REQUIRED') throw err;
    const key = (prompt('Presenter key') || '').trim();
    if (!key) return false;
    await live.authenticatePresenter(key);
    presenter = true;
    sourceReady = true;
    hint();
    updateGuardUi();
    await run();
    return true;
  }
}
const openBidding = () => asPresenter(() => live.start());
let resetConfirmTimer = null;
const resetRound = () => asPresenter(() => live.reset());
$('startBtn').addEventListener('click', async e => { e.currentTarget.blur(); try { await openBidding(); refresh(); } catch (err) { toast(errorCopy(err)); } });
$('resetBtn').addEventListener('click', async e => {
  const resetButton = e.currentTarget;
  resetButton.blur();
  clearTimeout(resetConfirmTimer);
  if (resetButton.dataset.confirm !== '1') {
    resetButton.dataset.confirm = '1';
    resetButton.textContent = 'Click again to confirm';
    resetConfirmTimer = setTimeout(() => { resetButton.dataset.confirm = ''; resetButton.textContent = 'Reset round'; }, 3000);
    return;
  }
  resetButton.dataset.confirm = '';
  resetButton.textContent = 'Reset round';
  try { await resetRound(); refresh(); } catch (err) { toast(errorCopy(err)); }
});
$('awardBtn').addEventListener('click', async () => {
  $('awardBtn').blur();
  try { await asPresenter(() => live.close(true)); refresh(); } catch (err) { toast(errorCopy(err)); }
});
$('sandboxRival').addEventListener('click', async () => {
  $('sandboxRival').blur();
  if (typeof live.rivalBid === 'function') await live.rivalBid();
});
$('guardToggle').addEventListener('click', async () => {
  if (guardBusy) return;
  guardBusy = true;
  updateGuardUi();
  try {
    await asPresenter(() => live.setBalladGuard(!balladGuard.enabled));
    await refreshGuard();
    await refresh();
  } catch (error) {
    toast(errorCopy(error));
  } finally {
    guardBusy = false;
    updateGuardUi();
  }
});
venueSelect.addEventListener('change', () => {
  if (VENUES[venueSelect.value]) venueKey = venueSelect.value;
  try { localStorage.setItem('hypedrop-venue-profile', venueKey); } catch (e) {}
  if (state) render();
});

async function postHype(source, score, deviceToken) {
    $('hypeValue').textContent = score.toFixed(2);
    $('hypeMeterFill').style.width = (score * 100).toFixed(1) + '%';
    $('hypeMeter').setAttribute('aria-valuenow', score.toFixed(2));
    updateSignals(score, source, 0);
    if (!sourceReady || hypePostPending || Date.now() - lastHypePost < 2000) return;
    lastHypePost = Date.now();
    hypePostPending = true;
    try {
      const result = await live.submitHypeScore(source, score, deviceToken);
      renderHype(result);
    } catch (error) {
      if (error.message === 'AUTH_REQUIRED') {
        sourceReady = false;
        if (source === 'foh' && audioActive) stopFohAudio();
        toast('Presenter session expired. Save the Hype Score source again.');
      } else if (error.message !== 'HYPE_SOURCE_MISMATCH') {
        console.warn('Hype Score submission failed', error);
      }
    } finally {
      hypePostPending = false;
    }
  }

  $('saveHypeMode').addEventListener('click', async () => {
    const source = $('hypeSource').value;
    const autoOpen = $('autoOpen').checked;
    try {
      if (!await asPresenter(() => live.setHypeMode(source, autoOpen))) return;
      sourceReady = true;
      toast('Hype Score source saved.');
      if (source === 'foh') $('fohControl').hidden = false;
    } catch (error) { toast(errorCopy(error)); }
  });

  $('fohFallback').addEventListener('click', async () => {
    try {
      if (!await asPresenter(() => live.setHypeMode('foh', $('autoOpen').checked))) return;
      sourceReady = true;
      $('hypeSource').value = 'foh';
      toast('FOH fallback selected. Enable the microphone to start local analysis.');
    } catch (error) { toast(errorCopy(error)); }
  });

  function stopFohAudio() {
    if (audioMonitor) audioMonitor.stop().catch(() => {});
    audioMonitor = null;
    audioActive = false;
    $('fohMic').textContent = 'Enable local FOH audio';
  }

  $('fohMic').addEventListener('click', async () => {
    if (audioActive) { stopFohAudio(); return; }
    if (!sourceReady || !hypeState || hypeState.source_mode !== 'foh') {
      toast('Save FOH audio as the active source first.');
      return;
    }
    audioMonitor = new AudioHypeMonitor(score => postHype('foh', score));
    try {
      await audioMonitor.start();
      audioActive = true;
      $('fohMic').textContent = 'Stop local audio';
      toast('FOH audio is analyzed locally; no audio is recorded or uploaded.');
    } catch (error) {
      stopFohAudio();
      toast(error.message);
    }
  });

  setInterval(() => {
    const mode = hypeState && hypeState.source_mode;
    if (mode !== 'simulation') return;
    const score = simulationScore(Date.now());
    if (!sourceReady) {
      $('hypeValue').textContent = score.toFixed(2);
      $('hypeMeterFill').style.width = (score * 100).toFixed(1) + '%';
      $('hypeMeter').setAttribute('aria-valuenow', score.toFixed(2));
      updateSignals(score, 'simulation', 0);
      return;
    }
    postHype('simulation', score);
  }, 500);

setInterval(() => {
  if (live.kind === 'none') return;
  live.hypeState().then(renderHype).catch(() => {});
}, 5000);

let hypeHistory = [];
setInterval(() => {
  const cv = $('hypeChart');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const w = cv.width = cv.clientWidth * devicePixelRatio;
  const h = cv.height = cv.clientHeight * devicePixelRatio;
  const score = hypeState ? Number(hypeState.hype_score || hypeState.hypeScore || 0) : 0;
  hypeHistory.push(score);
  if (hypeHistory.length > 80) hypeHistory.shift();
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = '#2BFF1C';
  ctx.lineWidth = 2 * devicePixelRatio;
  ctx.beginPath();
  hypeHistory.forEach((v, i) => {
    const x = i / 79 * w;
    const y = h - v * h;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke();
}, 250);

$('hypeMic').addEventListener('click', async () => {
  $('hypeMic').blur();
  if (audioActive) {
    stopFohAudio();
    $('hypeMic').textContent = '[Audio: Simulated]';
    return;
  }
  try {
    if (!sandbox) {
      if (!await asPresenter(() => live.setHypeMode('foh', false))) return;
      sourceReady = true;
    }
    audioMonitor = new AudioHypeMonitor(score => postHype('foh', score));
    await audioMonitor.start();
    audioActive = true;
    $('hypeMic').textContent = '[Audio: Live Mic]';
  } catch (error) {
    stopFohAudio();
    $('hypeMic').textContent = '[Audio: Simulated]';
    // Permission denied/unavailable: keep the simulated predictor running silently.
  }
});

let toastT = null;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 4000);
}

document.addEventListener('keydown', async e => {
  if (e.repeat) return;
  if (e.target && e.target.closest && e.target.closest('button, input, textarea, select, a, [contenteditable="true"]')) return;
  try {
    if (e.code === 'KeyR' && e.shiftKey) {
      e.preventDefault();
      $('resetBtn').click();
    } else if (e.code === 'KeyE' && presenter) {
      e.preventDefault();
      await asPresenter(() => live.close(true));
    } else if (e.code === 'KeyG' && presenter && shown === 'live') {
      e.preventDefault();
      await live.setBalladGuard(!balladGuard.enabled);
      await refreshGuard();
      await refresh();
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

refreshGuard();
setInterval(refreshGuard, 2000);
refresh();
