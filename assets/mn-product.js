/* Dazzluxe ring product page: options, prices, gallery, wishlist, sticky Add to Cart */
(function () {
  var WISH_KEY = 'mn-wishlist';
  function getWish() { try { return JSON.parse(localStorage.getItem(WISH_KEY)) || []; } catch (e) { return []; } }
  function setWish(list) { try { localStorage.setItem(WISH_KEY, JSON.stringify(list)); } catch (e) {} }

  function init(root) {
    if (!root || root.dataset.mnpdReady) return;
    root.dataset.mnpdReady = '1';
    var dataEl = root.querySelector('[data-mnpd-json]');
    if (!dataEl) return;
    var data;
    try { data = JSON.parse(dataEl.textContent); } catch (e) { return; }
    var form = root.querySelector('[data-mnpd-form]');
    var idInput = root.querySelector('[data-mnpd-id]');
    var addBtn = root.querySelector('[data-mnpd-add]');
    var addLabel = root.querySelector('[data-mnpd-add-label]');
    var sizeOpt = root.querySelector('[data-mnpd-size-option]');
    var sizeProp = root.querySelector('[data-mnpd-size-prop]');
    var sizeErr = root.querySelector('[data-mnpd-size-error]');
    var sticky = root.querySelector('[data-mnpd-sticky]');
    var stickyAdd = root.querySelector('[data-mnpd-sticky-add]');

    var current = data.variants.find(function (v) { return String(v.id) === String(idInput.value); }) || data.variants[0];
    var selected = current ? current.options.slice() : [];

    function findVariant(opts) {
      return data.variants.find(function (v) {
        return v.options.every(function (o, i) { return o === opts[i]; });
      });
    }
    function bestVariant(opts, changed) {
      var exact = findVariant(opts);
      if (exact) return exact;
      return data.variants.find(function (v) { return v.options[changed] === opts[changed] && v.available; }) ||
        data.variants.find(function (v) { return v.options[changed] === opts[changed]; });
    }

    function summary(v) {
      var parts = v.options.slice();
      if (sizeProp && sizeProp.value) parts.push('Size ' + sizeProp.value.split(' ·')[0]);
      return parts.join(' · ');
    }

    function render(v, pushUrl) {
      if (!v) return;
      current = v;
      selected = v.options.slice();
      idInput.value = v.id;
      root.querySelectorAll('[data-mnpd-option]').forEach(function (fs) {
        var i = Number(fs.dataset.mnpdOption);
        fs.querySelectorAll('[data-mnpd-value]').forEach(function (b) {
          var val = b.dataset.mnpdValue;
          b.setAttribute('aria-pressed', val === v.options[i] ? 'true' : 'false');
          var test = v.options.slice(); test[i] = val;
          var match = findVariant(test);
          b.classList.toggle('is-unavailable', !match || !match.available);
        });
      });
      root.querySelectorAll('[data-mnpd-legend]').forEach(function (el) {
        el.textContent = v.options[Number(el.dataset.mnpdLegend)] || '';
      });
      root.querySelectorAll('[data-mnpd-metal-name]').forEach(function (el) {
        if (data.metalIndex > -1) el.textContent = v.options[data.metalIndex];
      });
      if (data.caratIndex > -1) {
        root.querySelectorAll('[data-mnpd-carat-price]').forEach(function (el) {
          var test = v.options.slice(); test[data.caratIndex] = el.dataset.mnpdCaratPrice;
          var match = findVariant(test);
          el.textContent = match ? match.price : '';
        });
      }
      root.querySelectorAll('[data-mnpd-price]').forEach(function (el) { el.textContent = v.price; });
      var cmp = root.querySelector('[data-mnpd-compare]');
      if (cmp) { cmp.textContent = v.compare || ''; cmp.hidden = !v.compare; }
      if (addBtn) {
        addBtn.disabled = !v.available;
        addLabel.textContent = v.available ? 'Add to Cart · ' + v.price : 'Sold out';
      }
      if (stickyAdd) { stickyAdd.disabled = !v.available; stickyAdd.textContent = v.available ? 'Add to Cart' : 'Sold out'; }
      var sum = root.querySelector('[data-mnpd-summary]');
      if (sum) sum.textContent = summary(v);
      if (sizeOpt && data.sizeIndex > -1) sizeOpt.value = v.options[data.sizeIndex];
      if (v.media) showMedia(String(v.media));
      if (pushUrl && window.history && history.replaceState) {
        var url = new URL(window.location.href);
        url.searchParams.set('variant', v.id);
        history.replaceState({}, '', url.toString());
      }
    }

    root.querySelectorAll('[data-mnpd-option]').forEach(function (fs) {
      var i = Number(fs.dataset.mnpdOption);
      fs.addEventListener('click', function (e) {
        var b = e.target.closest('[data-mnpd-value]');
        if (!b) return;
        var opts = selected.slice();
        opts[i] = b.dataset.mnpdValue;
        render(bestVariant(opts, i), true);
      });
    });
    if (sizeOpt) sizeOpt.addEventListener('change', function () {
      var opts = selected.slice();
      opts[data.sizeIndex] = sizeOpt.value;
      render(bestVariant(opts, data.sizeIndex), true);
    });
    if (sizeProp) sizeProp.addEventListener('change', function () {
      sizeProp.classList.remove('is-error');
      if (sizeProp.nextElementSibling) sizeProp.nextElementSibling.classList.remove('is-flash');
      if (sizeErr) sizeErr.hidden = true;
      var sum = root.querySelector('[data-mnpd-summary]');
      if (sum) sum.textContent = summary(current);
    });

    function checkSize() {
      if (sizeProp && !sizeProp.value) {
        sizeProp.classList.add('is-error');
        if (sizeErr) sizeErr.hidden = false;
        /* The custom dropdown hides the native select, so scroll to and focus what shoppers see */
        var shown = sizeProp.nextElementSibling && sizeProp.nextElementSibling.classList.contains('mn-select__trigger') ? sizeProp.nextElementSibling : sizeProp;
        var box = root.querySelector('.mnpd-size') || shown;
        box.scrollIntoView({ behavior: 'smooth', block: 'center' });
        shown.focus({ preventScroll: true });
        if (shown !== sizeProp) {
          shown.classList.remove('is-flash');
          void shown.offsetWidth;
          shown.classList.add('is-flash');
        }
        return false;
      }
      return true;
    }
    if (form) form.addEventListener('submit', function (e) {
      if (!checkSize()) e.preventDefault();
    });
    if (stickyAdd) stickyAdd.addEventListener('click', function () {
      if (!checkSize()) return;
      if (form.requestSubmit) form.requestSubmit(addBtn); else addBtn.click();
    });

    /* Gallery */
    var hero = root.querySelector('[data-mnpd-hero]');
    var slides = Array.prototype.slice.call(root.querySelectorAll('[data-mnpd-slide]'));
    var dots = Array.prototype.slice.call(root.querySelectorAll('.mnpd-dots span'));
    var phThumbs = Array.prototype.slice.call(root.querySelectorAll('.mnpd-rail [data-mnpd-ph]'));
    var index = Math.max(0, slides.findIndex(function (s) { return s.classList.contains('is-on'); }));

    function markThumbs(key, attr) {
      root.querySelectorAll('[' + attr + ']').forEach(function (t) {
        t.setAttribute('aria-pressed', t.getAttribute(attr) === key ? 'true' : 'false');
      });
    }
    function showIndex(i) {
      var count = slides.length || phThumbs.length;
      if (!count) return;
      index = (i + count) % count;
      if (slides.length) {
        slides.forEach(function (s, n) { s.classList.toggle('is-on', n === index); });
        markThumbs(slides[index].dataset.mnpdSlide, 'data-mnpd-thumb');
      } else {
        var name = phThumbs[index].dataset.mnpdPh;
        markThumbs(name, 'data-mnpd-ph');
        var view = root.querySelector('[data-mnpd-view]');
        if (view) view.textContent = name;
      }
      dots.forEach(function (d, n) { d.classList.toggle('is-on', n === index); });
    }
    function showMedia(id) {
      var n = slides.findIndex(function (s) { return s.dataset.mnpdSlide === id; });
      if (n > -1) showIndex(n);
    }
    root.addEventListener('click', function (e) {
      var t = e.target.closest('[data-mnpd-thumb]');
      if (t) { showMedia(t.dataset.mnpdThumb); return; }
      var p = e.target.closest('[data-mnpd-ph]');
      if (p) {
        var n = phThumbs.findIndex(function (x) { return x.dataset.mnpdPh === p.dataset.mnpdPh; });
        if (n > -1) showIndex(n);
      }
    });
    if (hero) {
      var x0 = null;
      hero.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
      hero.addEventListener('touchend', function (e) {
        if (x0 === null) return;
        var dx = e.changedTouches[0].clientX - x0;
        if (Math.abs(dx) > 40) showIndex(index + (dx < 0 ? 1 : -1));
        x0 = null;
      });
    }

    /* Wishlist hearts */
    function paintWish() {
      var list = getWish();
      root.querySelectorAll('[data-mn-wish]').forEach(function (b) {
        b.setAttribute('aria-pressed', list.indexOf(b.dataset.mnWish) > -1 ? 'true' : 'false');
      });
    }
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-mn-wish]');
      if (!b) return;
      var list = getWish();
      var h = b.dataset.mnWish;
      var at = list.indexOf(h);
      if (at > -1) list.splice(at, 1); else list.push(h);
      setWish(list);
      paintWish();
    });
    paintWish();

    /* Sticky bar once the main button scrolls away (above the fold it stays hidden) */
    if (sticky && addBtn && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        var e = entries[0];
        var show = !e.isIntersecting && e.boundingClientRect.top < 0;
        sticky.classList.toggle('is-on', show);
        document.body.classList.toggle('mnpd-sticky-on', show);
        sticky.setAttribute('aria-hidden', show ? 'false' : 'true');
        if (stickyAdd) stickyAdd.tabIndex = show ? 0 : -1;
      });
      io.observe(addBtn);
    }

    render(current, false);
  }

  /* Other rings you might like: move below the reviews, swap in Shopify recommendations */
  function initRelated(el) {
    if (!el || el.dataset.mnpdReady) return;
    el.dataset.mnpdReady = '1';
    var grid = el.querySelector('[data-mnpd-related-grid]');
    var limit = Number(el.dataset.limit) || 4;
    var main = document.getElementById('MainContent');
    if (main && !(window.Shopify && Shopify.designMode)) main.appendChild(el);
    function toggleEmpty() { el.hidden = !grid.children.length; }
    toggleEmpty();

    if (el.dataset.url && window.fetch) {
      fetch(el.dataset.url).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
        if (!html) return;
        var tmp = document.createElement('div');
        tmp.innerHTML = html;
        var recs = Array.prototype.slice.call(tmp.querySelectorAll('[data-mnpd-recs] > [data-handle]'));
        if (!recs.length) return;
        var have = {};
        var items = [];
        recs.concat(Array.prototype.slice.call(grid.children)).forEach(function (item) {
          var h = item.getAttribute('data-handle');
          if (have[h] || items.length >= limit) return;
          have[h] = 1;
          items.push(item);
        });
        grid.innerHTML = '';
        items.forEach(function (item) { grid.appendChild(item); });
        paint();
        toggleEmpty();
      }).catch(function () {});
    }

    function paint() {
      var list = getWish();
      el.querySelectorAll('[data-mn-wish]').forEach(function (b) {
        b.setAttribute('aria-pressed', list.indexOf(b.getAttribute('data-mn-wish')) > -1 ? 'true' : 'false');
      });
    }
    paint();
    el.addEventListener('click', function (e) {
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
        var h = wish.getAttribute('data-mn-wish');
        var list = getWish();
        var at = list.indexOf(h);
        if (at > -1) list.splice(at, 1); else list.push(h);
        setWish(list);
        paint();
      }
    });
  }

  function run(scope) { (scope || document).querySelectorAll('[data-mnpd]').forEach(init);
    (scope || document).querySelectorAll('[data-mnpd-related]').forEach(initRelated);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { run(); });
  else run();
  document.addEventListener('shopify:section:load', function (e) { run(e.target); });
})();
