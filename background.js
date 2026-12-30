/* ==========================================================================
   www.fenildoshi.com — light/dark toggle and the animated background.

   Background: "attention flow across ViT patches". Each side margin is a faint
   grid of image patches whose tints form a soft "image" (a few blob-shaped
   regions = semantic classes). Every so often a query patch attends:
     - positional arcs: short hops to its spatial neighbours        (--fx-pos)
     - semantic arcs:   longer hops to distant patches of its region (--fx-sem)
   and keys light up when an arc lands.

   Layouts
     >= 1100px wide: fixed canvas, drawn only in the two side margins, fading
                     out toward the content column.
     narrower:       a band at the top of the page behind the header, fading
                     downward; it scrolls away and pauses when off-screen.
   In both, a soft clear circle surrounds the light/dark button so it stays
   easy to see.
   Interaction (mouse/trackpad only, margin layout only): moving the cursor
   leaves a faint trail of query outlines; resting on a patch for ~0.2s makes
   it the query, with one steady set of arcs (3 positional + 2 semantic) that
   fades once the cursor moves on.

   Runs at 30 fps, pauses in hidden tabs, and draws a single still frame when
   the visitor prefers reduced motion. Colors come from the --fx-* CSS
   variables in stylesheet.css.
   ========================================================================== */
