/* Moonarth content pages: tabbed explainers */
(function () {
  function initTabs(root) {
    if (!root || root.dataset.mnpReady) return;
    root.dataset.mnpReady = '1';
    var tabs = Array.prototype.slice.call(root.querySelectorAll('[role="tab"]'));
    function pick(tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        var p = document.getElementById(t.getAttribute('aria-controls'));
        if (p) p.hidden = !on;
      });
      if (focus) tab.focus();
    }
    root._mnpPick = pick;
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { pick(t); });
      t.addEventListener('keydown', function (e) {
        var n = null;
        if (e.key === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
        if (e.key === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
        if (e.key === 'Home') n = tabs[0];
        if (e.key === 'End') n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); pick(n, true); }
      });
    });
  }
  function initAll(scope) {
    (scope || document).querySelectorAll('[data-mnp-tabs]').forEach(initTabs);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { initAll(); });
  else initAll();
  document.addEventListener('shopify:section:load', function (e) { initAll(e.target); });
  document.addEventListener('shopify:block:select', function (e) {
    var tab = document.getElementById('mnp-tab-' + e.detail.blockId);
    var root = tab && tab.closest('[data-mnp-tabs]');
    if (root && root._mnpPick) root._mnpPick(tab);
  });
})();

/* Related products: load Shopify recommendations */
(function () {
  function load(el) {
    if (!el || el.dataset.mnpLoaded || !el.dataset.url || el.dataset.url.indexOf('product_id=&') > -1) return;
    el.dataset.mnpLoaded = '1';
    fetch(el.dataset.url).then(function (r) { return r.text(); }).then(function (html) {
      var tmp = document.createElement('div');
      tmp.innerHTML = html;
      var fresh = tmp.querySelector('[data-mnp-related] .mnp-pgrid');
      var grid = el.querySelector('.mnp-pgrid');
      if (fresh && grid && fresh.children.length) grid.innerHTML = fresh.innerHTML;
    }).catch(function () {});
  }
  function run() { document.querySelectorAll('[data-mnp-related]').forEach(load); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();

/* FAQ by topic: live search filter, topic highlight, mobile placeholder */
(function () {
  if (window.mnpFaqReady) return;
  window.mnpFaqReady = true;
  function norm(s) { return (s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function filter(root, q, status) {
    var words = norm(q).split(' ').filter(Boolean);
    var shown = 0;
    root.querySelectorAll('[data-mnp-faq-item]').forEach(function (d) {
      var txt = norm(d.textContent);
      var hit = words.every(function (w) { return txt.indexOf(w) > -1; });
      d.hidden = !hit;
      if (hit) shown++;
      if (words.length && hit) d.open = true;
    });
    root.querySelectorAll('[data-mnp-faq-topic]').forEach(function (t) {
      t.hidden = !t.querySelector('[data-mnp-faq-item]:not([hidden])');
    });
    var empty = root.querySelector('[data-mnp-faq-empty]');
    if (empty) empty.hidden = shown > 0;
    if (status) {
      status.hidden = !words.length;
      status.textContent = words.length ? shown + (shown === 1 ? ' answer' : ' answers') + ' found' : '';
    }
  }
  function init() {
    var root = document.querySelector('[data-mnp-faq]');
    var mq = window.matchMedia('(max-width: 749px)');
    document.querySelectorAll('[data-mnp-search]').forEach(function (form) {
      if (form.dataset.mnpReady) return;
      form.dataset.mnpReady = '1';
      var input = form.querySelector('input[type="search"]');
      var status = form.querySelector('.mnp-search__status');
      var ph = input.getAttribute('placeholder');
      function setPh() { input.setAttribute('placeholder', mq.matches ? (input.dataset.phMobile || ph) : ph); }
      setPh();
      if (mq.addEventListener) mq.addEventListener('change', setPh);
      if (!root) return;
      input.addEventListener('input', function () { filter(root, input.value, status); });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        filter(root, input.value, status);
        var first = root.querySelector('[data-mnp-faq-item]:not([hidden])');
        (first || root).scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
    if (!root || !('IntersectionObserver' in window)) return;
    var links = root.querySelectorAll('[data-mnp-faq-link]');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        links.forEach(function (a) {
          if (a.getAttribute('href') === '#' + en.target.id) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        });
      });
    }, { rootMargin: '-20% 0px -70% 0px' });
    root.querySelectorAll('[data-mnp-faq-topic]').forEach(function (t) { io.observe(t); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  document.addEventListener('shopify:section:load', init);
})();
