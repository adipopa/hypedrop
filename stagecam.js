// HypeDrop · Spatial Stage Hotspot Overlay
// Hybrid canvas 2D (camera image / live video drawn with object-fit: cover, ad creatives clipped onto the LED panels)
// + a DOM layer of <button> hotspots placed with the same cover math, so clicks and price badges stay on the panels.

window.HD_SLOTS = [
  { id: 'dual-imag',    name: 'Dual IMAG',    short: 'DUAL', line: 'The two big side screens together. In every crowd video of the drop.', mult: 1.6 },
  { id: 'wing-ribbons', name: 'Wing ribbons', short: '',     line: 'The LED ribbons around the side towers. Your logo runs with the beat.', mult: .8 },
  { id: 'main-led',     name: 'Main LED',     short: 'MAIN', line: 'Right behind the artist. Only for sale when the artist allows it.',     mult: 2.5 }
];
HD.slot = id => HD_SLOTS.find(s => s.id === id) || HD_SLOTS[0];
// which slot each physical surface belongs to
HD.SURF_SLOT = { 'side-left': 'dual-imag', 'side-right': 'dual-imag', 'wing-ribbons': 'wing-ribbons', 'main-led': 'main-led' };

HD.STAGE_CAMERAS = {
  'cam-night': { label: 'CAM 1 · Night', src: 'cams/night.jpg', tint: [255, 70, 40] },
  'cam-crowd': { label: 'CAM 2 · Crowd', src: 'cams/crowd.jpg', tint: [255, 90, 50] },
  'cam-pyro':  { label: 'CAM 3 · Pyro',  src: 'cams/pyro.jpg',  tint: [40, 210, 230] },
  'cam-live':  { label: 'CAM 4 · Live',  src: 'stage.mp4', video: true, tint: [120, 120, 255] }
};

// Normalised rects (0..1 of each camera's own frame)
HD.SURFACE_RECTS_BY_CAM = {
  'cam-night': {
    'side-left':  [{ x: .111, y: .391, w: .128, h: .135 }],
    'side-right': [{ x: .771, y: .389, w: .128, h: .135 }],
    'main-led':   [{ x: .413, y: .387, w: .181, h: .158 }],
    'wing-ribbons': [{ x: .095, y: .324, w: .178, h: .048 }, { x: .737, y: .323, w: .178, h: .048 }, { x: .091, y: .551, w: .183, h: .040 }, { x: .736, y: .550, w: .183, h: .040 }]
  },
  'cam-crowd': {
    'side-left':  [{ x: .189, y: .442, w: .137, h: .126 }],
    'side-right': [{ x: .757, y: .440, w: .138, h: .127 }],
    'main-led':   [{ x: .461, y: .431, w: .179, h: .157 }],
    'wing-ribbons': [{ x: .173, y: .377, w: .184, h: .045 }, { x: .733, y: .376, w: .184, h: .045 }, { x: .173, y: .594, w: .185, h: .040 }, { x: .733, y: .593, w: .185, h: .040 }]
  },
  'cam-pyro': {
    'side-left':  [{ x: .193, y: .528, w: .127, h: .124 }],
    'side-right': [{ x: .754, y: .540, w: .120, h: .118 }],
    'main-led':   [{ x: .467, y: .573, w: .122, h: .112 }],
    'wing-ribbons': [{ x: .178, y: .462, w: .165, h: .042 }, { x: .738, y: .481, w: .156, h: .040 }, { x: .176, y: .674, w: .168, h: .036 }, { x: .738, y: .678, w: .160, h: .035 }]
  },
  'cam-live': { // the wide shot: two big screens + two outer screens (used as the ribbon slot); no centre LED in this shot
    'side-left':  [{ x: .2727, y: .2861, w: .0750, h: .1319 }],
    'side-right': [{ x: .6938, y: .2944, w: .0688, h: .1278 }],
    'wing-ribbons': [{ x: .0305, y: .3278, w: .0594, h: .1000 }, { x: .9273, y: .3444, w: .0508, h: .0944 }],
    'main-led': []
  }
};

HD.getCoverDrawRect = function (imgW, imgH, boxW, boxH) {
  const scale = Math.max(boxW / imgW, boxH / imgH), dw = imgW * scale, dh = imgH * scale;
  return { dx: (boxW - dw) / 2, dy: (boxH - dh) / 2, dw, dh };
};

