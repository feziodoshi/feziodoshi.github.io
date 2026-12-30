/* ==========================================================================
   www.fenildoshi.com — animated publication thumbnails.

   Each animation is a short muted MP4 loop. Until it is needed, the page shows
   its first frame (the poster) at its final size, so nothing jumps. This
   script loads a video once it comes within a few hundred pixels of the
   screen, plays it while it is in view, and pauses it once it scrolls away.

   - With reduced motion turned on, the still first frame stays.
   - Without this script, the still first frame stays too.
   ========================================================================== */
(function () {
  'use strict';

  var videos = document.querySelectorAll('.paper-thumb video[data-src]');
  if (!videos.length) return;

  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function show(v) {
    if (!v.src) v.src = v.dataset.src;
    if (!reduceMotion.matches) {
      var playing = v.play();
      if (playing && playing.catch) playing.catch(function () {});   // e.g. Low Power Mode: the poster stays
    }
  }

  if (!('IntersectionObserver' in window)) {
    videos.forEach(show);
    return;
  }

  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) show(e.target);
      else if (e.target.src) e.target.pause();
    });
  }, { rootMargin: '300px 0px' });

  videos.forEach(function (v) { observer.observe(v); });
})();
