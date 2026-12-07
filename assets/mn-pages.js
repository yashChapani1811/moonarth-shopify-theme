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
