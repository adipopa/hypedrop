// HypeDrop stage view: an original, minimal night-stage drawing with 5 LED screens.
// Slots: main = centre screen, side = the two screens next to the stage, outer = the two far screens.
window.HD_SLOTS = [
  { id: 'main',  name: 'Main screens',  line: 'The two big screens beside the stage. In every crowd video of the drop.', mult: 2, screens: ['L1', 'R1'] },
  { id: 'outer', name: 'Outer screens', line: 'The far screens, seen from the back, the bars and the camping.',        mult: 1, screens: ['L2', 'R2'] }
];

HD.slot = id => HD_SLOTS.find(s => s.id === id) || HD_SLOTS[0];

HD.stage = function (host, opts) {
  opts = opts || {};
  const NS = 'http://www.w3.org/2000/svg';
  const SCR = {
    MAIN: { x: 600, y: 205, w: 400, h: 225, fs: 70, slot: 'deco' },
    L1:   { x: 318, y: 248, w: 180, h: 112, fs: 34, slot: 'main' },
    R1:   { x: 1102, y: 248, w: 180, h: 112, fs: 34, slot: 'main' },
    L2:   { x: 110, y: 290, w: 128, h: 78,  fs: 24, slot: 'outer' },
    R2:   { x: 1362, y: 290, w: 128, h: 78,  fs: 24, slot: 'outer' }
  };
  const P = 'hd' + Math.random().toString(36).slice(2, 7) + '-';
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  let s = '<svg viewBox="0 0 1600 720" xmlns="' + NS + '" class="hd-stage" role="img" aria-label="Festival stage with five LED screens">';
  s += '<defs>' +
    '<linearGradient id="' + P + 'sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050506"/><stop offset=".62" stop-color="#0a0f0a"/><stop offset="1" stop-color="#050506"/></linearGradient>' +
    '<radialGradient id="' + P + 'haze" cx=".5" cy=".66" r=".5"><stop offset="0" stop-color="#2BFF1C" stop-opacity=".22"/><stop offset="1" stop-color="#2BFF1C" stop-opacity="0"/></radialGradient>' +
    '<linearGradient id="' + P + 'beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#e9ffe6" stop-opacity=".34"/><stop offset="1" stop-color="#e9ffe6" stop-opacity="0"/></linearGradient>' +
    '<linearGradient id="' + P + 'idle" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d2a0b"/><stop offset="1" stop-color="#040a04"/></linearGradient>' +
    HD_BRANDS.map(b => '<linearGradient id="' + P + 'g-' + b.id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + b.c1 + '"/><stop offset="1" stop-color="' + b.c2 + '"/></linearGradient>').join('') +
    '</defs>';
  s += '<rect width="1600" height="720" fill="url(#' + P + 'sky)"/>';
  s += '<ellipse cx="800" cy="470" rx="760" ry="230" fill="url(#' + P + 'haze)"/>';
  // beams
  [640, 720, 800, 880, 960].forEach((bx, i) => {
    s += '<polygon class="beam" style="animation-delay:' + (-i * 1.7) + 's;transform-origin:' + bx + 'px 192px" points="' + bx + ',192 ' + (bx - 70 + i * 30) + ',-40 ' + (bx - 40 + i * 30) + ',-40" fill="url(#' + P + 'beam)"/>';
  });
  // roof + speakers + stage floor
  s += '<polygon points="515,150 1085,150 1115,192 485,192" fill="#0e0e10"/>';
  for (let x = 530; x <= 1070; x += 18) s += '<circle cx="' + x + '" cy="186" r="2.2" fill="#dfffda" opacity=".75"/>';
  s += '<rect x="548" y="200" width="34" height="180" rx="4" fill="#0b0b0c"/><rect x="1018" y="200" width="34" height="180" rx="4" fill="#0b0b0c"/>';
  s += '<rect x="470" y="432" width="660" height="40" fill="#0b0b0c"/><rect x="470" y="432" width="660" height="3" fill="#2BFF1C" opacity=".7"/>';
  // poles for side screens
  [['L1', 404], ['R1', 1188], ['L2', 172], ['R2', 1424]].forEach(([k, x]) => { const c = SCR[k]; s += '<rect x="' + (x - 3) + '" y="' + (c.y + c.h) + '" width="6" height="' + (470 - c.y - c.h) + '" fill="#121214"/>'; });
  s += '<rect x="0" y="468" width="1600" height="6" fill="#0a0a0b"/>';
  // screens
  Object.entries(SCR).forEach(([k, c]) => {
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
    s += '<g class="scr" data-k="' + k + '" data-slot="' + c.slot + '"' + (opts.interactive ? ' tabindex="0" role="button" aria-label="' + HD.slot(c.slot).name + '"' : '') + '>' +
      '<rect x="' + (c.x - 6) + '" y="' + (c.y - 6) + '" width="' + (c.w + 12) + '" height="' + (c.h + 12) + '" rx="4" fill="#151518"/>' +
      '<rect class="idle" x="' + c.x + '" y="' + c.y + '" width="' + c.w + '" height="' + c.h + '" fill="url(#' + P + 'idle)"/>' +
      '<text class="art" x="' + cx + '" y="' + (cy + c.fs * .35) + '" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="' + c.fs + '" fill="#2BFF1C" opacity=".85">HYPEDROP</text>' +
      '<g class="ad" opacity="0"><rect class="adbg" x="' + c.x + '" y="' + c.y + '" width="' + c.w + '" height="' + c.h + '"/>' +
      '<text class="adtx" x="' + cx + '" y="' + (cy + c.fs * .35) + '" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="' + c.fs + '"></text></g>' +
      '<rect class="sel" x="' + (c.x - 10) + '" y="' + (c.y - 10) + '" width="' + (c.w + 20) + '" height="' + (c.h + 20) + '" rx="6" fill="none" stroke="#2BFF1C" stroke-width="4"/>' +
      '<g class="lab" opacity="0" transform="translate(' + cx + ' ' + (c.y - 26) + ')"><rect class="labbg" x="-60" y="-22" width="120" height="34" rx="17" fill="#0d0d0d" stroke="rgba(255,255,255,.18)"/>' +
      '<text class="labtx" x="0" y="1" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-weight="700" font-size="17" fill="#f2f2f2"></text></g>' +
      '</g>';
  });
  // crowd: three rows, nearer rows larger and darker, with phone lights
  [[505, 9, 11, '#0a0b0a'], [555, 13, 16, '#070807'], [625, 19, 24, '#040404']].forEach(([y, r, step, col], row) => {
    for (let x = -10; x < 1620; x += step + rnd() * step * .6) {
      const yy = y + rnd() * 10, rr = r * (.85 + rnd() * .3);
      s += '<circle cx="' + x + '" cy="' + yy + '" r="' + rr + '" fill="' + col + '"/><rect x="' + (x - rr * 1.3) + '" y="' + (yy + rr * .7) + '" width="' + rr * 2.6 + '" height="' + (720 - yy) + '" rx="' + rr + '" fill="' + col + '"/>';
      if (rnd() < .16) {
        const ax = x + (rnd() < .5 ? -1 : 1) * rr * 1.1, ay = yy - rr * 2.6;
        s += '<line x1="' + x + '" y1="' + (yy + rr) + '" x2="' + ax + '" y2="' + ay + '" stroke="' + col + '" stroke-width="' + rr * .55 + '" stroke-linecap="round"/>';
        s += '<rect class="ph" style="animation-delay:' + (-rnd() * 4).toFixed(2) + 's" x="' + (ax - rr * .32) + '" y="' + (ay - rr * .9) + '" width="' + rr * .64 + '" height="' + rr * 1.05 + '" rx="2" fill="#f4fff2"/>';
      }
    }
  });
  s += '</svg>';
  host.innerHTML = s;
  const svg = host.querySelector('svg');
  const groups = k => [...svg.querySelectorAll('.scr' + (k ? '[data-slot="' + k + '"]' : ''))];

  if (opts.interactive) {
    const pick = g => { if (opts.onPick) opts.onPick(g.dataset.slot); };
    groups().forEach(g => {
      g.addEventListener('click', () => pick(g));
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(g); } });
      g.addEventListener('pointerenter', () => groups(g.dataset.slot).forEach(x => x.classList.add('hov')));
      g.addEventListener('pointerleave', () => groups(g.dataset.slot).forEach(x => x.classList.remove('hov')));
    });
  }

  return {
    svg,
    select(slot) { groups().forEach(g => g.classList.toggle('on', g.dataset.slot === slot)); },
    artist(name) { svg.querySelectorAll('.art').forEach(t => t.textContent = name); },
    ad(slot, brandId) {
      groups(slot).forEach(g => {
        const a = g.querySelector('.ad');
        if (!brandId) { a.classList.remove('show'); a.setAttribute('opacity', '0'); return; }
        const b = HD.brand(brandId);
        g.querySelector('.adbg').setAttribute('fill', 'url(#' + P + 'g-' + b.id + ')');
        const t = g.querySelector('.adtx'); t.textContent = b.name; t.setAttribute('fill', b.ink);
        a.setAttribute('opacity', '1'); a.classList.remove('show'); void a.getBoundingClientRect(); a.classList.add('show');
      });
    },
    clearAds() { groups().forEach(g => { const a = g.querySelector('.ad'); a.setAttribute('opacity', '0'); a.classList.remove('show'); }); },
    label(slot, text) {
      groups(slot).forEach(g => {
        const l = g.querySelector('.lab');
        if (!text) { l.setAttribute('opacity', '0'); return; }
        const t = g.querySelector('.labtx'); t.textContent = text;
        const w = Math.max(90, text.length * 9.6 + 30);
        const bg = g.querySelector('.labbg'); bg.setAttribute('x', -w / 2); bg.setAttribute('width', w);
        l.setAttribute('opacity', '1');
      });
    }
  };
};

