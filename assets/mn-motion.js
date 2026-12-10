/* Announcement bar: on phones show only the first part ("Free worldwide shipping"), like the design. */
(function () {
  document.querySelectorAll('.announcement-bar__message > span').forEach(function (el) {
    var t = el.textContent, i = t.indexOf(' \u00b7 ');
    if (i < 0 || el.dataset.mnSplit) return;
    el.dataset.mnSplit = '1';
    var first = t.slice(0, i), rest = t.slice(i);
    var lower = first.toLowerCase().replace(/\s+on all orders$/, '');
    el.textContent = '';
    var a = document.createElement('span'); a.className = 'mn-ann-m'; a.textContent = first.slice(0, lower.length);
    var b = document.createElement('span'); b.className = 'mn-ann-d'; b.textContent = first.slice(lower.length) + rest;
    el.appendChild(a); el.appendChild(b);
  });
})();
/* Dazzluxe motion: scroll reveals with a short stagger. Runs only when motion is allowed. */
(function () {
  if (!('IntersectionObserver' in window)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var main = document.getElementById('MainContent');
  if (!main) return;

  var TEXT = 'h1, h2, .mn-eyebrow, .mnp-eyebrow, .mn-lead, .mnp-lead, .mn-btn';
  var ITEMS = [
    '.mn-ring', '.mn-tile', '.mn-guide', '.mn-card', '.mn-pcard', '.mn-product', '.mn-shape',
    '.mn-trust__item', '.mn-faq__item', '.mn-cat', '.mn-category',
    '.mnp-card', '.mnp-icard', '.mnp-ccard', '.mnp-step', '.mnp-stat', '.mnp-stone__card',
    '.mnp-sizer__card', '.mnp-process__item', '.mnp-tl__step', '.mnp-srow', '.mnp-fq__item',
    '[class*="__item"]', '[class*="-card "]', '[class$="-card"]', '.mn-media', '.mnp-media'
  ].join(',');
  var SKIP = '.mn-filters, .mn-filterbar, [role="dialog"], .mn-header, .mn-footer, .shopify-section-group-header-group, .shopify-section-group-footer-group';

  var vh = window.innerHeight;
  var targets = [];
  main.querySelectorAll(TEXT + ',' + ITEMS).forEach(function (el) {
    if (el.closest(SKIP)) return;
    if (el.querySelector('.mn-filters, [style*="position: fixed"], [style*="position:fixed"]')) return;
    var r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    if (r.top < vh * 0.92) return;              /* above the fold: CSS entrance handles it, never hide it */
    targets.push(el);
  });
  /* keep only the outermost target so nested pieces do not animate twice */
  var set = new Set(targets);
  targets = targets.filter(function (el) {
    for (var p = el.parentElement; p && p !== main; p = p.parentElement) { if (set.has(p)) return false; }
    return true;
  });
  if (!targets.length) return;

  targets.forEach(function (el) {
    el.classList.add('mn-rv');
    if (el.matches('.mn-media, .mnp-media') || el.querySelector(':scope > img, :scope > .mn-media')) el.classList.add('mn-rv--media');
  });

  var io = new IntersectionObserver(function (entries) {
    var batch = entries.filter(function (e) { return e.isIntersecting; })
      .sort(function (a, b) { return (a.boundingClientRect.top - b.boundingClientRect.top) || (a.boundingClientRect.left - b.boundingClientRect.left); });
    batch.forEach(function (e, i) {
      var el = e.target;
      io.unobserve(el);
      el.style.setProperty('--rv-d', Math.min(i, 5) * 70 + 'ms');
      el.classList.add('is-in');
      var done = function () {
        el.classList.remove('mn-rv', 'mn-rv--media', 'is-in');
        el.style.removeProperty('--rv-d');
      };
      el.addEventListener('transitionend', function h(ev) { if (ev.target === el && ev.propertyName === 'transform') { el.removeEventListener('transitionend', h); done(); } });
      setTimeout(done, 1600);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  targets.forEach(function (el) { io.observe(el); });

  /* show everything at once if the page is printed or the tab is restored from cache */
  window.addEventListener('beforeprint', function () { targets.forEach(function (el) { el.classList.add('is-in'); }); });
})();
