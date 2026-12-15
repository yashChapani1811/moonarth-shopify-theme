/* Moonarth collection page: filters, sort, swatches, wishlist, load more */
(function () {
  var root = document.querySelector('[data-mn-collection]');
  if (!root) return;
  var desktop = window.matchMedia('(min-width: 990px)');
  var form = root.querySelector('[data-mn-filter-form]');
  var panel = root.querySelector('[data-mn-filters]');
  var openBtn = root.querySelector('[data-mn-open-filters]');

  function cleanAndGo() {
    if (!form) return;
    var params = new URLSearchParams();
    new FormData(form).forEach(function (value, key) {
      if (String(value).trim() !== '') params.append(key, value);
    });
    window.location.href = form.action + (params.toString() ? '?' + params.toString() : '');
  }

  if (form) {
    form.addEventListener('submit', function (e) { e.preventDefault(); cleanAndGo(); });
    form.addEventListener('change', function (e) {
      // Desktop applies each filter at once; mobile waits for "Show Rings".
      if (desktop.matches && e.target.name !== 'sort_by') cleanAndGo();
    });
  }

  // Sort menus (desktop toolbar and mobile bar)
  root.querySelectorAll('[data-mn-sort]').forEach(function (select) {
    select.addEventListener('change', function () {
      var url = new URL(window.location.href);
      url.searchParams.set('sort_by', select.value);
      url.searchParams.delete('page');
      window.location.href = url.toString();
    });
  });

  // Mobile filter panel
  function setPanel(open) {
    if (!panel) return;
    panel.classList.toggle('is-open', open);
    document.body.classList.toggle('mn-filters-open', open);
    if (openBtn) openBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      var close = panel.querySelector('[data-mn-close-filters]');
      if (close) close.focus();
    } else if (openBtn) {
      openBtn.focus();
    }
  }
  if (openBtn) openBtn.addEventListener('click', function () { setPanel(true); });
  root.querySelectorAll('[data-mn-close-filters]').forEach(function (b) {
    b.addEventListener('click', function () { setPanel(false); });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && panel && panel.classList.contains('is-open')) setPanel(false);
  });
  desktop.addEventListener('change', function (e) { if (e.matches) setPanel(false); });

  // Desktop: hide or show the filter sidebar, remembered for this visit
  var toggle = root.querySelector('[data-mn-toggle-filters]');
  if (toggle) {
    var label = toggle.querySelector('[data-mn-toggle-label]');
    var setHidden = function (hidden) {
      root.classList.toggle('mn-filters-hidden', hidden);
      toggle.setAttribute('aria-expanded', hidden ? 'false' : 'true');
      if (label) label.textContent = label.getAttribute(hidden ? 'data-show' : 'data-hide');
      try { sessionStorage.setItem('mn-filters-hidden', hidden ? '1' : '0'); } catch (e) {}
    };
    var stored = null;
    try { stored = sessionStorage.getItem('mn-filters-hidden'); } catch (e) {}
    if (stored === '1') setHidden(true);
    toggle.addEventListener('click', function () { setHidden(!root.classList.contains('mn-filters-hidden')); });
  }

  // Metal swatches and wishlist on cards (works for cards added by Load More too)
  var wishKey = 'mn-wishlist';
  function getWish() { try { return JSON.parse(localStorage.getItem(wishKey)) || []; } catch (e) { return []; } }
  function paintWish(scope) {
    var list = getWish();
    (scope || root).querySelectorAll('[data-mn-wish]').forEach(function (b) {
      b.setAttribute('aria-pressed', list.indexOf(b.getAttribute('data-mn-wish')) > -1 ? 'true' : 'false');
    });
  }
  paintWish();

  root.addEventListener('click', function (e) {
    var sw = e.target.closest('[data-mn-swatch]');
    if (sw) {
      var card = sw.closest('[data-mn-card]');
      card.querySelectorAll('[data-mn-swatch]').forEach(function (b) { b.setAttribute('aria-pressed', b === sw ? 'true' : 'false'); });
      var src = sw.getAttribute('data-img');
      var img = card.querySelector('.mn-ring__img');
      if (src && img) { img.removeAttribute('srcset'); img.src = src; }
      var url = sw.getAttribute('data-url');
      if (url) card.querySelectorAll('[data-mn-link]').forEach(function (a) { a.href = url; });
      return;
    }
    var wish = e.target.closest('[data-mn-wish]');
    if (wish) {
      var handle = wish.getAttribute('data-mn-wish');
      var list = getWish();
      var i = list.indexOf(handle);
      if (i > -1) list.splice(i, 1); else list.push(handle);
      try { localStorage.setItem(wishKey, JSON.stringify(list)); } catch (err) {}
      paintWish();
      return;
    }
    var more = e.target.closest('[data-mn-more]');
    if (more) {
      e.preventDefault();
      loadMore(more);
    }
  });

  function loadMore(btn) {
    var grid = root.querySelector('[data-mn-grid]');
    if (!grid || btn.getAttribute('aria-busy') === 'true') return;
    btn.setAttribute('aria-busy', 'true');
    fetch(btn.href, { credentials: 'same-origin' })
      .then(function (r) { return r.text(); })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var cards = doc.querySelectorAll('[data-mn-grid] [data-mn-card]');
        cards.forEach(function (c) { grid.appendChild(document.importNode(c, true)); });
        paintWish(grid);
        var total = parseInt(btn.getAttribute('data-total'), 10) || 0;
        var seen = grid.querySelectorAll('[data-mn-card]').length;
        var seenEl = root.querySelector('[data-mn-seen]');
        var bar = root.querySelector('[data-mn-progress]');
        if (seenEl) seenEl.textContent = seen;
        if (bar && total) bar.style.width = Math.min(100, Math.round(seen * 100 / total)) + '%';
        var next = doc.querySelector('[data-mn-more]');
        if (next) { btn.href = next.getAttribute('href'); btn.removeAttribute('aria-busy'); }
        else { btn.remove(); }
      })
      .catch(function () { window.location.href = btn.href; });
  }
})();
