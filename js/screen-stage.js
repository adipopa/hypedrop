// Projector background: the landing page's dotted stage (LED walls, truss, light beams, crowd) in HypeDrop green.
// The small corner slot on each main screen is the moment being auctioned.
// Reads body[data-view] and body[data-winner]: lobby and live → the slots pulse empty,
// sold → the winner's name lights up in them, unsold → the screens dim.
(() => {
const cv = document.getElementById('stage');
if (!cv || !cv.getContext) return;
const ctx = cv.getContext('2d');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const R = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const N = 3400, GREEN = '#2BFF1C', LIT = '#c9ffc2';
const PALETTE = ['#2BFF1C', '#16E0FF', '#FFB547'];
const hexRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const rgbHex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
function paletteColor(seconds) {
  const phase = ((seconds / 4) % PALETTE.length + PALETTE.length) % PALETTE.length;
  const index = Math.floor(phase), blend = phase - index;
  const from = hexRgb(PALETTE[index]), to = hexRgb(PALETTE[(index + 1) % PALETTE.length]);
  return rgbHex(from.map((v, i) => v + (to[i] - v) * blend));
}

/* ---------- geometry: the landing page's "The screens" scene, unit space, y up ---------- */
const rect = (a, n, x0, x1, y0, y1, z) => { for (let k = 0; k < n; k++) a.push([x0 + (x1 - x0) * R(a.length * 3.1), y0 + (y1 - y0) * R(a.length * 7.7), z]); };
const line = (a, n, p, q) => { for (let k = 0; k < n; k++) { const t = R(a.length * 5.3); a.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]); } };
const INSETS = [[-.78 + .3 * .4, -.78 + .3 * .96, -.05 + .35 * .05, -.05 + .35 * .4, -.1], [.48 + .3 * .4, .48 + .3 * .96, -.05 + .35 * .05, -.05 + .35 * .4, -.1]];
const BEAMS = [];   // [index, beam number, position along the beam]
const S = [];
rect(S, N * .08, -1.12, -.9, -.02, .22, -.05); rect(S, N * .08, .9, 1.12, -.02, .22, -.05);   // outer screens
rect(S, N * .2, -.78, -.48, -.05, .3, -.1); rect(S, N * .2, .48, .78, -.05, .3, -.1);      // main screens
const NSCR = S.length;
[[[-.38, -.45, -.2], [-.38, .52, -.2]], [[.38, -.45, -.2], [.38, .52, -.2]], [[-.45, .52, -.2], [.45, .52, -.2]], [[-.45, .52, -.2], [-.3, .6, -.3]], [[.45, .52, -.2], [.3, .6, -.3]], [[-.3, .6, -.3], [.3, .6, -.3]],
 [[-.9, -.45, .25], [.9, -.45, .25]], [[-.9, -.45, -.25], [.9, -.45, -.25]], [[-.63, -.45, -.1], [-.63, -.05, -.1]], [[.63, -.45, -.1], [.63, -.05, -.1]], [[-1.01, -.45, -.05], [-1.01, -.02, -.05]], [[1.01, -.45, -.05], [1.01, -.02, -.05]]]
  .forEach(([p, q]) => line(S, N * .018, p, q));   // truss and deck
for (let b = 0; b < 14; b++) for (let k = 0; k < N * .006; k++) { BEAMS.push([S.length, b, R(S.length * 5.3)]); S.push([0, 0, 0]); }   // light beams, aimed each frame
const CROWD = S.length;
while (S.length < N) { const k = S.length; S.push([-1.2 + 2.4 * R(k * 1.3), -.62 + .1 * R(k * 2.9), .3 + .9 * R(k * 4.1)]); }

/* ---------- particles ease in from a loose cloud ---------- */
const P = S.map((_, i) => [(R(i * 1.9) - .5) * 3, (R(i * 2.7) - .5) * 3, (R(i * 3.5) - .5) * 2]);
const T = S.map(s => s.slice());

/* ---------- the winner's name as LED dots ---------- */
const names = {};
function nameDots(name) {
  if (names[name]) return names[name];
  const fs = 120, font = '400 ' + fs + 'px Anton, Impact, sans-serif', c = document.createElement('canvas');
  let g = c.getContext('2d'); g.font = font;
  c.width = Math.ceil(g.measureText(name).width) + 16; c.height = Math.round(fs * 1.2);
  g = c.getContext('2d'); g.font = font; g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(name, 8, c.height / 2);
  const d = g.getImageData(0, 0, c.width, c.height).data, pts = [], st = 5;
  for (let y = 0; y < c.height; y += st) for (let x = 0; x < c.width; x += st) if (d[(y * c.width + x) * 4 + 3] > 110) pts.push([x / c.width, y / c.height]);
  return (names[name] = { pts, ar: c.width / c.height });
}
if (document.fonts) document.fonts.ready.then(() => { for (const k in names) delete names[k]; });

