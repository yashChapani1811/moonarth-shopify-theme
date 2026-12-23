/* Arrow buttons for horizontal card rows.
   Markup: [data-mn-rail-root] > [data-mn-rail-prev|next] + [data-mn-rail] */
(function () {
  function init(root) {
    if (root.dataset.mnRailReady) return;
    var rail = root.querySelector('[data-mn-rail]');
    var prev = root.querySelector('[data-mn-rail-prev]');
    var next = root.querySelector('[data-mn-rail-next]');
    if (!rail || !prev || !next) return;
    root.dataset.mnRailReady = 'true';
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

    function update() {
      var max = rail.scrollWidth - rail.clientWidth;
      root.classList.toggle('has-overflow', max > 4);
      prev.disabled = rail.scrollLeft <= 4;
      next.disabled = rail.scrollLeft >= max - 4;
    }
    function move(dir) {
      var card = rail.firstElementChild;
      if (!card) return;
      var gap = parseFloat(getComputedStyle(rail).columnGap) || 0;
      rail.scrollBy({ left: dir * (card.getBoundingClientRect().width + gap) * 2, behavior: reduce.matches ? 'auto' : 'smooth' });
    }
    prev.addEventListener('click', function () { move(-1); });
    next.addEventListener('click', function () { move(1); });
    rail.addEventListener('scroll', update, { passive: true });
    if ('ResizeObserver' in window) new ResizeObserver(update).observe(rail);
    update();
  }
  function initAll(scope) { scope.querySelectorAll('[data-mn-rail-root]').forEach(init); }
  document.addEventListener('DOMContentLoaded', function () { initAll(document); });
  document.addEventListener('shopify:section:load', function (event) { initAll(event.target); });
})();
