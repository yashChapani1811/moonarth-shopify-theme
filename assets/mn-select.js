/*
 * Moonarth custom select
 * Replaces the look of native <select> elements with an on-brand trigger + listbox
 * (shadcn/ui Select style) while keeping the native <select> in the DOM, so forms,
 * Shopify scripts and `change` listeners keep working unchanged.
 *
 * Opt out on any select with the `data-mn-native` attribute.
 */
(function () {
  'use strict';
  if (window.MnSelect) return;

  var SELECTOR = 'select:not([multiple]):not([data-mn-native]):not([data-mn-enhanced])';
  var CHEVRON = '<svg class="mn-select__icon" width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M1 1.5l5 5 5-5"/></svg>';
  var CHECK = '<svg class="mn-select__check" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 8.5l3.2 3.2L13 4.8"/></svg>';
  var uid = 0;
  var openInstance = null;
  var proto = HTMLSelectElement.prototype;
  var valueDesc = Object.getOwnPropertyDescriptor(proto, 'value');
  var indexDesc = Object.getOwnPropertyDescriptor(proto, 'selectedIndex');

  function isPlaceholder(select, opt, i) {
    return i === 0 && opt.value === '' && (select.required || opt.disabled || opt.hidden);
  }

  function labelFor(select) {
    if (select.getAttribute('aria-label')) return { text: select.getAttribute('aria-label') };
    var label = select.id && document.querySelector('label[for="' + CSS.escape(select.id) + '"]');
    if (!label) label = select.closest('label');
    if (!label) return null;
    if (!label.id) label.id = 'mn-select-label-' + (++uid);
    return { id: label.id };
  }

  function Instance(select) {
    this.select = select;
    this.id = 'mn-select-' + (++uid);
    this.active = -1;
    this.typed = '';
    this.typedAt = 0;
    this.build();
  }

  Instance.prototype.build = function () {
    var self = this;
    var select = this.select;
    select.setAttribute('data-mn-enhanced', '');
    select.classList.add('mn-select-native');
    select.setAttribute('tabindex', '-1');
    select.setAttribute('aria-hidden', 'true');
    if (select.parentElement) select.parentElement.classList.add('mn-select-host');

    var tone = select.closest('.mn-footer, [data-mn-select-tone="dark"]') ? 'dark' : 'light';
    this.tone = tone;

    var trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'mn-select__trigger';
    trigger.setAttribute('data-tone', tone);
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', this.id + '-list');
    var lbl = labelFor(select);
    if (lbl && lbl.id) trigger.setAttribute('aria-labelledby', lbl.id + ' ' + this.id + '-value');
    else if (lbl && lbl.text) trigger.setAttribute('aria-label', lbl.text);
    if (select.required) trigger.setAttribute('aria-required', 'true');
    trigger.innerHTML = '<span class="mn-select__value" id="' + this.id + '-value"></span>' + CHEVRON;
    select.insertAdjacentElement('afterend', trigger);
    this.trigger = trigger;
    this.valueEl = trigger.firstChild;

    var list = document.createElement('div');
    list.className = 'mn-select__content';
    list.id = this.id + '-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('tabindex', '-1');
    list.setAttribute('data-tone', tone);
    if (lbl && lbl.id) list.setAttribute('aria-labelledby', lbl.id);
    else if (lbl && lbl.text) list.setAttribute('aria-label', lbl.text);
    list.hidden = true;
    this.list = list;

    // Keep the custom UI in sync when scripts set .value / .selectedIndex directly.
    [['value', valueDesc], ['selectedIndex', indexDesc]].forEach(function (pair) {
      Object.defineProperty(select, pair[0], {
        configurable: true,
        get: function () { return pair[1].get.call(this); },
        set: function (v) { pair[1].set.call(this, v); self.sync(); }
      });
    });

    trigger.addEventListener('click', function () { self.isOpen() ? self.close(true) : self.open(); });
    trigger.addEventListener('keydown', function (e) { self.onTriggerKey(e); });
    list.addEventListener('keydown', function (e) { self.onListKey(e); });
    list.addEventListener('pointermove', function (e) {
      var item = e.target.closest('[role="option"]');
      if (item && item.getAttribute('aria-disabled') !== 'true') self.setActive(+item.dataset.index, false);
    });
    list.addEventListener('click', function (e) {
      var item = e.target.closest('[role="option"]');
      if (item && item.getAttribute('aria-disabled') !== 'true') self.choose(+item.dataset.index);
    });
    select.addEventListener('change', function () { self.sync(); });
    select.addEventListener('focus', function () { trigger.focus(); });
    if (select.form) select.form.addEventListener('reset', function () { setTimeout(function () { self.sync(); }); });

    this.observer = new MutationObserver(function () { self.sync(); });
    this.observer.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected', 'label'] });

    this.sync();
  };

  Instance.prototype.options = function () { return Array.prototype.slice.call(this.select.options); };
  Instance.prototype.isOpen = function () { return this.trigger.getAttribute('aria-expanded') === 'true'; };

  Instance.prototype.sync = function () {
    var select = this.select;
    var opt = select.options[indexDesc.get.call(select)];
    var placeholder = !opt || isPlaceholder(select, opt, opt.index);
    this.valueEl.textContent = opt ? opt.textContent.trim() : '';
    this.trigger.classList.toggle('is-placeholder', placeholder);
    this.trigger.disabled = select.disabled;
    if (this.isOpen()) this.render();
  };

  Instance.prototype.render = function () {
    var select = this.select;
    var html = '';
    var lastGroup = null;
    var current = indexDesc.get.call(select);
    this.options().forEach(function (opt, i) {
      if (opt.hidden || isPlaceholder(select, opt, i)) return;
      var group = opt.parentElement.tagName === 'OPTGROUP' ? opt.parentElement : null;
      if (group && group !== lastGroup) html += '<div class="mn-select__group" role="presentation">' + escapeHtml(group.label) + '</div>';
      lastGroup = group;
      var disabled = opt.disabled || (group && group.disabled);
      var selected = i === current;
      html += '<div class="mn-select__item" role="option" id="' + this.id + '-opt-' + i + '" data-index="' + i + '"' +
        ' aria-selected="' + selected + '"' + (disabled ? ' aria-disabled="true"' : '') + '>' +
        '<span class="mn-select__text">' + escapeHtml(opt.textContent.trim()) + '</span>' + CHECK + '</div>';
    }, this);
    this.list.innerHTML = html;
    if (this.active > -1) this.setActive(this.active, false);
  };

  Instance.prototype.items = function () {
    return Array.prototype.slice.call(this.list.querySelectorAll('[role="option"]:not([aria-disabled="true"])'));
  };

  Instance.prototype.setActive = function (index, scroll) {
    this.active = index;
    var activeEl = null;
    this.list.querySelectorAll('[role="option"]').forEach(function (el) {
      var on = +el.dataset.index === index;
      el.classList.toggle('is-active', on);
      if (on) activeEl = el;
    });
    if (activeEl) {
      this.list.setAttribute('aria-activedescendant', activeEl.id);
      if (scroll) activeEl.scrollIntoView({ block: 'nearest' });
    } else {
      this.list.removeAttribute('aria-activedescendant');
    }
  };

  Instance.prototype.move = function (dir) {
    var items = this.items();
    if (!items.length) return;
    var pos = -1;
    for (var i = 0; i < items.length; i++) if (+items[i].dataset.index === this.active) pos = i;
    var next;
    if (dir === 'first') next = 0;
    else if (dir === 'last') next = items.length - 1;
    else next = pos === -1 ? (dir > 0 ? 0 : items.length - 1) : Math.min(items.length - 1, Math.max(0, pos + dir));
    this.setActive(+items[next].dataset.index, true);
  };

  Instance.prototype.open = function (focusEdge) {
    if (this.select.disabled) return;
    if (openInstance && openInstance !== this) openInstance.close(false);
    openInstance = this;
    this.render();
    document.body.appendChild(this.list);
    this.list.hidden = false;
    this.trigger.setAttribute('aria-expanded', 'true');
    var current = indexDesc.get.call(this.select);
    var currentEl = this.list.querySelector('[data-index="' + current + '"]:not([aria-disabled="true"])');
    if (focusEdge) this.move(focusEdge);
    else if (currentEl) this.setActive(current, false);
    else this.move('first');
    this.position();
    this.list.focus({ preventScroll: true });
    var activeEl = this.list.querySelector('.is-active');
    if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
    var list = this.list;
    requestAnimationFrame(function () { list.classList.add('is-open'); });
  };

  Instance.prototype.close = function (restoreFocus) {
    if (!this.isOpen()) return;
    this.trigger.setAttribute('aria-expanded', 'false');
    this.list.classList.remove('is-open');
    this.list.hidden = true;
    if (this.list.parentNode) this.list.parentNode.removeChild(this.list);
    this.active = -1;
    if (openInstance === this) openInstance = null;
    if (restoreFocus) this.trigger.focus({ preventScroll: true });
  };

  Instance.prototype.position = function () {
    var r = this.trigger.getBoundingClientRect();
    var list = this.list;
    var vw = document.documentElement.clientWidth;
    var vh = window.innerHeight;
    var gap = 6;
    var margin = 8;
    list.style.minWidth = r.width + 'px';
    list.style.maxWidth = (vw - margin * 2) + 'px';
    list.style.maxHeight = '';
    var natural = Math.min(list.scrollHeight, 320);
    var below = vh - r.bottom - gap - margin;
    var above = r.top - gap - margin;
    var placeAbove = below < natural && above > below;
    var space = placeAbove ? above : below;
    list.style.maxHeight = Math.max(120, Math.min(320, space)) + 'px';
    var height = list.offsetHeight;
    var width = list.offsetWidth;
    var left = Math.min(Math.max(margin, r.left), vw - width - margin);
    var top = placeAbove ? r.top - gap - height : r.bottom + gap;
    list.style.left = left + 'px';
    list.style.top = Math.max(margin, top) + 'px';
    list.setAttribute('data-side', placeAbove ? 'top' : 'bottom');
  };

  Instance.prototype.choose = function (index) {
    var changed = index !== indexDesc.get.call(this.select);
    indexDesc.set.call(this.select, index);
    this.close(true);
    this.sync();
    if (changed) {
      this.select.dispatchEvent(new Event('input', { bubbles: true }));
      this.select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };

  Instance.prototype.typeahead = function (key) {
    var now = Date.now();
    this.typed = (now - this.typedAt > 600 ? '' : this.typed) + key.toLowerCase();
    this.typedAt = now;
    var items = this.items();
    var query = this.typed;
    var match = null;
    for (var i = 0; i < items.length; i++) {
      if (items[i].textContent.trim().toLowerCase().indexOf(query) === 0) { match = items[i]; break; }
    }
    return match ? +match.dataset.index : -1;
  };

  Instance.prototype.onTriggerKey = function (e) {
    switch (e.key) {
      case 'ArrowDown': case 'Enter': case ' ':
        e.preventDefault(); this.open(); break;
      case 'ArrowUp':
        e.preventDefault(); this.open(); break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          // Like a native select: typing on the closed trigger picks the matching option.
          this.render();
          var idx = this.typeahead(e.key);
          if (idx > -1 && idx !== indexDesc.get.call(this.select)) this.choose(idx);
        }
    }
  };

  Instance.prototype.onListKey = function (e) {
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); this.move(1); break;
      case 'ArrowUp': e.preventDefault(); this.move(-1); break;
      case 'Home': case 'PageUp': e.preventDefault(); this.move('first'); break;
      case 'End': case 'PageDown': e.preventDefault(); this.move('last'); break;
      case 'Enter': case ' ':
        e.preventDefault();
        if (e.key === ' ' && this.typed && Date.now() - this.typedAt < 600) { this.typeaheadMove(' '); break; }
        if (this.active > -1) this.choose(this.active);
        break;
      case 'Escape': e.preventDefault(); e.stopPropagation(); this.close(true); break;
      case 'Tab': this.close(true); break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) this.typeaheadMove(e.key);
    }
  };

  Instance.prototype.typeaheadMove = function (key) {
    var idx = this.typeahead(key);
    if (idx > -1) this.setActive(idx, true);
  };

  Instance.prototype.destroy = function () {
    this.close(false);
    this.observer.disconnect();
    if (this.trigger.parentNode) this.trigger.parentNode.removeChild(this.trigger);
  };

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var instances = [];

  function enhance(root) {
    (root || document).querySelectorAll(SELECTOR).forEach(function (select) {
      if (select.closest('[data-mn-native]')) return;
      instances.push(new Instance(select));
    });
    // Drop instances whose select left the page (e.g. section re-rendered).
    instances = instances.filter(function (inst) {
      if (inst.select.isConnected) return true;
      inst.destroy();
      return false;
    });
  }

  document.addEventListener('pointerdown', function (e) {
    if (!openInstance) return;
    if (openInstance.list.contains(e.target) || openInstance.trigger.contains(e.target)) return;
    openInstance.close(false);
  }, true);
  window.addEventListener('resize', function () { if (openInstance) openInstance.position(); });
  window.addEventListener('scroll', function (e) {
    if (openInstance && !openInstance.list.contains(e.target)) openInstance.position();
  }, true);

  var pending = false;
  var bodyObserver = new MutationObserver(function () {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; enhance(document); });
  });

  function init() {
    enhance(document);
    bodyObserver.observe(document.body, { childList: true, subtree: true });
  }

  window.MnSelect = { enhance: enhance };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
