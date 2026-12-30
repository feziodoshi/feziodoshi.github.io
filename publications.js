/* Publications: the "All · Selected" switch under the heading.

   The page opens on "All" (data-show="all" on the papers list in
   index.html). "Selected" shows only the papers marked
   <article class="paper" data-selected>; the CSS hides the rest, so a
   page set to open on "Selected" shows no flash of the others.

   To "Selected": the other papers fade out, then their rows fold closed,
   so the selected papers glide together. To "All": the rows open again
   while the papers fade in, in date order. Clicking again mid-way turns
   the motion around from wherever it has got to. Only rows on screen
   animate; the ones below the window just switch. With reduced motion (or
   no Web Animations support) the switch is instant. Without JavaScript
   there is no switch and every paper shows. */
(function () {
  'use strict';

  var list = document.querySelector('.papers');
  var filter = document.querySelector('.pub-filter');
  if (!list || !filter) return;

  var buttons = Array.prototype.slice.call(filter.querySelectorAll('button[data-show]'));
  var others = Array.prototype.slice.call(list.querySelectorAll('.paper:not([data-selected])'));
  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  var canAnimate = typeof Element.prototype.animate === 'function';

  // timings in ms
  var FADE_OUT = 220;       // papers fade out...
  var FOLD_DELAY = 120;     // ...and their rows start closing a moment later
  var FOLD = 440;
  var UNFOLD = 540;         // rows open...
  var FADE_IN_DELAY = 90;   // ...and the papers fade in while they do,
  var FADE_IN = 560;        //    finishing just after the row is open
  var EASE_FOLD = 'cubic-bezier(0.45, 0, 0.2, 1)';   // the closing glide (as in research.js)
  var EASE_UNFOLD = 'cubic-bezier(0.4, 0, 0.2, 1)';  // a matching smooth glide for opening
  var EASE_FADE_IN = 'cubic-bezier(0.4, 0, 0.6, 1)'; // gentle, no sudden jump in the middle

  var SIZE = ['height', 'paddingTop', 'paddingBottom', 'marginTop'];
  var CLOSED = { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: '0px' };

  function sizeOf(cs) {
    var s = {};
    SIZE.forEach(function (p) { s[p] = cs[p]; });
    return s;
  }

  // where a row is right now (mid-animation included); null if it's hidden
  function snapshot(row) {
    var cs = getComputedStyle(row);
    if (cs.display === 'none') return null;
    return { size: sizeOf(cs), opacity: +cs.opacity, transform: cs.transform,
             top: row.getBoundingClientRect().top };
  }

  function stop(row) {
    (row._anims || []).forEach(function (a) { a.cancel(); });
    row._anims = null;
    row.style.display = '';
    row.style.overflow = '';
  }

  function settle(row, anims) {
    row._anims = anims;
    Promise.all(anims.map(function (a) { return a.finished; })).then(function () {
      if (row._anims === anims) stop(row);
    }, function () { /* cancelled by a newer click */ });
  }

  function fold(row, from) {
    row.style.display = 'grid';       // keep it on screen while it folds
    row.style.overflow = 'hidden';
    settle(row, [
      row.animate(
        [{ opacity: from.opacity, transform: from.transform }, { opacity: 0, transform: from.transform }],
        { duration: FADE_OUT * from.opacity, easing: 'ease', fill: 'forwards' }),
      row.animate(
        [from.size, CLOSED],
        { duration: FOLD, delay: FOLD_DELAY * from.opacity, easing: EASE_FOLD, fill: 'both' })
    ]);
  }

  // grow: false for a row that ends up below the window, which only fades
  // in, already at full size (no one sees it open, and a row that opened
  // from nothing would briefly sit on screen and start its thumbnail loading)
  function unfold(row, from, to, grow) {
    var anims = [];
    if (grow) {
      row.style.overflow = 'hidden';
      anims.push(row.animate(
        [from ? from.size : CLOSED, to],
        { duration: UNFOLD, easing: EASE_UNFOLD }));
    }
    anims.push(row.animate(
      [{ opacity: from ? from.opacity : 0, transform: from ? from.transform : 'translateY(8px)' },
       { opacity: 1, transform: 'none' }],
      { duration: FADE_IN, delay: from ? 0 : FADE_IN_DELAY, easing: EASE_FADE_IN, fill: 'backwards' }));
    settle(row, anims);
  }

  function show(mode) {
    if (mode === list.dataset.show) return;
    var from = others.map(snapshot);            // before anything moves
    list.dataset.show = mode;
    buttons.forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.show === mode ? 'true' : 'false');
    });
    others.forEach(stop);
    if (!canAnimate || reduceMotion.matches) return;
    var bottom = window.innerHeight;
    if (mode === 'selected') {
      // only the rows on screen fold; the ones below the window just go
      others.forEach(function (row, i) {
        if (from[i] && from[i].top < bottom) fold(row, from[i]);
      });
    } else {
      var to = others.map(function (row) {      // full size and final place
        return { size: sizeOf(getComputedStyle(row)), top: row.getBoundingClientRect().top };
      });
      others.forEach(function (row, i) {
        var onScreen = to[i].top < bottom || (from[i] && from[i].top < bottom);
        unfold(row, from[i], to[i].size, onScreen);
      });
    }
  }

  // The hidden papers' thumbnails only start downloading once they're
  // shown, so they could pop in after the fade. Start them as soon as the
  // visitor heads for "All": pointer on it, finger down, or keyboard focus.
  // (Still images and video posters only; the videos themselves still wait
  // until they're on screen, see thumbnails.js.)
  var warmed = false;
  function warm() {
    if (warmed || list.dataset.show === 'all') return;
    warmed = true;
    others.forEach(function (row) {
      row.querySelectorAll('img[loading="lazy"]').forEach(function (img) { img.loading = 'eager'; });
      row.querySelectorAll('video[poster]').forEach(function (v) { new Image().src = v.poster; });
    });
  }

  buttons.forEach(function (b) {
    b.addEventListener('click', function () { show(b.dataset.show); });
    if (b.dataset.show === 'all') {
      ['pointerenter', 'touchstart', 'focus'].forEach(function (type) {
        b.addEventListener(type, warm, { passive: true });
      });
    }
  });
})();
