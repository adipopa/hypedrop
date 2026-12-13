// Dotted live stage for the phone page: the same green particle look as the landing page.
// Truss, LED screens with a small brand slot in one corner, light beams, a DJ booth and a bobbing crowd.
// Reads body[data-view] and body.winning to set the mood; everything else is decoration.
(() => {
const cv = document.getElementById('stage');
if (!cv) return;
const ctx = cv.getContext('2d');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const R = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/* ---------- static structure, unit space, y up ---------- */
const S = [];          // [x, y, z, kind]   kind: 0 structure, 1 led, 2 crowd floor
let k = 1;
const rect = (n, x0, x1, y0, y1, z, kind = 0) => { for (let j = 0; j < n; j++, k++) S.push([x0 + (x1 - x0) * R(k * 1.3), y0 + (y1 - y0) * R(k * 2.9), z, kind]); };
const line = (n, p, q) => { for (let j = 0; j < n; j++, k++) { const t = R(k * 3.7); S.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, 0]); } };

const MAIN = [-.44, .44, -.06, .44, -.2];          // centre LED wall
const SIDES = [[-.98, -.62, .0, .34, -.1], [.62, .98, .0, .34, -.1]];
const SLOT = [MAIN[0] + (MAIN[1] - MAIN[0]) * .62, MAIN[1] - .04, MAIN[2] + .04, MAIN[2] + (MAIN[3] - MAIN[2]) * .36]; // the brand moment: a small corner
const SIDE_SLOTS = SIDES.map(([x0, x1, y0, y1, z]) => [x0 + (x1 - x0) * .18, x0 + (x1 - x0) * .82, y0 + (y1 - y0) * .18, y0 + (y1 - y0) * .58, z]);
const nameCache = new Map();
function nameDots(name) {
  if (nameCache.has(name)) return nameCache.get(name);
  const size = 120, font = '400 ' + size + 'px Anton, Impact, sans-serif', canvas = document.createElement('canvas');
  let g = canvas.getContext('2d');
  g.font = font;
  canvas.width = Math.ceil(g.measureText(name).width) + 16;
  canvas.height = Math.round(size * 1.2);
  g = canvas.getContext('2d');
  g.font = font; g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(name, 8, canvas.height / 2);
  const pixels = g.getImageData(0, 0, canvas.width, canvas.height).data, points = [], stride = 5;
  for (let y = 0; y < canvas.height; y += stride) for (let x = 0; x < canvas.width; x += stride) {
    if (pixels[(y * canvas.width + x) * 4 + 3] > 110) points.push([x / canvas.width, y / canvas.height]);
  }
  const dots = { points, aspect: canvas.width / canvas.height };
  nameCache.set(name, dots);
  return dots;
}
if (document.fonts) document.fonts.ready.then(() => nameCache.clear());
rect(900, MAIN[0], MAIN[1], MAIN[2], MAIN[3], MAIN[4], 1);
SIDES.forEach(s => rect(380, s[0], s[1], s[2], s[3], s[4], 1));
// truss: two towers, a top bar and a roof that steps back
[[[-.54, -.44, -.15], [-.54, .64, -.15]], [[.54, -.44, -.15], [.54, .64, -.15]],
 [[-.62, .64, -.15], [.62, .64, -.15]], [[-.62, .64, -.15], [-.44, .74, -.3]], [[.62, .64, -.15], [.44, .74, -.3]], [[-.44, .74, -.3], [.44, .74, -.3]],
 [[-.8, -.02, -.1], [-.8, -.44, -.1]], [[.8, -.02, -.1], [.8, -.44, -.1]]].forEach(([p, q]) => line(70, p, q));
// line-array speakers hanging off the top bar
rect(60, -.74, -.66, .36, .6, -.12); rect(60, .66, .74, .36, .6, -.12);
// deck: front edge, back edge, front face
line(200, [-1.05, -.44, .12], [1.05, -.44, .12]); line(140, [-.9, -.44, -.24], [.9, -.44, -.24]);
rect(170, -1.05, 1.05, -.52, -.44, .12);
// DJ booth + the artist behind it
rect(90, -.15, .15, -.44, -.31, -.02); line(40, [-.17, -.3, -.02], [.17, -.3, -.02]);
rect(55, -.05, .05, -.3, -.17, -.08);
for (let j = 0; j < 45; j++, k++) { const a = R(k * 1.7) * Math.PI * 2, r = Math.sqrt(R(k * 2.3)) * .045; S.push([Math.cos(a) * r, -.12 + Math.sin(a) * r, -.08, 0]); }

