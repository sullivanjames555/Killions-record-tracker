'use strict';
/* Killion's Record Shelf: shared building blocks for every screen.
   Each returns HTML text. Every clickable thing is a real <button> with words on it (never an icon alone),
   and every choice shows a tick as well as a colour. */
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const attr = esc;
  const safeUrl = u => (/^(file:|https:|data:image\/)/.test(u || '') ? u : '');

  function money(n) {
    if (n == null || !isFinite(n)) return '';
    const whole = n >= 10 || Number.isInteger(n);
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: whole ? 0 : 2, minimumFractionDigits: whole ? 0 : 2 }).format(n);
  }
  function dateText(iso) {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }
  function ago(iso) {
    const t = Date.parse(iso);
    if (!t) return '';
    const days = Math.floor((Date.now() - t) / 86400000);
    if (days < 1) return 'today';
    if (days < 2) return 'yesterday';
    if (days < 45) return days + ' days ago';
    const months = Math.round(days / 30.4);
    if (months < 18) return months + (months === 1 ? ' month ago' : ' months ago');
    const years = Math.round(days / 365);
    return years + (years === 1 ? ' year ago' : ' years ago');
  }
  const plural = (n, one, many) => Number(n).toLocaleString() + ' ' + (n === 1 ? one : (many || one + 's'));

  const p = d => '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + d + '</svg>';
  const I = {
    disc: p('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>'),
    plus: p('<path d="M12 5v14M5 12h14"/>'),
    heart: p('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
    sleeve: p('<rect x="3" y="3" width="15" height="18" rx="1.5"/><path d="M18 7a5 5 0 0 1 0 10"/><path d="M7 15l2.5-3 2 2 2.5-3.5"/>'),
    value: p('<path d="M12 3v18M16.5 7.5C16 6 14.4 5 12.2 5 9.6 5 8 6.3 8 8.1c0 4.4 9 2.3 9 6.8 0 1.9-1.8 3.1-4.6 3.1-2.4 0-4.2-1.1-4.7-2.9"/>'),
    sheet: p('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 4v16"/>'),
    gear: p('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>'),
    help: p('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/>'),
    check: p('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    box: p('<rect x="4" y="4" width="16" height="16" rx="2"/>'),
    search: p('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
    folder: p('<path d="M3 7h6l2 2h10v10H3z"/>'),
    camera: p('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
    speaker: p('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
    refresh: p('<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4"/>'),
    pencil: p('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
    back: p('<path d="M15 5l-7 7 7 7"/>'),
    print: p('<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="1.5"/><path d="M7 14h10v7H7z"/>'),
    grid: p('<rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/>'),
    list: p('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'),
    barcode: p('<path d="M4 5v14M7 5v14M10 5v14M14 5v14M16 5v14M20 5v14"/>'),
    tag: p('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>'),
    trash: p('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
    undo: p('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
    shield: p('<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'),
    close: p('<path d="M6 6l12 12M18 6L6 18"/>'),
    zoom: p('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M11 8v6M8 11h6"/>')
  };

  /** A button. o: { action, cls, icon, label, data: {k: v}, type, disabled, id, view, describedby } */
  function btn(o) {
    const data = Object.entries(o.data || {}).map(([k, v]) => ' data-' + k + '="' + attr(v) + '"').join('');
    return '<button type="' + (o.type || 'button') + '" class="btn ' + (o.cls || '') + '"' +
      (o.action ? ' data-action="' + attr(o.action) + '"' : '') + (o.view ? ' data-view="' + attr(o.view) + '"' : '') + data +
      (o.id ? ' id="' + attr(o.id) + '"' : '') + (o.disabled ? ' disabled' : '') +
      (o.describedby ? ' aria-describedby="' + attr(o.describedby) + '"' : '') + '>' +
      (o.icon ? I[o.icon] || '' : '') + '<span>' + esc(o.label) + '</span></button>';
  }

  /** A text box with its label always shown above it. */
  function field(o) {
    const id = o.id || 'f-' + o.name;
    const hint = o.hint ? '<span class="hint" id="' + id + '-hint">' + esc(o.hint) + '</span>' : '';
    const common = ' id="' + id + '" class="input" data-f="' + attr(o.name) + '"' + (o.hint ? ' aria-describedby="' + id + '-hint"' : '') +
      ' placeholder="' + attr(o.placeholder || '') + '" autocomplete="off"' + (o.inputmode ? ' inputmode="' + o.inputmode + '"' : '');
    const box = o.multiline
      ? '<textarea' + common + (o.rows ? ' style="min-height:' + o.rows + 'rem"' : '') + '>' + esc(o.value) + '</textarea>'
      : '<input' + common + ' value="' + attr(o.value) + '">';
    return '<div class="field' + (o.full ? ' full' : '') + '"><label for="' + id + '">' + esc(o.label) + '</label>' + box + hint + '</div>';
  }

  /** A group of choices that behave like radio buttons. options: [{ v, label, desc, cls }] */
  function choices(o) {
    return '<div class="choice-grid" role="group" aria-label="' + attr(o.label) + '"' + (o.cols ? ' style="grid-template-columns:repeat(' + o.cols + ',minmax(0,1fr))"' : '') + '>' +
      o.options.map(c => '<button type="button" class="choice' + (c.cls ? ' ' + c.cls : '') + '" data-action="' + attr(o.action) + '" data-k="' + attr(o.key || '') + '" data-v="' + attr(c.v) +
        '" aria-pressed="' + (String(o.value) === String(c.v)) + '">' + esc(c.label) + (c.desc ? '<small>' + esc(c.desc) + '</small>' : '') + '</button>').join('') + '</div>';
  }

  function segmented(o) {
    return '<div class="seg" role="group" aria-label="' + attr(o.label) + '">' +
      o.options.map(c => '<button type="button" data-action="' + attr(o.action) + '" data-v="' + attr(c.v) + '" aria-pressed="' + (String(o.value) === String(c.v)) + '">' +
        (c.icon ? I[c.icon] : '') + esc(c.label) + '</button>').join('') + '</div>';
  }

  function loader(text) { return '<div class="loader" role="status"><div class="disc" aria-hidden="true"></div><div>' + esc(text) + '</div></div>'; }

  function stepper(now, steps) {
    return '<ol class="stepper" aria-label="Steps">' + steps.map((s, i) => {
      const n = i + 1, st = n < now ? 'done' : n === now ? 'now' : '';
      return '<li class="' + st + '"' + (n === now ? ' aria-current="step"' : '') + '><span class="n" aria-hidden="true">' + (n < now ? '✓' : n) + '</span><span>' + esc(s[0]) +
        '<span class="s">' + esc(n < now ? 'Done' : n === now ? s[1] : 'Next') + '</span></span></li>';
    }).join('') + '</ol>';
  }

  function badge(kind, text) {
    const ic = kind === 'have' ? I.check : kind === 'need' ? I.box : kind === 'check' ? I.search : '';
    return '<span class="badge ' + kind + '">' + ic + esc(text) + '</span>';
  }

  function card(title, body, o = {}) {
    return '<section class="card' + (o.cls ? ' ' + o.cls : '') + '"' + (o.id ? ' id="' + o.id + '"' : '') + ' aria-labelledby="' + (o.id || 'c') + '-h">' +
      '<div class="card-head"><h2 id="' + (o.id || 'c') + '-h">' + esc(title) + '</h2>' + (o.side || '') + '</div>' + body + '</section>';
  }
  function more(title, body, o = {}) {
    return '<details class="more"' + (o.open ? ' open' : '') + (o.id ? ' id="' + o.id + '"' : '') + '><summary>' + esc(title) +
      (o.hint ? '<span class="hint">' + esc(o.hint) + '</span>' : '') + '</summary><div class="inner">' + body + '</div></details>';
  }

  window.UI = { esc, attr, safeUrl, money, dateText, ago, plural, I, btn, field, choices, segmented, loader, stepper, badge, card, more };
})();
