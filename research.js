/* ==========================================================================
   www.fenildoshi.com — the Research section's three directions.

   The summary shows on its own. Hovering the section (or keyboard focus)
   opens it: three arrows grow out of a dot under the summary, each led by its
   arrowhead, and a card fades in where each one lands. The section closes
   again shortly after the mouse leaves.

   Desktop only (a mouse and room for three columns): phones and tablets
   show just the summary, and this script stays out of the way.

   - Arrows are drawn frame by frame here; their heads stop just above the
     cards and point straight down.
   - The content below slides with a transform (the "FLIP" technique): the
     page is laid out once and then only moved, which keeps it smooth.
   - With reduced motion, it opens and closes without animating.
   - Without this script, a desktop shows the three columns as they are
     (see the .js rules in stylesheet.css).
   ========================================================================== */
(function () {
  'use strict';

  var section = document.querySelector('.research');
  if (!section) return;

  var svg = section.querySelector('.research-arrows');
  var summary = section.querySelector('.research-summary');
  var expand = section.querySelector('.research-expand');
  var cardBox = section.querySelector('.research-cards');
  var cards = section.querySelectorAll('.research-card');
  var NS = 'http://www.w3.org/2000/svg';

  var OPEN_DELAY = 60;        // ms of hover before opening (ignores a cursor just passing by)
  var CLOSE_DELAY = 450;      // ms after the mouse leaves before closing
  var CLOSE_ON_LEAVE = true;  // false: stays open once opened
  var ARROW_MS = 520;         // arrows growing
  var RETRACT_MS = 400;       // arrows gliding back into the dot when closing
  var SLIDE_MS = 420;         // page below sliding down (and back up)
  var SLIDE_OPEN = 'cubic-bezier(0.2, 0.7, 0.2, 1)';   // quick start, soft landing
  var SLIDE_CLOSE = 'cubic-bezier(0.45, 0, 0.2, 1)';   // gentle start and finish
  var GAP_ABOVE_CARD = 7;     // px between an arrow's tip and its card

  // must match the animated-version media query in stylesheet.css
  var ANIMATED = matchMedia('(hover: hover) and (min-width: 641px)');
  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  var arrows = [];            // { path, head, len, delay, p }
  var state = 'closed';       // closed | opening | open | closing
  var queued = null;          // what to do once the current animation ends
  var timer = 0, raf = 0, hoverTimer = 0;

  /* ---------------- drawing the arrows ---------------- */
  function svgEl(name, cls) {
    var e = document.createElementNS(NS, name);
    e.setAttribute('class', cls);
    return e;
  }

  // Lay the arrows out from just under the summary to just above each card.
  function build() {
    if (!ANIMATED.matches) return;
    var sec = section.getBoundingClientRect();
    if (!sec.width) return;
    var sum = summary.getBoundingClientRect();
    // the cards' resting position comes from their container: the cards
    // themselves sit a few px lower until they fade in
    var cardsTop = cardBox.getBoundingClientRect().top + parseFloat(getComputedStyle(cardBox).paddingTop);
    var rects = [].map.call(cards, function (c) { return c.getBoundingClientRect(); });
    var top = sum.bottom - sec.top + 6;
    var h = cardsTop - sec.top - GAP_ABOVE_CARD - top;
    var sx = (rects[0].left + rects[rects.length - 1].right) / 2 - sec.left;

    svg.style.top = top + 'px';
    svg.style.height = h + 'px';
    svg.setAttribute('viewBox', '0 0 ' + sec.width + ' ' + h);
    svg.textContent = '';

    var progress = arrows.length ? arrows[0].p : 0;
    arrows = [];
    rects.forEach(function (r) {
      var ex = r.left + r.width / 2 - sec.left;
      var side = Math.abs(ex - sx) > 4;
      var path = svgEl('path', 'arrow-line');
      // leave straight down, bend toward the card, then a short straight
      // drop so the head lands pointing straight down
      var drop = Math.min(14, h * 0.25), hc = h - drop;
      path.setAttribute('d', side
        ? 'M' + sx + ' 0 C ' + sx + ' ' + (hc * 0.6) + ', ' + ex + ' ' + (hc * 0.1) + ', ' + ex + ' ' + hc + ' L ' + ex + ' ' + h
        : 'M' + sx + ' 0 L ' + sx + ' ' + h);
      svg.appendChild(path);
      var len = path.getTotalLength();
      path.style.strokeDasharray = len + ' ' + (len + 10);
      var head = svgEl('path', 'arrow-head');
      head.setAttribute('d', 'M0 0 L-12 -4.5 L-9 0 L-12 4.5 Z');   // sharp head, tip at 0,0, pointing right
      svg.appendChild(head);
      arrows.push({ path: path, head: head, len: len, delay: side ? 50 : 0, p: 0 });
    });
    var root = svgEl('circle', 'arrow-root');
    root.setAttribute('cx', sx);
    root.setAttribute('cy', 0);
    root.setAttribute('r', 2.6);
    svg.appendChild(root);

    arrows.forEach(function (a) { draw(a, progress); });
  }

  // Draw one arrow grown to fraction p (0..1), its head riding the tip.
  function draw(a, p) {
    a.p = p;
    var L = a.len * p;
    a.path.style.strokeDashoffset = a.len - Math.max(0, L - 8);   // line ends inside the head
    if (L < 1) { a.head.style.opacity = 0; return; }
    var tip = a.path.getPointAtLength(L);
    var back = a.path.getPointAtLength(Math.max(0, L - 3));
    var angle = Math.atan2(tip.y - back.y, tip.x - back.x) * 180 / Math.PI;
    a.head.setAttribute('transform', 'translate(' + tip.x + ' ' + tip.y + ') rotate(' + angle + ')');
    a.head.style.opacity = Math.min(1, L / 6);
  }

  function growArrows(to, ms, curve, done) {
    cancelAnimationFrame(raf);
    var from = arrows.map(function (a) { return a.p; });
    var t0 = performance.now();
    (function frame(now) {
      var finished = true;
      arrows.forEach(function (a, i) {
        var t = Math.min(1, Math.max(0, (now - t0 - (to ? a.delay : 0)) / ms));
        if (t < 1) finished = false;
        draw(a, from[i] + (to - from[i]) * curve(t));
      });
      if (!finished) raf = requestAnimationFrame(frame);
      else if (done) done();
    })(t0);
  }

  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };
  var easeInOut = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  /* ---------------- sliding the page below ---------------- */
  function below() {
    var list = [];
    for (var n = section.nextElementSibling; n; n = n.nextElementSibling) if (!n.hidden) list.push(n);
    return list;
  }

  // Start the content below `dy` px away from where it now sits, then glide it home.
  function slide(dy, ms, curve, done) {
    var els = below();
    els.forEach(function (n) {
      n.classList.add('is-sliding');
      n.style.transition = 'none';
      n.style.transform = 'translateY(' + dy + 'px)';
    });
    void document.body.offsetHeight;   // apply the start position first
    els.forEach(function (n) {
      n.style.transition = 'transform ' + ms + 'ms ' + curve;
      n.style.transform = '';
    });
    timer = setTimeout(function () {
      els.forEach(function (n) { n.classList.remove('is-sliding'); n.style.transition = ''; });
      if (done) done();
    }, ms + 20);
  }

  /* ---------------- opening and closing ---------------- */
  function open() {
    if (!ANIMATED.matches) return;
    if (state === 'open' || state === 'opening') { queued = null; return; }
    if (state === 'closing') {
      if (expand.style.height === 'auto') {
        // still pulling the arrows back: turn around from where they are
        state = 'opening';
        queued = null;
        section.classList.add('is-open');
        growArrows(1, ARROW_MS, easeOut, opened);
      } else {
        queued = 'open';                 // the page is sliding: finish first
      }
      return;
    }
    state = 'opening';
    build();
    var h = expand.scrollHeight;
    expand.style.height = h + 'px';
    section.classList.add('is-open');
    if (reduceMotion.matches) {
      arrows.forEach(function (a) { draw(a, 1); });
      return opened();
    }
    slide(-h, SLIDE_MS, SLIDE_OPEN);
    growArrows(1, ARROW_MS, easeOut, opened);
  }

  function opened() {
    expand.style.height = 'auto';      // follows the window if it's resized
    state = 'open';
    if (queued === 'close') { queued = null; close(); }
  }

  function close() {
    if (state === 'closed' || state === 'closing') { queued = null; return; }
    if (state === 'opening') { queued = 'close'; return; }
    state = 'closing';
    section.classList.remove('is-open');   // cards fade out
    var shut = function () {
      var h = expand.offsetHeight;
      expand.style.height = '0px';
      if (reduceMotion.matches) return closed();
      slide(h, SLIDE_MS, SLIDE_CLOSE, closed);
    };
    if (reduceMotion.matches) {
      arrows.forEach(function (a) { draw(a, 0); });
      return shut();
    }
    growArrows(0, RETRACT_MS, easeInOut, shut);   // arrows glide back into the dot
  }

  function closed() {
    state = 'closed';
    if (queued === 'open') { queued = null; open(); }
  }

  // Back to the folded state at once, with nothing mid-animation.
  function reset() {
    clearTimeout(timer);
    clearTimeout(hoverTimer);
    cancelAnimationFrame(raf);
    below().forEach(function (n) {
      n.classList.remove('is-sliding');
      n.style.transition = n.style.transform = '';
    });
    section.classList.remove('is-open');
    expand.style.height = '';
    arrows.forEach(function (a) { draw(a, 0); });
    state = 'closed';
    queued = null;
  }

  /* ---------------- input ---------------- */
  section.addEventListener('pointerenter', function (e) {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(open, OPEN_DELAY);
  });
  section.addEventListener('pointerleave', function (e) {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(hoverTimer);
    if (CLOSE_ON_LEAVE) hoverTimer = setTimeout(close, CLOSE_DELAY);
  });
  section.addEventListener('focusin', open);   // keyboard users

  // a window resized across the line between the two versions starts afresh
  var onSwitch = function () { reset(); build(); };
  if (ANIMATED.addEventListener) ANIMATED.addEventListener('change', onSwitch);
  else ANIMATED.addListener(onSwitch);

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(build, 100);
  });
  if (document.fonts) document.fonts.ready.then(build);   // text reflows once Lato loads
  build();
})();