let W = 0, H = 0, dpr = 1;
function size() { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; }
size(); addEventListener('resize', size);

let lit = 0, dim = 0, lastPaletteUpdate = 0;
function frame(ms) {
  const t = reduce ? 0 : ms / 1000;
  const view = document.body.dataset.view || 'lobby';
  const stageColor = view === 'sold' ? paletteColor(t) : GREEN;
  if (view === 'sold' && ms - lastPaletteUpdate > 100) {
    document.documentElement.style.setProperty('--stage-palette', stageColor);
    lastPaletteUpdate = ms;
  }
  lit += ((view === 'sold' ? 1 : 0) - lit) * (reduce ? 1 : .05);
  dim += ((view === 'unsold' ? 1 : 0) - dim) * (reduce ? 1 : .05);

  /* moving targets: beams sweep, the crowd bounces */
  for (const [i, b, u] of BEAMS) {
    const x0 = -.3 + b * .046, x1 = x0 + (b % 2 ? .25 : -.25) + Math.sin(t * .45 + b * .7) * .22, o = T[i];
    o[0] = x0 + (x1 - x0) * u; o[1] = .52 + (1.1 - .52) * u; o[2] = -.2 + (-.4 + .2) * u;
  }
  const beat = t * 2.1 * Math.PI;   // ~126 bpm
  for (let i = CROWD; i < N; i++) T[i][1] = S[i][1] + Math.max(0, Math.sin(beat + S[i][0] * 9)) * .018;

  /* camera: the landing page's slow sway */
  const sc = 1.12 * Math.min(W * .26, H * .36), cx = W / 2, cy = H * .46;
  const ry = Math.sin(t * .4) * .35, rx = .1, cyr = Math.cos(ry), syr = Math.sin(ry), cxr = Math.cos(rx), sxr = Math.sin(rx);
  const proj = (x, y, z) => { const xr = x * cyr + z * syr, zr = -x * syr + z * cyr, y2 = y * cxr - zr * sxr, z2 = y * sxr + zr * cxr, f = 2.6 / (2.6 - z2 * .9); return [cx + xr * f * sc, cy - y2 * f * sc, z2, f]; };
  const k = reduce ? 1 : .09, grow = Math.max(1, sc / 360);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = stageColor;
  for (let i = 0; i < N; i++) {
    const p = P[i], q = T[i];
    p[0] += (q[0] - p[0]) * k; p[1] += (q[1] - p[1]) * k; p[2] += (q[2] - p[2]) * k;
    const [sx, sy, z2, f] = proj(p[0], p[1], p[2]);
    let al = Math.max(.15, Math.min(1, .6 + z2 * .45));
    if (i < NSCR) {
      const u = S[i], speed = 2.4 + lit * 2.2;
      const wave = .3 + .7 * (.5 + .5 * Math.sin(u[0] * 11 + u[1] * 7 - t * speed));
      const inSlot = INSETS.some(s => u[0] > s[0] - .01 && u[0] < s[1] + .01 && u[1] > s[2] - .01 && u[1] < s[3] + .01);
      al = inSlot ? .12 : wave * (1 - dim * .65);
    }
    ctx.globalAlpha = al;
    const s = (1.1 + f * .9) * grow;
    ctx.fillRect(sx, sy, s, s);
  }

  /* the corner slots: a dotted frame, and the winner's name once sold */
  const who = (document.body.dataset.winner || '').toUpperCase(), dm = who && lit > .02 ? nameDots(who) : null;
  for (const q of INSETS) {
    const a = proj(q[0], q[3], q[4]), b = proj(q[1], q[2], q[4]);
    const x0 = a[0], y0 = a[1], w = b[0] - a[0], h = b[1] - a[1], step = 4 * grow, d = 1.4 * grow;
    ctx.fillStyle = stageColor;
    ctx.globalAlpha = lit * .95 + (1 - lit) * (1 - dim * .6) * (.35 + .4 * (.5 + .5 * Math.sin(t * 2.2)));
    for (let x = x0; x <= x0 + w; x += step) { ctx.fillRect(x, y0, d, d); ctx.fillRect(x, y0 + h, d, d); }
    for (let y = y0; y <= y0 + h; y += step) { ctx.fillRect(x0, y, d, d); ctx.fillRect(x0 + w, y, d, d); }
    if (dm && dm.pts.length) {
      const pad = .12, iw = w * (1 - 2 * pad), ih = h * (1 - 2 * pad);
      let lw = iw, lh = lw / dm.ar; if (lh > ih) { lh = ih; lw = lh * dm.ar; }
      const lx = x0 + (w - lw) / 2, ly = y0 + (h - lh) / 2, ds = Math.max(1.2, lw / 46);
      ctx.globalAlpha = lit; ctx.fillStyle = LIT;
      for (const p of dm.pts) ctx.fillRect(lx + p[0] * lw, ly + p[1] * lh, ds, ds);
    }
  }
  ctx.globalAlpha = 1;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
