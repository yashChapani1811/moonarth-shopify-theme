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