(function () {
  'use strict';

  var root = document.documentElement;

  /* ---------------- light / dark toggle ----------------
     The starting theme is set by a small inline script in <head>: light,
     unless the visitor picked dark on an earlier visit. */
  var toggle = document.querySelector('.theme-toggle');

  function labelToggle() {
    if (!toggle) return;
    var dark = root.dataset.theme === 'dark';
    toggle.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    toggle.title = dark ? 'Light mode' : 'Dark mode';
  }

  if (toggle) {
    labelToggle();
    toggle.addEventListener('click', function () {
      var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem('theme', next); } catch (e) { /* storage unavailable */ }
      labelToggle();
      window.dispatchEvent(new Event('themechange'));
    });
  }

  /* ---------------- canvas setup ---------------- */
  var CONTENT_WIDTH = 816;      // .page max-width in stylesheet.css
  var GAP = 12;                 // breathing room between the effect and the content
  var MARGIN_LAYOUT_MIN = 1100; // below this, use the top band instead of margins
  var BAND_MAX = 360;           // band height on phones (px)
  var BAND_ALPHA = 0.8;         // band is a touch fainter: text sits on top of it
  var INTENSITY = 1.5;          // overall strength of the effect
  var FPS = 30;

  var canvas = document.createElement('canvas');
  var ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) return;
  canvas.className = 'bg-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(canvas, document.body.firstChild);

  var reducedMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  var mouseMQ = window.matchMedia('(hover: hover) and (pointer: fine)');

  var W = 0, H = 0, M = 0;
  var mode = 'margins';         // 'margins' | 'band'
  var regions = [];
  var time = 0;
  var colors = {};
  var strength = 1, layoutAlpha = 1;
  var pointer = { x: -1e4, y: -1e4, active: false };
  var interactive = false, offscreen = false, warmed = false;

  function rgba(key, alpha) {
    var a = alpha * INTENSITY * strength * layoutAlpha;
    return 'rgba(' + colors[key] + ',' + (a < 0 ? 0 : a > 1 ? 1 : a.toFixed(3)) + ')';
  }

  function readColors() {
    var cs = getComputedStyle(root);
    ['pos', 'sem', 'ink', 'glow'].forEach(function (k) {
      colors[k] = cs.getPropertyValue('--fx-' + k).trim();
    });
    strength = parseFloat(cs.getPropertyValue('--fx-strength')) || 1;
  }

  function seededRandom(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function roundRect(x, y, w, h, r) {
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
  }

  /* ---------------- scene: attention flow ---------------- */
  var CELL = 22;                // grid pitch (px)
  var SIZE = 14;                // patch square size (px)
  var RADIUS = 3;
  var CLASS_ALPHA = [0.022, 0.036, 0.052, 0.075];
  var SEM_MIN = 6, SEM_MAX = 18; // ambient semantic arc length, in patches
  var MAX_ARCS = 160;
  var HOVER = { dwell: 0.2, pos: 3, sem: 2, semMax: 14, fade: 0.45 };

  var rand = Math.random;
  var sides = [];
  var arcs = [];
  var spawnTimer = 0;
  var nextSide = 0;
  var hover = { side: -1, idx: -1, dwell: 0, spawned: false, arcs: [] };

  // R = { x, y, w, h, align: 'left' | 'right' | 'center' }
  function buildSide(R, k) {
    var r = seededRandom(k ? 7331 : 1337);
    var pad = 10;
    var cols = Math.max(0, Math.floor((R.w - (R.align === 'center' ? 2 * pad : pad)) / CELL));
    var rows = Math.ceil(R.h / CELL) + 1;
    var ox = R.align === 'left' ? R.x + pad
           : R.align === 'right' ? R.x + R.w - pad - cols * CELL
           : R.x + (R.w - cols * CELL) / 2;
    var oy = R.y + (R.h - rows * CELL) / 2;

    // A soft "image": a handful of blobs plus a gentle ripple.
    var blobs = [];
    for (var b = 0; b < 8; b++) {
      blobs.push({ x: r() * cols, y: r() * rows, sig: 1.8 + r() * 3.5, a: 0.6 + r() * 0.8 });
    }
    var patches = [];
    var vals = [];
    for (var row = 0; row < rows; row++) {
      for (var c = 0; c < cols; c++) {
        var v = 0.12 * Math.sin(c * 0.7 + row * 0.31);
        for (b = 0; b < blobs.length; b++) {
          var dx = c - blobs[b].x, dy = row - blobs[b].y, sg = blobs[b].sig;
          v += blobs[b].a * Math.exp(-(dx * dx + dy * dy) / (2 * sg * sg));
        }
        vals.push(v);
        patches.push({
          x: ox + c * CELL + CELL / 2,
          y: oy + row * CELL + CELL / 2,
          c: c, row: row, v: v, cls: 0, act: 0, query: 0
        });
      }
    }

    // Quantile thresholds -> 4 semantic classes.
    var sorted = vals.slice().sort(function (a, b) { return a - b; });
    var q = function (p) { return sorted[Math.floor(p * (sorted.length - 1))] || 0; };
    var t1 = q(0.45), t2 = q(0.7), t3 = q(0.88);
    var byClass = [[], [], [], []];
    patches.forEach(function (p, i) {
      p.cls = p.v > t3 ? 3 : p.v > t2 ? 2 : p.v > t1 ? 1 : 0;
      byClass[p.cls].push(i);
    });

    return {
      cols: cols, rows: rows, ox: ox, oy: oy, align: R.align,
      xmin: R.x, xmax: R.x + R.w,
      patches: patches, byClass: byClass
    };
  }

  function addArc(k, from, to, kind, w, delay, pinned) {
    if (arcs.length >= MAX_ARCS && !pinned) return null;
    var side = sides[k], a = side.patches[from], b = side.patches[to];
    var dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    var bend = kind === 'sem' && side.align !== 'center'
      ? 0.28 * (side.align === 'left' ? 1 : -1) * (dy >= 0 ? 1 : -1)   // bulge away from the content
      : (kind === 'sem' ? 0.28 : 0.35) * (rand() < 0.5 ? -1 : 1);
    var cx = (a.x + b.x) / 2 - dy * bend;
    var cy = (a.y + b.y) / 2 + dx * bend;
    cx = Math.max(side.xmin + 4, Math.min(side.xmax - 4, cx));
    var grow = kind === 'pos' ? 0.45 : 0.9 + len / 600;
    var arc = {
      side: k, to: to, kind: kind, w: w,
      ax: a.x, ay: a.y, cx: cx, cy: cy, bx: b.x, by: b.y,
      age: -delay, grow: grow,
      end: pinned ? Infinity : grow + 0.5,     // when the fade-out starts
      fade: pinned ? HOVER.fade : 0.9,
      pinned: !!pinned, phase: rand() * 6.283,
      landed: false, dead: false
    };
    arcs.push(arc);
    return arc;
  }

  // nearest neighbours, weight falling off with distance (normalised to 1)
  function positionalKeys(side, q, n) {
    var cand = [];
    for (var dy = -2; dy <= 2; dy++) {
      for (var dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        var c = q.c + dx, r = q.row + dy;
        if (c < 0 || r < 0 || c >= side.cols || r >= side.rows) continue;
        cand.push({ i: r * side.cols + c, w: Math.exp(-(dx * dx + dy * dy) / 2.5) * (0.6 + 0.4 * rand()) });
      }
    }
    cand.sort(function (a, b) { return b.w - a.w; });
    cand = cand.slice(0, n);
    var top = cand.length ? cand[0].w : 1;
    cand.forEach(function (x) { x.w /= top; });
    return cand;
  }

  // distant patches from the same region
  function semanticKeys(side, q, n, minD, maxD) {
    var pool = side.byClass[q.cls], out = [];
    for (var t = 0; t < 80 && out.length < n; t++) {
      var j = pool[(rand() * pool.length) | 0];
      var p = side.patches[j];
      var d = Math.hypot(p.c - q.c, p.row - q.row);
      if (d >= minD && d <= maxD && out.indexOf(j) < 0) out.push(j);
    }
    return out;
  }

  function spawnAmbient(k, qi) {
    var side = sides[k], q = side.patches[qi];
    if (!q) return;
    q.act = Math.max(q.act, 0.7);
    q.query = 1;
    positionalKeys(side, q, 3 + (rand() < 0.5 ? 1 : 0)).forEach(function (c, i) {
      addArc(k, qi, c.i, 'pos', c.w, i * 0.05, false);
    });
    semanticKeys(side, q, 1 + (rand() < 0.4 ? 1 : 0), SEM_MIN, SEM_MAX).forEach(function (j, i) {
      addArc(k, qi, j, 'sem', 0.6 + 0.4 * rand(), 0.12 + i * 0.08, false);
    });
  }

  function spawnHover(k, qi) {
    var side = sides[k], q = side.patches[qi];
    hover.arcs = [];
    positionalKeys(side, q, HOVER.pos).forEach(function (c, i) {
      hover.arcs.push(addArc(k, qi, c.i, 'pos', c.w, i * 0.06, true));
    });
    semanticKeys(side, q, HOVER.sem, SEM_MIN, HOVER.semMax).forEach(function (j, i) {
      hover.arcs.push(addArc(k, qi, j, 'sem', 0.75 + 0.25 * rand(), 0.15 + i * 0.1, true));
    });
  }

  function releaseHover() {
    hover.arcs.forEach(function (a) {
      if (!a) return;
      if (a.age <= 0) a.dead = true;   // never started: drop it
      else a.end = a.age;              // start fading now
    });
    hover.arcs = [];
  }

  function layoutScene() {
    sides = regions.map(function (R, k) { return buildSide(R, k); });
    arcs = [];
    hover = { side: -1, idx: -1, dwell: 0, spawned: false, arcs: [] };
  }

  function step(dt) {
    var k, i;
    var decay = Math.exp(-dt * 1.4);
    for (k = 0; k < sides.length; k++) {
      var ps = sides[k].patches;
      for (i = 0; i < ps.length; i++) {
        var p = ps[i];
        if (p.act) p.act = p.act > 0.01 ? p.act * decay : 0;
        if (p.query) p.query = Math.max(0, p.query - dt * 1.6);
      }
    }

    for (i = arcs.length - 1; i >= 0; i--) {
      var a = arcs[i];
      a.age += dt;
      var key = sides[a.side] && sides[a.side].patches[a.to];
      if (!a.landed && a.age >= a.grow) {
        a.landed = true;
        key.act = Math.min(1, Math.max(key.act, a.w * (a.kind === 'sem' ? 0.9 : 0.7)));
      }
      if (a.pinned && a.landed && a.end === Infinity) {
        key.act = Math.max(key.act, a.w * (a.kind === 'sem' ? 0.75 : 0.55));
      }
      if (a.dead || a.age > a.end + a.fade) arcs.splice(i, 1);
    }

    // ambient queries, alternating between regions
    spawnTimer -= dt;
    if (spawnTimer <= 0 && sides.length) {
      spawnTimer = 0.55 + rand() * 0.5;
      var sk = nextSide % sides.length;
      nextSide = sk + 1;
      var sd = sides[sk];
      if (sd.patches.length) spawnAmbient(sk, (rand() * sd.patches.length) | 0);
    }

    // which patch is under the cursor?
    var idx = -1, side = -1;
    if (pointer.active && !nearHole(pointer.x, pointer.y)) {
      for (k = 0; k < sides.length; k++) {
        var sd2 = sides[k];
        if (!sd2.cols) continue;
        var c = Math.floor((pointer.x - sd2.ox) / CELL), r = Math.floor((pointer.y - sd2.oy) / CELL);
        if (c >= 0 && c < sd2.cols && r >= 0 && r < sd2.rows) { side = k; idx = r * sd2.cols + c; }
      }
    }
    if (idx !== hover.idx || side !== hover.side) {
      releaseHover();
      hover.idx = idx;
      hover.side = side;
      hover.dwell = 0;
      hover.spawned = false;
    }
    if (hover.idx >= 0) {
      hover.dwell += dt;
      var qp = sides[hover.side].patches[hover.idx];
      // faint outline while passing over, full once the cursor settles
      qp.query = Math.max(qp.query, Math.min(1, 0.25 + hover.dwell / HOVER.dwell));
      if (!hover.spawned && hover.dwell >= HOVER.dwell) {
        qp.act = Math.max(qp.act, 0.8);
        spawnHover(hover.side, hover.idx);
        hover.spawned = true;
      }
      if (hover.spawned) qp.act = Math.max(qp.act, 0.6);
    }
  }

  function drawScene() {
    var k, i, p, half = SIZE / 2;

    for (k = 0; k < sides.length; k++) {
      var side = sides[k];
      // the faint "image" of patches, one path per class
      for (var cl = 0; cl < 4; cl++) {
        var list = side.byClass[cl];
        ctx.beginPath();
        for (i = 0; i < list.length; i++) {
          p = side.patches[list[i]];
          roundRect(p.x - half, p.y - half, SIZE, SIZE, RADIUS);
        }
        ctx.fillStyle = rgba('ink', CLASS_ALPHA[cl]);
        ctx.fill();
      }
      // activated keys and query outlines
      for (i = 0; i < side.patches.length; i++) {
        p = side.patches[i];
        if (p.act > 0.02) {
          ctx.beginPath();
          roundRect(p.x - half, p.y - half, SIZE, SIZE, RADIUS);
          ctx.fillStyle = rgba('glow', p.act * 0.42);
          ctx.fill();
        }
        if (p.query > 0.02) {
          ctx.beginPath();
          roundRect(p.x - half - 2.5, p.y - half - 2.5, SIZE + 5, SIZE + 5, RADIUS + 1.5);
          ctx.strokeStyle = rgba('pos', p.query * 0.85);
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }
    }

    // attention arcs
    ctx.lineCap = 'round';
    for (i = 0; i < arcs.length; i++) {
      var a = arcs[i];
      if (a.age <= 0 || a.dead) continue;
      var g = Math.min(1, a.age / a.grow);
      var e = 1 - Math.pow(1 - g, 3); // ease-out
      var env = a.age < a.end ? 1 : Math.max(0, 1 - (a.age - a.end) / a.fade);
      if (a.pinned) env *= 0.85 + 0.15 * Math.sin(time * 2.2 + a.phase); // gentle breathing
      var alpha = (a.kind === 'pos' ? 0.7 : 0.5) * (0.45 + 0.55 * a.w) * env;

      // de Casteljau split of the quadratic at e -> partial curve [0, e]
      var c1x = a.ax + (a.cx - a.ax) * e, c1y = a.ay + (a.cy - a.ay) * e;
      var mx = a.cx + (a.bx - a.cx) * e, my = a.cy + (a.by - a.cy) * e;
      var px = c1x + (mx - c1x) * e, py = c1y + (my - c1y) * e;

      ctx.beginPath();
      ctx.moveTo(a.ax, a.ay);
      ctx.quadraticCurveTo(c1x, c1y, px, py);
      ctx.strokeStyle = rgba(a.kind, alpha);
      ctx.lineWidth = a.kind === 'pos' ? 0.6 + 0.7 * a.w : 0.8 + 0.8 * a.w;
      ctx.stroke();

      if (g < 1) {
        ctx.beginPath();
        ctx.arc(px, py, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = rgba(a.kind, Math.min(1, alpha * 1.6));
        ctx.fill();
      }
    }
  }

  /* ---------------- render loop ---------------- */
  /* Fade mask: full strength at the outer edge, easing smoothly (cosine curve)
     to nothing where the content begins, so there is no visible edge. */
  var FADE_STEPS = 12;
  function addFade(g, from, to, fadingOut) {
    for (var i = 0; i <= FADE_STEPS; i++) {
      var t = i / FADE_STEPS;
      var a = 0.5 * (1 + Math.cos(Math.PI * t));       // 1 -> 0, eased at both ends
      g.addColorStop(from + (to - from) * t, 'rgba(0,0,0,' + (fadingOut ? a : 1 - a).toFixed(3) + ')');
    }
  }

  var mask = null;
  function buildMask() {
    var g;
    if (mode === 'margins') {
      var f = M / W;          // margin width as a fraction of the window
      var start = f * 0.12;   // fade begins near the outer edge
      g = ctx.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      addFade(g, start, f, true);            // left margin: fade toward the content
      addFade(g, 1 - f, 1 - start, false);   // right margin: mirror image
      g.addColorStop(1, 'rgba(0,0,0,1)');
    } else {
      g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      addFade(g, 0.08, 1, true);             // phone band: fade downward
    }
    mask = g;
  }

  /* Keep a soft clear area around the light/dark button so it stays easy to
     spot: fully clear just around it, easing out to normal strength. */
  var HOLE_PAD = 10, HOLE_FADE = 96;
  var hole = null;   // { x, y, r } in viewport coordinates
  function measureHole() {
    if (!toggle) return;
    var b = toggle.getBoundingClientRect();
    hole = { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 };
  }
  function holeY() {
    // the band canvas scrolls with the page; the button stays fixed
    return hole.y + (mode === 'band' ? window.scrollY : 0);
  }
  function nearHole(x, y) {
    if (!hole) return false;
    var dx = x - hole.x, dy = y - hole.y, reach = hole.r + HOLE_PAD + HOLE_FADE * 0.6;
    return dx * dx + dy * dy < reach * reach;
  }
  function clearAroundToggle() {
    if (!hole) return;
    var y = holeY(), r0 = hole.r + HOLE_PAD, r1 = r0 + HOLE_FADE;
    if (y + r1 < 0 || y - r1 > H) return;
    var g = ctx.createRadialGradient(hole.x, y, r0, hole.x, y, r1);
    for (var i = 0; i <= FADE_STEPS; i++) {
      var t = i / FADE_STEPS;
      g.addColorStop(t, 'rgba(0,0,0,' + (0.5 * (1 + Math.cos(Math.PI * t))).toFixed(3) + ')');
    }
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = g;
    ctx.fillRect(hole.x - r1, y - r1, 2 * r1, 2 * r1);
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    drawScene();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, W, H);
    clearAroundToggle();
    ctx.globalCompositeOperation = 'source-over';
  }

  // Simulate a few seconds so the page never starts empty.
  function warm() {
    for (var i = 0; i < 90; i++) { time += 1 / 30; step(1 / 30); }
    warmed = true;
  }

  var raf = 0, last = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (last && now - last < 1000 / FPS - 4) return;
    var dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / FPS;
    last = now;
    time += dt;
    step(dt);
    render();
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  }

  function restart() {
    stop();
    readColors();
    if (!warmed) warm();
    if (reducedMQ.matches || document.hidden || offscreen) { render(); return; }
    raf = requestAnimationFrame(frame);
  }

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    mode = W >= MARGIN_LAYOUT_MIN ? 'margins' : 'band';
    interactive = mode === 'margins' && mouseMQ.matches;
    if (!interactive) pointer.active = false;

    if (mode === 'margins') {
      H = window.innerHeight;
      M = Math.max(0, (W - CONTENT_WIDTH) / 2 - GAP);
      layoutAlpha = 1;
      regions = [
        { x: 0, y: 0, w: M, h: H, align: 'left' },
        { x: W - M, y: 0, w: M, h: H, align: 'right' }
      ];
      canvas.style.position = '';
      canvas.style.height = '';
    } else {
      H = Math.min(BAND_MAX, Math.round(window.innerHeight * 0.45));
      M = 0;
      layoutAlpha = BAND_ALPHA;
      regions = [{ x: 0, y: 0, w: W, h: H, align: 'center' }];
      canvas.style.position = 'absolute';   // scrolls away with the page
      canvas.style.height = H + 'px';
    }

    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildMask();
    measureHole();
    layoutScene();
    warmed = false;
    restart();
  }

  /* ---------------- events ---------------- */
  var resizeTimer = 0, lastW = window.innerWidth;
  window.addEventListener('resize', function () {
    // phones fire resize when the URL bar shows/hides: ignore height-only changes there
    if (mode === 'band' && window.innerWidth === lastW) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { lastW = window.innerWidth; resize(); }, 150);
  });
  function onMediaChange(mq, fn) {
    if (mq.addEventListener) mq.addEventListener('change', fn);
    else if (mq.addListener) mq.addListener(fn);   // Safari < 14
  }
  document.addEventListener('visibilitychange', restart);
  onMediaChange(reducedMQ, restart);
  onMediaChange(mouseMQ, resize);
  window.addEventListener('themechange', function () { readColors(); if (!raf) render(); });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      var off = !entries[0].isIntersecting;
      if (off !== offscreen) { offscreen = off; restart(); }
    }).observe(canvas);
  }

  window.addEventListener('pointermove', function (e) {
    if (!interactive || e.pointerType !== 'mouse') return;  // ignore touch and pen
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
  }, { passive: true });
  // a still frame (reduced motion) must keep the clear spot under the fixed button
  window.addEventListener('scroll', function () {
    if (!raf && mode === 'band' && !offscreen) render();
  }, { passive: true });
  root.addEventListener('pointerleave', function () { pointer.active = false; });
  window.addEventListener('blur', function () { pointer.active = false; });

  resize();
})();