// Footage version: the real wide shot (stage.mp4) with the four LED screens mapped as tappable areas.
HD.stageVideo = function (host, opts) {
  opts = opts || {};
  const P = 'hv' + Math.random().toString(36).slice(2, 7) + '-';
  const SCR = {
    L2: { x: 39,  y: 236, w: 76, h: 72, slot: 'outer' },
    L1: { x: 349, y: 206, w: 96, h: 95, slot: 'main' },
    R1: { x: 888, y: 212, w: 88, h: 92, slot: 'main' },
    R2: { x: 1187, y: 248, w: 65, h: 68, slot: 'outer' }
  };
  let s = '<div class="hd-vstage"><video src="' + (opts.src || 'stage.mp4') + '" poster="' + (opts.poster || 'stage-poster.jpg') + '" muted loop playsinline autoplay preload="auto"></video>';
  s += '<svg viewBox="0 0 1280 720" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Live stage with four LED screens"><defs>' +
    HD_BRANDS.map(b => '<linearGradient id="' + P + 'g-' + b.id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + b.c1 + '"/><stop offset="1" stop-color="' + b.c2 + '"/></linearGradient>').join('') + '</defs>';
  Object.entries(SCR).forEach(([k, c]) => {
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2, pad = 9, L = 14;
    const x0 = c.x - pad, y0 = c.y - pad, x1 = c.x + c.w + pad, y1 = c.y + c.h + pad;
    const br = 'M' + x0 + ' ' + (y0 + L) + 'V' + y0 + 'H' + (x0 + L) + 'M' + (x1 - L) + ' ' + y0 + 'H' + x1 + 'V' + (y0 + L) +
      'M' + x1 + ' ' + (y1 - L) + 'V' + y1 + 'H' + (x1 - L) + 'M' + (x0 + L) + ' ' + y1 + 'H' + x0 + 'V' + (y1 - L);
    s += '<g class="scr" data-k="' + k + '" data-slot="' + c.slot + '"' + (opts.interactive ? ' tabindex="0" role="button" aria-label="' + HD.slot(c.slot).name + '"' : '') + '>' +
      '<rect x="' + (c.x - 34) + '" y="' + (c.y - 34) + '" width="' + (c.w + 68) + '" height="' + (c.h + 68) + '" fill="transparent"/>' +
      '<g class="ad" opacity="0"><rect class="adbg" x="' + c.x + '" y="' + c.y + '" width="' + c.w + '" height="' + c.h + '"/>' +
      '<image class="adimg" x="' + (c.x + c.w * .12) + '" y="' + (c.y + c.h * .12) + '" width="' + (c.w * .76) + '" height="' + (c.h * .76) + '" preserveAspectRatio="xMidYMid meet"/>' +
      '<text class="adtx" x="' + cx + '" y="' + (cy + c.h * .1) + '" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="' + Math.round(c.h * .3) + '" textLength="' + Math.round(c.w * .84) + '" lengthAdjust="spacingAndGlyphs"></text></g>' +
      '<path class="sel" d="' + br + '" fill="none" stroke="#2BFF1C" stroke-width="3" stroke-linecap="round"/>' +
      '<g class="lab" opacity="0" transform="translate(' + cx + ' ' + (c.y - 30) + ')"><rect class="labbg" x="-50" y="-17" width="100" height="28" rx="14" fill="rgba(13,13,13,.85)" stroke="rgba(255,255,255,.18)"/>' +
      '<text class="labtx" x="0" y="2" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-weight="700" font-size="14" fill="#f2f2f2"></text></g>' +
      '</g>';
  });
  s += '</svg></div>';
  host.innerHTML = s;
  const wrap = host.firstChild, svg = wrap.querySelector('svg'), vid = wrap.querySelector('video');
  vid.play && vid.play().catch(() => {});
  const groups = k => [...svg.querySelectorAll('.scr' + (k ? '[data-slot="' + k + '"]' : ''))];
  if (opts.interactive) {
    groups().forEach(g => {
      g.addEventListener('click', () => opts.onPick && opts.onPick(g.dataset.slot));
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.onPick && opts.onPick(g.dataset.slot); } });
      g.addEventListener('pointerenter', () => groups(g.dataset.slot).forEach(x => x.classList.add('hov')));
      g.addEventListener('pointerleave', () => groups(g.dataset.slot).forEach(x => x.classList.remove('hov')));
    });
  }
  return {
    svg, video: vid,
    select(slot) { groups().forEach(g => g.classList.toggle('on', g.dataset.slot === slot)); },
    artist() {},
    ad(slot, brandId) {
      groups(slot).forEach(g => {
        const a = g.querySelector('.ad');
        if (!brandId) { a.setAttribute('opacity', '0'); a.classList.remove('show'); return; }
        const b = HD.brand(brandId);
        g.querySelector('.adbg').setAttribute('fill', b.bg || ('url(#' + P + 'g-' + b.id + ')'));
        const t = g.querySelector('.adtx'), im = g.querySelector('.adimg');
        if (b.logo) { im.setAttribute('href', b.logo); t.textContent = ''; }
        else { im.removeAttribute('href'); t.textContent = b.name; t.setAttribute('fill', b.ink); }
        a.setAttribute('opacity', '1'); a.classList.remove('show'); void a.getBoundingClientRect(); a.classList.add('show');
      });
    },
    clearAds() { groups().forEach(g => { const a = g.querySelector('.ad'); a.setAttribute('opacity', '0'); a.classList.remove('show'); }); },
    label(slot, text) {
      groups(slot).forEach(g => {
        const l = g.querySelector('.lab');
        if (!text) { l.setAttribute('opacity', '0'); return; }
        g.querySelector('.labtx').textContent = text;
        const w = Math.max(70, text.length * 8 + 24), bg = g.querySelector('.labbg');
        bg.setAttribute('x', -w / 2); bg.setAttribute('width', w);
        l.setAttribute('opacity', '1');
      });
    }
  };
};