/* ---------- moving parts ---------- */
const BEAMS = Array.from({ length: 10 }, (_, i) => ({ x: -.5 + i * (1 / 9), base: (i - 4.5) * .09, ph: i * 1.3, n: 34 }));
// crowd, seen from behind: head + shoulders, three loose rows; a few phones in the air
const PICTO = (() => {
  const c = document.createElement('canvas'); c.width = 40; c.height = 56; const g = c.getContext('2d'); g.fillStyle = '#fff';
  g.beginPath(); g.arc(20, 10, 8.5, 0, 7); g.fill();
  g.beginPath(); g.moveTo(4, 56); g.lineTo(4, 33); g.quadraticCurveTo(4, 21, 17, 21); g.lineTo(23, 21); g.quadraticCurveTo(36, 21, 36, 33); g.lineTo(36, 56); g.closePath(); g.fill();
  const d = g.getImageData(0, 0, 40, 56).data, px = [];
  for (let y = 0; y < 56; y++) for (let x = 0; x < 40; x++) if (d[(y * 40 + x) * 4 + 3] > 128) px.push([x / 40, y / 56]);
  return px;
})();
const PEOPLE = [];
[[.62, 11, -.6], [.46, 10, -.6], [.3, 9, -.6]].forEach(([z, n, y], r) => {
  for (let i = 0; i < n; i++) { const span = 2.2 - r * .12, x = -span / 2 + span * (i + .5) / n + (R(r * 17 + i) - .5) * .08;
    PEOPLE.push({ x, y: y + r * .03, z, s: .15 - r * .01, ph: R(r * 31 + i * 7) * 6.28, phone: R(r * 13 + i * 3) > .72 }); }
});
const PER = 48;
PEOPLE.reverse(); // back rows first so the front row draws on top

/* ---------- particles ease in from a loose cloud, like the landing morph ---------- */
const TOTAL = S.length + BEAMS.reduce((a, b) => a + b.n, 0) + PEOPLE.length * PER;
const P = Array.from({ length: TOTAL }, (_, i) => [(R(i * 1.9) - .5) * 3, (R(i * 2.7) - .5) * 3, (R(i * 3.5) - .5) * 2]);
const T = Array.from({ length: TOTAL }, () => [0, 0, 0]);
const A = new Float32Array(TOTAL), KIND = new Uint8Array(TOTAL);

let W = 0, H = 0, dpr = 1;
function size() { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; }
size(); addEventListener('resize', size);