HD.stageCam = function (host, opts) {
  opts = opts || {};
  const camIds = Object.keys(HD.STAGE_CAMERAS);
  host.innerHTML =
    '<div class="stage-interactive-wrap">' +
      '<canvas width="900" height="600"></canvas>' +
      '<div class="stage-hotspots-layer"></div>' +
      '<div class="stage-cam-bar"><div class="cam-pill-group">' +
        camIds.map(id => '<button type="button" class="cam-pill" data-cam-id="' + id + '">' + HD.STAGE_CAMERAS[id].label.replace(/ · (.*)$/, '<span class="cn"> · $1</span>') + '</button>').join('') +
      '</div><div class="cam-right"><button type="button" class="cam-pill prev on">Preview: ON</button><span class="hype-chip">HYPE <b>45</b></span></div></div>' +
    '</div>';
  const wrap = host.firstChild, cv = wrap.querySelector('canvas'), ctx = cv.getContext('2d'), layer = wrap.querySelector('.stage-hotspots-layer');
  const media = {}, logos = {};
  const st = { cam: opts.cam || 'cam-night', selected: null, protect: !!opts.protect, preview: true, creatives: {}, labels: {}, hype: .45 };

  // load cameras + logos
  camIds.forEach(id => {
    const c = HD.STAGE_CAMERAS[id];
    if (c.video) {
      const v = document.createElement('video'); v.src = c.src; v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
      v.addEventListener('loadeddata', () => { v.play().catch(() => {}); });
      media[id] = v;
    } else { const im = new Image(); im.src = c.src; im.onload = () => { if (id === st.cam) layout(); }; media[id] = im; }
  });
  HD_BRANDS.forEach(b => { if (b.logo) { const im = new Image(); im.src = b.logo; logos[b.id] = im; } });

  const dims = m => m instanceof HTMLVideoElement ? [m.videoWidth || 1280, m.videoHeight || 720] : [m.naturalWidth || 1200, m.naturalHeight || 800];
  const camRect = () => { const [w, h] = dims(media[st.cam]); return HD.getCoverDrawRect(w, h, cv.width, cv.height); };
  const surfRects = () => HD.SURFACE_RECTS_BY_CAM[st.cam];

  /* ---------- DOM hotspots ---------- */
  function badgeFor(slot) {
    if (slot === 'main-led' && st.protect) return 'MAIN 🔒';
    if (st.labels[slot]) return st.labels[slot];
    const s = HD.slot(slot), f = opts.floorOf ? opts.floorOf(slot) : Math.round(150 * s.mult / 10) * 10;
    return '€' + f + (s.short ? ' ' + s.short : '');
  }
  function layout() {
    const rect = camRect(), R = surfRects();
    layer.innerHTML = Object.keys(R).flatMap(surf => R[surf].map((nr, idx) => {
      const slot = HD.SURF_SLOT[surf];
      const L = ((rect.dx + nr.x * rect.dw) / cv.width * 100).toFixed(2), T = ((rect.dy + nr.y * rect.dh) / cv.height * 100).toFixed(2);
      const W = (nr.w * rect.dw / cv.width * 100).toFixed(2), H = (nr.h * rect.dh / cv.height * 100).toFixed(2);
      const tag = surf !== 'wing-ribbons' || idx < 2;
      return '<button type="button" class="stage-hotspot" data-surf="' + surf + '" data-slot="' + slot + '" aria-label="' + HD.slot(slot).name + '" style="left:' + L + '%;top:' + T + '%;width:' + W + '%;height:' + H + '%">' +
        (tag ? '<span class="stage-hotspot-tag"></span>' : '') + '</button>';
    })).join('');
    refresh();
  }
  function refresh() {
    layer.querySelectorAll('.stage-hotspot').forEach(b => {
      const slot = b.dataset.slot, prot = slot === 'main-led' && st.protect;
      b.classList.toggle('selected', st.selected === slot && !prot);
      b.classList.toggle('protected', prot);
      b.disabled = !opts.interactive;
      const t = b.querySelector('.stage-hotspot-tag'); if (t) t.textContent = badgeFor(slot);
    });
    wrap.querySelectorAll('.cam-pill[data-cam-id]').forEach(p => p.classList.toggle('active', p.dataset.camId === st.cam));
    const pv = wrap.querySelector('.prev'); pv.textContent = 'Preview: ' + (st.preview ? 'ON' : 'OFF'); pv.classList.toggle('on', st.preview);
  }
  layer.addEventListener('click', e => {
    const b = e.target.closest('.stage-hotspot'); if (!b || !opts.interactive) return;
    if (b.dataset.slot === 'main-led' && st.protect) { opts.onProtected && opts.onProtected(); return; }
    opts.onPick && opts.onPick(b.dataset.slot);
  });
  wrap.querySelector('.cam-pill-group').addEventListener('click', e => { const b = e.target.closest('[data-cam-id]'); if (b) api.cam(b.dataset.camId); });
  wrap.querySelector('.prev').addEventListener('click', () => { st.preview = !st.preview; refresh(); });

  /* ---------- canvas ---------- */
  function size() {
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.max(300, wrap.clientWidth);
    cv.width = Math.round(w * dpr); cv.height = Math.round(w * 2 / 3 * dpr); layout();
  }
  const ro = new ResizeObserver(size); ro.observe(wrap);

  function drawCreative(r, brand, mode, surf, t) {
    const L = logos[brand.id], tint = HD.STAGE_CAMERAS[st.cam].tint;
    ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
    ctx.globalAlpha = mode === 'dim' ? .55 : .95;
    ctx.fillStyle = brand.bg || brand.c1; ctx.fillRect(r.x, r.y, r.w, r.h);
    if (L && L.complete && L.naturalWidth) {
      if (surf === 'wing-ribbons' && r.w > r.h * 2.2) { // ribbon: logos run sideways
        const lh = r.h * .7, lw = lh * L.naturalWidth / L.naturalHeight, gap = lw * .6, step = lw + gap;
        let off = -((t * 40) % step);
        for (let x = r.x + off; x < r.x + r.w; x += step) ctx.drawImage(L, x, r.y + (r.h - lh) / 2, lw, lh);
      } else { // 16:9 creative, logo centred
        const k = Math.min(r.w * .72 / L.naturalWidth, r.h * .6 / L.naturalHeight), lw = L.naturalWidth * k, lh = L.naturalHeight * k;
        ctx.drawImage(L, r.x + (r.w - lw) / 2, r.y + (r.h - lh) / 2, lw, lh);
      }
    }
    // colour harmony with the stage light + LED texture
    ctx.globalAlpha = .22; ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = 'rgb(' + tint.join(',') + ')'; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = .1; ctx.fillStyle = '#000';
    for (let y = r.y; y < r.y + r.h; y += 3) ctx.fillRect(r.x, y, r.w, 1);
    const sw = (t * .5) % 1.6 - .3; ctx.globalAlpha = .18;
    const g = ctx.createLinearGradient(r.x + r.w * (sw - .2), 0, r.x + r.w * (sw + .2), 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(r.x, r.y, r.w, r.h);
    if (mode === 'preview' && r.h > 26) {
      ctx.globalAlpha = .9; ctx.fillStyle = 'rgba(0,0,0,.6)'; const fs = Math.max(9, Math.round(r.h * .1));
      ctx.font = '700 ' + fs + 'px Inter,system-ui,sans-serif'; const txt = 'PREVIEW · ' + HD.SURF_SLOT[surf].toUpperCase();
      const tw = ctx.measureText(txt).width; ctx.fillRect(r.x + 4, r.y + 4, tw + 10, fs + 6); ctx.fillStyle = '#2BFF1C'; ctx.fillText(txt, r.x + 9, r.y + fs + 6);
    }
    ctx.restore();
  }
  function frame(ms) {
    const t = ms / 1000, m = media[st.cam];
    ctx.fillStyle = '#05060A'; ctx.fillRect(0, 0, cv.width, cv.height);
    const ready = m instanceof HTMLVideoElement ? m.readyState >= 2 : m.complete && m.naturalWidth;
    if (ready) {
      const rc = camRect(); ctx.drawImage(m, rc.dx, rc.dy, rc.dw, rc.dh);
      if (st.preview) {
        const R = surfRects();
        Object.keys(R).forEach(surf => {
          const slot = HD.SURF_SLOT[surf], cr = st.creatives[slot];
          if (!cr || (slot === 'main-led' && st.protect && cr.mode !== 'live')) return;
          R[surf].forEach(nr => drawCreative({ x: rc.dx + nr.x * rc.dw, y: rc.dy + nr.y * rc.dh, w: nr.w * rc.dw, h: nr.h * rc.dh }, HD.brand(cr.brand), cr.mode, surf, t));
        });
      }
      // a soft vignette so the panels read first
      const vg = ctx.createRadialGradient(cv.width / 2, cv.height * .45, cv.height * .3, cv.width / 2, cv.height * .45, cv.width * .75);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, cv.width, cv.height);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const api = {
    cam(id) {
      if (!HD.STAGE_CAMERAS[id]) return; st.cam = id;
      const m = media[id]; if (m instanceof HTMLVideoElement) m.play().catch(() => {});
      if (m instanceof HTMLVideoElement && m.readyState < 1) m.addEventListener('loadedmetadata', layout, { once: true });
      layout();
    },
    select(slot) { st.selected = slot; refresh(); },
    ad(slot, brandId, mode) { if (brandId) st.creatives[slot] = { brand: brandId, mode: mode || 'live' }; else delete st.creatives[slot]; },
    clearAds() { st.creatives = {}; },
    label(slot, text) { if (text) st.labels[slot] = text; else delete st.labels[slot]; refresh(); },
    protect(on) { st.protect = !!on; refresh(); },
    hype(v) { const b = wrap.querySelector('.hype-chip b'); if (b) b.textContent = Math.round(v * 100); },
    refresh,
    artist() {}
  };
  api.cam(st.cam);
  return api;
};
