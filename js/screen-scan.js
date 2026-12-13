/* Lobby "how it works": scroll on the QR screen and the static page turns into a motion clip of a phone
   gliding up and scanning the QR (106 frames rendered in code, scan/f001.webp ...). The scroll scrubs it,
   eased like a camera move; scrolling back returns to the live lobby. Only active in the lobby view. */
(() => {
  const N = 106, src = i => 'scan/f' + String(i + 1).padStart(3, '0') + '.webp';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wrap = document.createElement('div');
  wrap.id = 'scanfx';
  wrap.innerHTML = '<canvas aria-label="A phone scans the QR code on this screen and opens the bid page"></canvas>' +
    '<div class="scanhint" id="scanhint">Scroll to see the scan</div>';
  document.body.appendChild(wrap);
  const st = document.createElement('style');
  st.textContent = `
#scanfx{position:fixed;inset:0;z-index:8;pointer-events:none;opacity:0;background:#0d0d0d;transition:opacity .25s linear}
#scanfx canvas{display:block;width:100%;height:100%}
#scanfx .scanhint{position:fixed;right:4vw;bottom:3vh;font:700 1.7vh Inter,sans-serif;text-transform:uppercase;letter-spacing:.08em;
  color:#0d0d0d;background:var(--g);padding:.9vh 1.6vh;border-radius:999px;opacity:0;transition:opacity .5s,transform .5s;transform:translateY(1vh)}
body[data-view=lobby] #scanfx .scanhint.show{opacity:.9;transform:none}
body:not([data-view=lobby]) #scanfx{opacity:0!important}`;
  document.head.appendChild(st);
  const cv = wrap.querySelector('canvas'), cx = cv.getContext('2d'), hint = wrap.querySelector('.scanhint');
  const frames = new Array(N);
  let loaded = false, shown = -1, cur = 0, target = 0, raf = 0;

  function size() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); shown = -1; draw(Math.round(cur * (N - 1)));
  }
  function draw(i) {
    for (let j = Math.max(0, Math.min(N - 1, i)); j >= 0; j--) {
      const im = frames[j];
      if (im && im.complete && im.naturalWidth) {
        if (j === shown) return;
        const s = Math.max(cv.width / im.naturalWidth, cv.height / im.naturalHeight);      // cover
        const w = im.naturalWidth * s, h = im.naturalHeight * s;
        cx.fillStyle = '#0d0d0d'; cx.fillRect(0, 0, cv.width, cv.height);
        cx.drawImage(im, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
        shown = j; return;
      }
    }
  }
  function load() {
    if (loaded) return; loaded = true;
    const order = [0, N - 1];
    for (let s = 32; s >= 1; s >>= 1) for (let i = 0; i < N; i += s) if (!order.includes(i)) order.push(i);
    order.forEach(i => {
      const im = new Image(); im.decoding = 'async';
      im.onload = () => { if (i === 0) { size(); hint.classList.add('show'); } };
      im.src = src(i); frames[i] = im;
    });
  }
  function tick() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(function step() {
      cur += (target - cur) * .12;                         // silky ease toward the scroll position
      if (Math.abs(target - cur) < .0015) cur = target;
      draw(Math.round(cur * (N - 1)));
      wrap.style.opacity = Math.min(1, cur * 40).toFixed(3); // first notch: static page hands over to the clip
      hint.classList.toggle('show', cur < .02 && loaded);
      if (cur !== target) raf = requestAnimationFrame(step);
    });
  }
  const lobby = () => document.body.dataset.view === 'lobby';
  function nudge(dy) {
    if (!lobby()) return;
    load();
    target = Math.max(0, Math.min(1, target + dy / (innerHeight * 2.4)));
    if (reduce) { target = target > 0 ? 1 : 0; cur = target; }
    tick();
  }
  addEventListener('wheel', e => nudge(e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY), { passive: true });
  let ty = null;
  addEventListener('touchstart', e => { ty = e.touches[0].clientY; }, { passive: true });
  addEventListener('touchmove', e => { if (ty == null) return; const y = e.touches[0].clientY; nudge((ty - y) * 1.6); ty = y; }, { passive: true });
  addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'PageDown') nudge(innerHeight * .4);
    if (e.key === 'ArrowUp' || e.key === 'PageUp') nudge(-innerHeight * .4);
  });
  addEventListener('resize', size);
  // leaving the lobby (bidding opens) always resets to the live page
  new MutationObserver(() => { if (!lobby()) { target = cur = 0; wrap.style.opacity = 0; } })
    .observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  // preload quietly after the page settles so the first scroll is instant
  setTimeout(load, 1500);
})();