let stageBottom = 0, slotLit = 0, ink = [43, 255, 28], inkTo = [43, 255, 28];
function frame(ms) {
  const t = reduce ? 2 : ms / 1000;
  const view = document.body.dataset.view || 'join';
  const won = view === 'won', winning = document.body.classList.contains('winning');
  inkTo = [43, 255, 28];
  for (let c = 0; c < 3; c++) ink[c] += (inkTo[c] - ink[c]) * .08;
  slotLit += ((won || winning ? 1 : 0) - slotLit) * .06;

  /* targets */
  let n = 0;
  for (const s of S) {
    const o = T[n]; o[0] = s[0]; o[1] = s[1]; o[2] = s[2]; KIND[n] = s[3];
    let al = .55;
    if (s[3] === 1) {
      const inSlot = s[0] > SLOT[0] && s[0] < SLOT[1] && s[1] > SLOT[2] && s[1] < SLOT[3] && s[2] === MAIN[4];
      const wave = .25 + .75 * (.5 + .5 * Math.sin(s[0] * 11 + s[1] * 7 - t * 2.4));
      al = inSlot ? .1 + .9 * slotLit * (.75 + .25 * Math.sin(t * 6)) : wave;
    }
    A[n++] = al;
  }
  for (const b of BEAMS) {
    const ang = b.base + Math.sin(t * .5 + b.ph) * .22, ca = Math.sin(ang), cy = Math.cos(ang);
    for (let j = 0; j < b.n; j++) { const u = (j + .5) / b.n, o = T[n]; o[0] = b.x + ca * u * 1.1; o[1] = .74 + cy * u * 1.1; o[2] = -.32; KIND[n] = 0; A[n++] = (1 - u) * .5; }
  }
  const beat = t * 2.1 * Math.PI;   // ~126 bpm
  PEOPLE.forEach((p, pi) => {
    const hop = Math.max(0, Math.sin(beat + p.ph)) * .025;
    for (let j = 0; j < PER; j++) {
      const o = T[n], q = PICTO[Math.floor(R(pi * 97 + j * 1.9) * PICTO.length)];
      if (p.phone && j >= PER - 5) { // arm up + phone light
        const u = (j - (PER - 5)) / 4; o[0] = p.x + .05; o[1] = p.y + hop + u * .12; o[2] = p.z;
        A[n] = j === PER - 1 ? .6 + .4 * Math.sin(t * 3 + pi) : .45;
      } else { o[0] = p.x + (q[0] - .5) * p.s * .7; o[1] = p.y + hop - q[1] * p.s; o[2] = p.z; A[n] = .5; }
      KIND[n++] = 2;
    }
  });

  /* draw */
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  const wideWon = won && W >= 900;
  const sc = wideWon ? Math.min(W * .25, H * .34, 420) : Math.min(W * .45, H * .2, 240);
  const cx = wideWon ? W * .28 : W / 2, cy = wideWon ? H * .06 + sc * .95 : Math.max(84, H * .06) + sc * .95;
  const ry = Math.sin(t * .3) * .14, rx = .1, cyr = Math.cos(ry), syr = Math.sin(ry), cxr = Math.cos(rx), sxr = Math.sin(rx);
  const proj = (x, y, z) => { const xr = x * cyr + z * syr, zr = -x * syr + z * cyr, y2 = y * cxr - zr * sxr, z2 = y * sxr + zr * cxr, f = 2.6 / (2.6 - z2 * .9); return [cx + xr * f * sc, cy - y2 * f * sc, f]; };
  const lerp = reduce ? 1 : .09;
  ctx.fillStyle = `rgb(${ink[0] | 0},${ink[1] | 0},${ink[2] | 0})`;
  let low = 0;
  for (let i = 0; i < TOTAL; i++) {
    const p = P[i], q = T[i];
    p[0] += (q[0] - p[0]) * lerp; p[1] += (q[1] - p[1]) * lerp; p[2] += (q[2] - p[2]) * lerp;
    const [sx, sy, f] = proj(p[0], p[1], p[2]), s = (.8 + f * .75) * Math.max(.8, sc / 190);
    ctx.globalAlpha = A[i] * (won ? .85 : 1);
    ctx.fillRect(sx, sy, s, s);
    if (KIND[i] === 2 && sy > low) low = sy;
  }
  // tell the page where the drawing ends so the words start right under the crowd
  if (Math.abs(low - stageBottom) > 6) { stageBottom = low; document.documentElement.style.setProperty('--stage-bottom', Math.round(low) + 'px'); }
  // dotted frame around the brand slot: the thing being auctioned
  const a = proj(SLOT[0], SLOT[3], MAIN[4]), b = proj(SLOT[1], SLOT[2], MAIN[4]), step = 4;
  ctx.globalAlpha = won ? 1 : .5 + .4 * (.5 + .5 * Math.sin(t * 2.2));
  for (let x = a[0]; x <= b[0]; x += step) { ctx.fillRect(x, a[1], 1.4, 1.4); ctx.fillRect(x, b[1], 1.4, 1.4); }
  for (let y = a[1]; y <= b[1]; y += step) { ctx.fillRect(a[0], y, 1.4, 1.4); ctx.fillRect(b[0], y, 1.4, 1.4); }
  ctx.globalAlpha = 1;
  const winner = (document.body.dataset.winner || '').trim().toUpperCase();
  if (winner) {
    const dots = nameDots(winner);
    ctx.fillStyle = '#c9ffc2';
    for (const slot of SIDE_SLOTS) {
      const topLeft = proj(slot[0], slot[3], slot[4]), bottomRight = proj(slot[1], slot[2], slot[4]);
      const x = Math.min(topLeft[0], bottomRight[0]), y = Math.min(topLeft[1], bottomRight[1]);
      const width = Math.abs(bottomRight[0] - topLeft[0]) * .9, height = Math.abs(bottomRight[1] - topLeft[1]) * .9;
      let textWidth = width, textHeight = textWidth / dots.aspect;
      if (textHeight > height) { textHeight = height; textWidth = textHeight * dots.aspect; }
      const textX = x + (Math.abs(bottomRight[0] - topLeft[0]) - textWidth) / 2;
      const textY = y + (Math.abs(bottomRight[1] - topLeft[1]) - textHeight) / 2;
      const dotSize = Math.max(1, textWidth / 48);
      for (const point of dots.points) ctx.fillRect(textX + point[0] * textWidth, textY + point[1] * textHeight, dotSize, dotSize);
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
