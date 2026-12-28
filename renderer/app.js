'use strict';
/* Killion's Record Shelf: the screens.
   Data and internet look-ups go through window.shelf (preload.js); building blocks come from components.js. */
{
  const api = window.shelf;
  const UI = window.UI;
  const { esc, attr, safeUrl, money, dateText, ago, plural, I: icon, btn, field, choices, segmented, loader, stepper, badge, card, more } = UI;
  const view = document.getElementById('view');
  const noticesEl = document.getElementById('notices');
  const navEl = document.getElementById('nav');
  const modalWrap = document.getElementById('modal');
  const toastEl = document.getElementById('toast');
  const CI = window.CsvImport;

  // ---------------- words used everywhere ----------------
  const COND = [
    { v: 'nm', label: 'Like new', grade: 'Near Mint (NM)', desc: 'Plays perfectly and looks almost unplayed.' },
    { v: 'vgp', label: 'Very good', grade: 'Very Good Plus (VG+)', desc: 'A few light marks. Plays with little or no noise.' },
    { v: 'vg', label: 'Good', grade: 'Very Good (VG)', desc: 'Clear wear and some surface noise, but plays all the way through.' },
    { v: 'g', label: 'Worn', grade: 'Good (G) or Fair', desc: 'Heavy wear and noise. May skip in places.' }
  ];
  const SLEEVE_COND = [
    { v: 'nm', label: 'Like new', desc: 'Crisp, clean and flat.' },
    { v: 'vgp', label: 'Very good', desc: 'Light wear on the edges or corners.' },
    { v: 'vg', label: 'Good', desc: 'Creases, small tears or writing.' },
    { v: 'g', label: 'Worn', desc: 'Large tears, stains or split seams.' }
  ];
  // His old program used Excellent / Good / Fair. How they line up with the grades used here:
  const OLD_SCALE = { excellent: '“Excellent” there is “Very good” (VG+) here.', good: '“Good” is the same here (VG).', fair: '“Fair” there is “Worn” (G) here.' };
  const condOf = id => COND.find(c => c.v === id) || COND[1];
  const condLabel = id => condOf(id).label;
  // Keep in step with TYPES in src/lookup.js
  const RECORD_TYPES = [
    ['7', '7-inch singles (45s)', '7" Vinyl'], ['12lp', '12-inch albums (LPs)', '12" Vinyl'], ['12s', '12-inch singles', '12" Vinyl'],
    ['10', '10-inch records', '10" Vinyl'], ['78', '78s (shellac)', '10" Shellac'], ['vinyl', 'Any vinyl record', 'Vinyl'], ['all', 'Anything (CDs and tapes too)', '']
  ];
  const typeInfo = id => RECORD_TYPES.find(t => t[0] === id) || RECORD_TYPES[5];
  const FILTERS = [['all', 'All records'], ['have', 'Have the picture sleeve'], ['need', 'Need a picture sleeve'], ['unmarked', 'Picture sleeve not marked yet'],
    ['novalue', 'Not yet valued'], ['sleevenoprice', 'Picture sleeve not priced online'], ['charted', 'Billboard chart hits'], ['top10', 'Billboard Top 10 hits'], ['number1', 'Billboard number one hits'], ['check', 'Need checking (from the import)']];
  const SORTS = [['artist', 'Artist, A to Z'], ['title', 'Title, A to Z'], ['year', 'Year, oldest first'], ['year-new', 'Year, newest first'],
    ['value', 'Value, highest first'], ['chart', 'Billboard peak, highest first'], ['recent', 'Recently added']];
  const PAGE = 150;
  const NAV = [
    ['add', 'Add a Record', 'plus', 'nav-add'], ['collection', 'My Collection', 'disc'], ['wish', 'Wish List', 'heart'], ['missing', 'Missing Sleeves', 'sleeve'],
    ['value', 'Collection Value', 'value'], ['import', 'Import Records', 'sheet'], ['settings', 'Settings', 'gear'], ['help', 'Help', 'help']
  ];

  const S = {
    records: [], settings: {}, version: '', view: 'collection', from: 'collection',
    br: { collection: freshBr(), wish: freshBr(), missing: freshBr() },
    edit: null, add: freshAdd(), imp: freshImp(), notices: [], valJob: null, pickTarget: null
  };
  function freshBr() { return { q: '', filter: 'all', limit: PAGE, sel: null, y: 0 }; }
  function freshAdd() { return { step: 1, method: 'name', list: 'collection', stage: 'start', q: '', matches: [], pick: null, msg: '', allKinds: false, busy: false }; }
  function freshImp() { return { stage: 'pick', fileName: '', rows: [], hasHeader: true, map: {}, list: 'collection', values: true, skipDupes: true, lookupNow: true, run: null }; }

  // ---------------- values ----------------
  function parseMoney(v) { const n = parseFloat(String(v == null ? '' : v).replace(/[$,\s]/g, '')); return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; }
  const hasPrice = p => !!p && ['nm', 'vgp', 'vg', 'g', 'lowest', 'anyLowest'].some(k => p[k] > 0);
  // The market estimate: Discogs' suggestion for this condition, else the cheapest copy of this pressing for sale,
  // else the cheapest of any pressing. Nothing is ever made up: no price means "Not yet valued".
  function market(r) {
    const p = r && r.prices;
    if (!p) return null;
    const c = r.condition || 'vgp';
    if (p[c] > 0) return { amount: p[c], kind: 'cond', basis: 'Discogs’ suggested price for a record in ' + condLabel(c).toLowerCase() + ' condition.' };
    if (p.lowest > 0) return { amount: p.lowest, kind: 'lowest', basis: 'The cheapest copy of this pressing for sale on Discogs right now (an asking price).' };
    if (p.anyLowest > 0) return { amount: p.anyLowest, kind: 'any', basis: 'The cheapest copy of any version of this record for sale on Discogs (an asking price, not your exact pressing).' };
    return null;
  }
  // His values from the old program: "record $8.00 + picture sleeve $15.00", or just "$5.00".
  function oldValues(r) {
    const t = String((r && r.oldValue) || '');
    let m = /record\s*\$\s*([\d,.]+)\s*\+\s*picture sleeve\s*\$\s*([\d,.]+)/i.exec(t);
    if (m) return { record: parseMoney(m[1]), sleeve: parseMoney(m[2]) };
    m = /\$\s*([\d,.]+)/.exec(t);
    return m ? { record: parseMoney(m[1]), sleeve: null } : { record: null, sleeve: null };
  }
  // His own picture sleeve value: what he typed, else the one from his old program.
  function sleeveValueOf(r) {
    const typed = parseMoney(r && r.sleeveValue);
    if (typed) return { amount: typed, from: 'yours' };
    const old = oldValues(r).sleeve;
    return old ? { amount: old, from: 'old' } : null;
  }
  // The online picture: the record price, and whether the picture sleeve is priced too.
  //   included: the Discogs listing is for the record with its picture sleeve
  //   notFound: he has the sleeve, but no online price covers it
  //   notHave / unmarked / unchecked
  function onlineInfo(r) {
    const m = market(r);
    if (!m) return null;
    const flag = r.prices && r.prices.sleeve;
    let sleeve;
    if (r.haveCover === false) sleeve = 'notHave';
    else if (flag === 'yes') sleeve = 'included';
    else if (r.haveCover !== true) sleeve = 'unmarked';
    else if (flag === 'no') sleeve = 'notFound';
    else sleeve = 'unchecked';
    return { record: m, sleeve };
  }
  // The amount counted in totals. His own listed value always comes first and is never changed by an update.
  // Otherwise: the online record price, plus his own picture sleeve value when no online price covers the sleeve.
  function valueInfo(r) {
    const mine = parseMoney(r && r.myValue);
    if (mine) return { amount: mine, source: 'mine', label: 'Your own value' };
    const o = onlineInfo(r);
    if (!o) return null;
    const sv = sleeveValueOf(r);
    if ((o.sleeve === 'notFound' || o.sleeve === 'unchecked') && sv) return { amount: Math.round((o.record.amount + sv.amount) * 100) / 100, source: 'market', label: 'Online record price + your picture sleeve value', withSleeve: sv };
    return { amount: o.record.amount, source: 'market', label: 'Estimated market value' };
  }
  const amountFor = r => { const v = valueInfo(r); return v ? v.amount : null; };
  // A failed or empty update never wipes a value that was found before.
  function mergePrices(r, res) {
    const neu = res && res.prices;
    if (hasPrice(neu) || !hasPrice(r.prices)) return { prices: neu || r.prices || null, discogsId: (res && res.discogsId) || r.discogsId || '', valueTriedAt: '', valueTriedNote: '' };
    return { prices: r.prices, discogsId: (res && res.discogsId) || r.discogsId || '', valueTriedAt: new Date().toISOString(), valueTriedNote: (neu && neu.note) || 'noPrice' };
  }

  // ---------------- messages ----------------
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => toastEl.classList.remove('show'), 3500);
  }
  // Notices stay on the screen until they are closed, so nothing important disappears by itself.
  let noticeN = 0;
  function notify(text, o = {}) {
    if (o.key) S.notices = S.notices.filter(n => n.key !== o.key);
    S.notices.unshift({ id: ++noticeN, text, bad: !!o.bad, sticky: !!(o.bad || o.act || o.sticky), page: S.view, act: o.act || null, actLabel: o.actLabel || '', key: o.key || '' });
    S.notices = S.notices.slice(0, 4);
    renderNotices();
    if (o.bad) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  const fail = (msg, o = {}) => notify(msg, { ...o, bad: true });
  function renderNotices() {
    noticesEl.innerHTML = S.notices.map(n => '<div class="notice' + (n.bad ? ' bad' : '') + '"' + (n.bad ? ' role="alert"' : '') + '>' +
      '<span class="ico" aria-hidden="true">' + (n.bad ? '!' : '✓') + '</span><span class="grow">' + esc(n.text) + '</span>' +
      (n.act ? btn({ action: 'notice-act', data: { id: n.id }, label: n.actLabel, icon: n.key.startsWith('undo') ? 'undo' : '', cls: 'primary small' }) : '') +
      btn({ action: 'notice-close', data: { id: n.id }, label: 'Close', cls: 'quiet small' }) + '</div>').join('');
  }

  // ---------------- dialogs ----------------
  function modal(html, o = {}) {
    return new Promise(resolve => {
      const back = document.activeElement;
      modalWrap.innerHTML = '<div class="modal' + (o.cls ? ' ' + o.cls : '') + '" role="dialog" aria-modal="true" aria-label="' + attr(o.label || 'Message') + '">' + html + '</div>';
      modalWrap.hidden = false;
      const first = modalWrap.querySelector('[data-first]') || modalWrap.querySelector('button, input, select, textarea');
      if (first) first.focus();
      modal.close = v => {
        modalWrap.hidden = true; modalWrap.innerHTML = ''; modal.close = null;
        if (back && back.isConnected) back.focus();
        resolve(v);
      };
    });
  }
  modalWrap.addEventListener('click', e => {
    const b = e.target.closest('[data-modal]');
    if (b && modal.close) modal.close(b.dataset.modal);
    else if (e.target === modalWrap && modal.close) modal.close('cancel');
  });
  function confirmBox(text, yes, no, o = {}) {
    return modal('<p>' + esc(text) + '</p><div class="row"><button class="btn ' + (o.danger ? 'danger' : 'primary') + ' tall" data-modal="yes"' + (o.safeFirst ? '' : ' data-first') + '>' + esc(yes) +
      '</button><button class="btn tall" data-modal="no"' + (o.safeFirst ? ' data-first' : '') + '>' + esc(no) + '</button></div>', { label: 'Please confirm' }).then(v => v === 'yes');
  }
  function viewer(url, caption) {
    if (!url) return;
    modal('<img src="' + attr(url) + '" alt="' + attr(caption) + '"><div class="row"><span>' + esc(caption) + '</span><button class="btn" data-modal="close" data-first>' + icon.close + 'Close</button></div>',
      { cls: 'viewer', label: caption });
  }
  document.addEventListener('keydown', e => {
    if (modal.close) {
      if (e.key === 'Escape') { e.preventDefault(); modal.close('cancel'); return; }
      if (e.key === 'Tab') { // keep the keyboard inside the dialog
        const f = [...modalWrap.querySelectorAll('button, input, select, textarea, [tabindex="0"]')].filter(x => !x.disabled);
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { const q = document.getElementById('q'); if (q) { e.preventDefault(); q.focus(); q.select(); } }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && S.edit) { e.preventDefault(); saveDraft(); }
    if (e.key === 'Enter' && e.target.matches && e.target.matches('input[data-f]')) e.preventDefault();
  });

  // ---------------- pictures ----------------
  function readImage(file, max = 1600) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) return reject(new Error('Please choose a picture file (JPG or PNG).'));
      const fr = new FileReader();
      fr.onerror = () => reject(new Error('That picture could not be opened.'));
      fr.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('That picture could not be opened.'));
        img.onload = () => resolve(shrink(img, img.naturalWidth, img.naturalHeight, max));
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  function shrink(src, w, h, max) {
    const k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.88);
  }
  const filePick = document.createElement('input');
  filePick.type = 'file'; filePick.accept = 'image/*'; filePick.hidden = true;
  document.body.appendChild(filePick);
  function choosePhoto(side) { S.pickTarget = side; filePick.value = ''; filePick.click(); }
  filePick.addEventListener('change', async () => {
    const f = filePick.files && filePick.files[0];
    if (!f) return;
    try { await setDraftPhoto(S.pickTarget, await readImage(f)); } catch (e) { fail(e.message); }
  });
  document.addEventListener('dragover', e => {
    e.preventDefault();
    const z = e.target.closest && e.target.closest('[data-drop]');
    document.querySelectorAll('[data-drop]').forEach(d => d.classList.toggle('over', d === z));
  });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.querySelectorAll('[data-drop]').forEach(d => d.classList.remove('over')); });
  document.addEventListener('drop', async e => {
    e.preventDefault();
    document.querySelectorAll('[data-drop]').forEach(d => d.classList.remove('over'));
    const z = e.target.closest && e.target.closest('[data-drop]');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!z || !f) return;
    if (z.dataset.drop === 'csv') { loadCsvFile(f); return; }
    try { await setDraftPhoto(z.dataset.drop, await readImage(f)); } catch (err) { fail(err.message); }
  });
  async function webcam(side) {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1600 }, height: { ideal: 1200 } }, audio: false }); }
    catch (e) { fail('No webcam was found, or another program is using it.'); return; }
    const p = modal('<h2>Hold it up to the camera</h2><div class="camera"><video autoplay playsinline muted></video>' +
      '<p class="muted">Fill the screen with the sleeve or label, then press “Take the picture”.</p>' +
      '<div class="row"><button class="btn gold tall" data-modal="snap" data-first>' + icon.camera + 'Take the picture</button>' +
      '<button class="btn tall" data-modal="cancel">Cancel</button></div></div>', { cls: 'wide', label: 'Webcam' });
    const video = modalWrap.querySelector('video');
    video.srcObject = stream;
    let shot = null;
    modalWrap.querySelector('[data-modal="snap"]').addEventListener('click', () => { if (video.videoWidth) shot = shrink(video, video.videoWidth, video.videoHeight, 1600); }, { capture: true });
    const v = await p;
    stream.getTracks().forEach(t => t.stop());
    if (v === 'snap' && shot) { try { await setDraftPhoto(side, shot); } catch (e) { fail(e.message); } }
  }
  async function setDraftPhoto(side, dataUrl) {
    const E = S.edit;
    if (!E) return;
    const img = await api.saveImage(dataUrl);
    if (S.edit !== E) return;
    const r = E.rec;
    // Every photo he adds is his own and goes in front of any picture found online.
    r.photos = (r.photos || []).concat(img.name);
    r.photoUrls = (r.photoUrls || []).concat({ name: img.name, url: img.url });
    E.picSel = r.photos.length - 1;
    markDirty(); refreshPics();
    toast('Photo added. Press Save to keep it.');
  }
  // His own photos first (the first one is the main picture), then the pictures found online.
  function galleryItems(r) {
    const own = (r.photoUrls || []).filter(p => safeUrl(p.url)).map((p, i) => ({ kind: 'mine', i, name: p.name, url: safeUrl(p.url), label: i === 0 ? 'Your photo (the main picture)' : 'Your photo ' + (i + 1) }));
    const online = [];
    if (safeUrl(r.frontUrl)) online.push({ kind: 'online', side: 'front', url: safeUrl(r.frontUrl), label: 'Front of the sleeve, found online' });
    if (safeUrl(r.backUrl)) online.push({ kind: 'online', side: 'back', url: safeUrl(r.backUrl), label: 'Back of the sleeve, found online' });
    return own.concat(online);
  }
  function mainPicUrl(r) { const g = galleryItems(r); return g.length ? g[0].url : safeUrl(r.photoUrl); }
  function coverImg(r, cls) {
    const u = mainPicUrl(r);
    return u ? '<img class="' + cls + '" src="' + attr(u) + '" alt="" loading="lazy" decoding="async">' : '<div class="' + cls + ' cover-blank" aria-hidden="true"></div>';
  }

  // ---------------- data ----------------
  const byId = id => S.records.find(r => r.id === id);
  const collection = () => S.records.filter(r => r.list !== 'wish');
  const wishes = () => S.records.filter(r => r.list === 'wish');
  const clone = o => JSON.parse(JSON.stringify(o));
  async function load() {
    try {
      const d = await api.load();
      S.records = d.records || []; S.settings = d.settings || {}; S.version = d.version || '';
    } catch (e) { fail('Your records could not be opened: ' + e.message); }
    applyTextSize();
    go('collection', { force: true });
    if (S.settings.autoLookup !== false || S.settings.autoCovers !== false) setTimeout(() => bgLoop(), 6000);
    if (S.settings.backupStatus && S.settings.backupStatus.error) {
      fail('The last backup file could not be saved: ' + S.settings.backupStatus.error + ' Check the backup folder in Settings.', { key: 'backup', act: () => go('settings'), actLabel: 'Open Settings' });
    }
  }
  async function saveRec(r) {
    const saved = await api.saveRecord(r);
    const i = S.records.findIndex(x => x.id === saved.id);
    if (i >= 0) S.records[i] = saved; else S.records.unshift(saved);
    return saved;
  }
  function applyTextSize() {
    const n = Math.max(1, Math.min(3, Number(S.settings.textSize) || 1));
    document.documentElement.dataset.text = n;
    document.querySelectorAll('[data-action="text-size"]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === n)));
    // The page lays itself out by how many letters fit across. Chromium only re-checks that when the window changes size,
    // so after a text-size change, make it look again.
    const m = document.getElementById('main');
    m.style.containerType = 'normal'; void m.offsetWidth; m.style.containerType = '';
  }
  async function setTextSize(n) {
    S.settings.textSize = n; applyTextSize();
    try { S.settings = { ...S.settings, ...(await api.saveSettings({ textSize: n })) }; } catch (e) { /* still applied for now */ }
    if (S.view === 'settings') renderSettings();
  }
  async function saveSetting(obj) { try { S.settings = { ...S.settings, ...(await api.saveSettings(obj)) }; } catch (e) { /* remembered for this session */ Object.assign(S.settings, obj); } }

  // ---------------- navigation ----------------
  let ticket = 0;
  function updateNav() {
    const col = collection();
    const counts = { collection: col.length, wish: wishes().length, missing: col.filter(r => r.haveCover === false).length };
    const cur = S.view === 'record' ? S.from : S.view === 'print' ? S.printFrom || 'value' : S.view;
    navEl.innerHTML = NAV.map(([v, label, ic, cls]) => '<button type="button" class="nav-btn ' + (cls || '') + (cur === v ? ' active' : '') + '" data-view="' + v + '"' + (cur === v ? ' aria-current="page"' : '') + '>' +
      icon[ic] + '<span>' + esc(label) + '</span>' + (counts[v] != null ? '<span class="count"><span class="sr-only">(</span>' + counts[v].toLocaleString() + '<span class="sr-only">)</span></span>' : '') + '</button>').join('');
  }
  async function go(v, o = {}) {
    if (!o.force && S.edit && S.edit.dirty) {
      const ok = await confirmBox('You have changes on this record that are not saved yet. Leave without saving them?', 'Leave without saving', 'Stay and keep them', { safeFirst: true });
      if (!ok) return false;
    }
    if (S.br[S.view]) S.br[S.view].y = window.scrollY;
    if (v !== 'record' && v !== 'add') S.edit = null;
    if (v === 'add' && S.view !== 'add' && !o.keepAdd) { ticket++; S.add = freshAdd(); S.edit = null; if (o.list) S.add.list = o.list; }
    if (v !== 'add') ticket++;
    stopSpeaking();
    document.querySelectorAll('audio').forEach(a => { try { a.pause(); } catch (e) { /* none */ } });
    if (v !== S.view) { S.notices = S.notices.filter(n => n.sticky); renderNotices(); }
    S.view = v;
    render();
    const y = o.keepScroll && S.br[v] ? S.br[v].y : 0;
    window.scrollTo(0, y);
    if (!o.keepFocus) { const h = view.querySelector('h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
    return true;
  }
  function render() {
    updateNav();
    const v = S.view;
    if (v === 'collection' || v === 'wish' || v === 'missing') renderBrowse();
    else if (v === 'record') renderRecord();
    else if (v === 'add') renderAdd();
    else if (v === 'value') renderValue();
    else if (v === 'print') renderPrint();
    else if (v === 'import') renderImport();
    else if (v === 'settings') renderSettings();
    else if (v === 'help') renderHelp();
    bgStatus();
  }

  // ================= My Collection, Wish List, Missing Sleeves =================
  const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  const sortName = s => String(s || '').replace(/^the\s+/i, '');
  const B = () => S.br[S.view] || S.br.collection;
  function baseList(v) {
    if (v === 'wish') return wishes();
    if (v === 'missing') return collection().filter(r => r.haveCover === false);
    return collection();
  }
  function matchesFilter(r, f) {
    switch (f) {
      case 'have': return r.haveCover === true;
      case 'need': return r.haveCover === false;
      case 'unmarked': return r.haveCover !== true && r.haveCover !== false;
      case 'novalue': return amountFor(r) == null;
      case 'check': return r.importStatus === 'notFound' || r.importStatus === 'pending';
      case 'sleevenoprice': { const o = onlineInfo(r); return r.haveCover === true && (!o || o.sleeve !== 'included'); }
      case 'charted': return Number(r.chartPeak) > 0;
      case 'top10': return Number(r.chartPeak) > 0 && Number(r.chartPeak) <= 10;
      case 'number1': return Number(r.chartPeak) === 1;
      default: return true;
    }
  }
  function sortRecords(rs, how) {
    const by = {
      artist: (a, b) => collator.compare(sortName(a.artist), sortName(b.artist)) || collator.compare(sortName(a.title), sortName(b.title)),
      title: (a, b) => collator.compare(sortName(a.title), sortName(b.title)),
      year: (a, b) => String(a.year || '9999').localeCompare(String(b.year || '9999')) || collator.compare(sortName(a.artist), sortName(b.artist)),
      'year-new': (a, b) => String(b.year || '0').localeCompare(String(a.year || '0')) || collator.compare(sortName(a.artist), sortName(b.artist)),
      value: (a, b) => (amountFor(b) || 0) - (amountFor(a) || 0),
      chart: (a, b) => (Number(a.chartPeak) || 999) - (Number(b.chartPeak) || 999) || collator.compare(sortName(a.artist), sortName(b.artist)),
      recent: (a, b) => String(b.addedAt).localeCompare(String(a.addedAt))
    };
    return rs.sort(by[how] || by.artist);
  }
  function visibleRecords() {
    const b = B();
    const words = b.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const f = S.view === 'collection' ? b.filter : 'all';
    const rs = baseList(S.view).filter(r => {
      if (!matchesFilter(r, f)) return false;
      if (!words.length) return true;
      const hay = [r.title, r.artist, r.label, r.year, r.catno, r.barcode, r.notes, r.pressing, r.musicType, r.memories, r.memWhere, r.memWho, r.chartPeak ? 'billboard #' + r.chartPeak : ''].join(' ').toLowerCase();
      return words.every(w => hay.includes(w));
    });
    return sortRecords(rs, S.settings.sort || 'artist');
  }
  function sleeveBadge(r) {
    if (r.list === 'wish') return '';
    if (r.haveCover === true) return badge('have', 'Have picture sleeve');
    if (r.haveCover === false) return badge('need', 'Needs picture sleeve');
    return badge('unknown', 'Sleeve not marked');
  }
  const chartBadge = r => { const n = Number(r.chartPeak); return n > 0 ? '<span class="badge chart' + (n === 1 ? ' top' : '') + '">' + (n <= 10 ? '★ ' : '') + 'Billboard #' + n + '</span>' : ''; };
  const checkBadge = r => r.importStatus === 'notFound' ? badge('check', 'Check this one') : r.importStatus === 'pending' ? badge('unknown', 'Not looked up yet') : '';
  const valueText = r => { const a = amountFor(r); return a != null ? '<span class="val">' + esc(money(a)) + '</span>' : '<span class="val none">Not yet valued</span>'; };

  function summaryCards() {
    const col = collection();
    const valued = col.filter(r => amountFor(r) != null);
    const total = valued.reduce((t, r) => t + amountFor(r), 0);
    const need = col.filter(r => r.haveCover === false).length;
    const w = wishes().length;
    const sum = (k, v, d, o) => '<button type="button" class="sum' + (o.cls ? ' ' + o.cls : '') + '" data-action="' + o.action + '"' + (o.data ? ' data-v="' + o.data + '"' : '') + '>' +
      '<span class="k">' + esc(k) + '</span><span class="v">' + esc(v) + '</span><span class="d">' + esc(d) + '</span><span class="go" aria-hidden="true">Show ›</span></button>';
    return '<div class="summary">' +
      sum('Records owned', col.length.toLocaleString(), 'Everything on the shelf', { action: 'sum-filter', data: 'all' }) +
      sum('Total estimated value', valued.length ? money(total) : 'Not yet valued', valued.length ? 'Counting ' + plural(valued.length, 'record') + ' with a value' : 'Values appear as records are checked', { action: 'go-view', data: 'value', cls: 'feature' }) +
      sum('Missing picture sleeves', need.toLocaleString(), need ? 'Still to find' : 'None missing', { action: 'go-view', data: 'missing' }) +
      sum('Wish list', w.toLocaleString(), w === 1 ? 'Record to look for' : 'Records to look for', { action: 'go-view', data: 'wish' }) + '</div>';
  }
  function jobBanners() {
    let out = '<div class="banner bg-banner" hidden></div>';
    const J = S.valJob;
    if (J && !J.done) out += '<div class="banner"><span class="disc mini" aria-hidden="true"></span><span>Updating values: <strong>' + J.i.toLocaleString() + ' of ' + J.ids.length.toLocaleString() + '</strong></span>' + btn({ view: 'value', label: 'Show progress' }) + '</div>';
    return out;
  }
  function renderBrowse() {
    const v = S.view, b = B();
    const all = baseList(v);
    const titles = { collection: 'My Collection', wish: 'Wish List', missing: 'Missing Sleeves' };
    let sub = '';
    if (v === 'collection') sub = 'Your records, your memories, your collection.';
    if (v === 'wish') sub = all.length ? 'Records you would like to find. When you get one, open it and press “I got it”.' : '';
    if (v === 'missing') sub = all.length ? plural(all.length, 'record') + ' in your collection still need a picture sleeve.' : '';
    const headBtns = v === 'collection' ? btn({ action: 'go-add', label: 'Add a new record', icon: 'plus', cls: 'gold tall' }) + btn({ action: 'print-list', data: { v: 'collection' }, label: 'Print my collection', icon: 'print', cls: 'tall' })
      : v === 'wish' ? btn({ action: 'go-add', data: { list: 'wish' }, label: 'Add to my wish list', icon: 'plus', cls: 'gold tall' }) + (all.length ? btn({ action: 'print-list', data: { v: 'wish' }, label: 'Print the wish list', icon: 'print', cls: 'tall' }) : '')
        : all.length ? btn({ action: 'print-list', data: { v: 'missing' }, label: 'Print this list', icon: 'print', cls: 'tall' }) : '';
    let html = '<div class="page-head"><div><h1>' + titles[v] + '</h1>' + (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') + '</div><div class="row no-print">' + headBtns + '</div></div>';
    if (v === 'collection') html += summaryCards();
    html += jobBanners();
    if (!all.length) {
      const empty = {
        collection: ['Your shelf is empty', 'Add your first record, or bring in a list you already have.', btn({ action: 'go-add', label: 'Add a record', icon: 'plus', cls: 'gold tall' }) + btn({ view: 'import', label: 'Import a list', icon: 'sheet', cls: 'tall' })],
        wish: ['Your wish list is empty', 'When you find a record you would like to own, add it here so you remember to look for it.', btn({ action: 'go-add', data: { list: 'wish' }, label: 'Add to my wish list', icon: 'plus', cls: 'gold tall' })],
        missing: ['No missing picture sleeves', 'Every record marked “Need a picture sleeve” will be listed here.', btn({ view: 'collection', label: 'Back to my collection', cls: 'tall' })]
      }[v];
      view.innerHTML = html + '<div class="empty card"><div class="disc spin" aria-hidden="true"></div><h2>' + esc(empty[0]) + '</h2><p>' + esc(empty[1]) + '</p><div class="row">' + empty[2] + '</div></div>';
      return;
    }
    const sort = S.settings.sort || 'artist', layout = S.settings.layout || 'grid', preview = !!S.settings.preview;
    html += '<div class="toolbar no-print">' +
      '<label class="search big" for="q">' + icon.search + '<span class="sr-only">Search</span><input id="q" type="search" value="' + attr(b.q) + '" placeholder="Search by artist, title or catalog number" autocomplete="off"></label>' +
      (v === 'collection' ? '<div class="field"><label for="filter">Show</label><select id="filter" class="input">' + FILTERS.map(([k, l]) => '<option value="' + k + '"' + (b.filter === k ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></div>' : '') +
      '<div class="field"><label for="sort">Sort by</label><select id="sort" class="input">' + SORTS.map(([k, l]) => '<option value="' + k + '"' + (sort === k ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></div>' +
      '<div class="view-ctl"><span class="label" id="lay-l">Layout</span>' + segmented({ label: 'Layout', action: 'layout', value: layout, options: [{ v: 'grid', label: 'Grid', icon: 'grid' }, { v: 'list', label: 'List', icon: 'list' }] }) + '</div>' +
      '<label class="check"><input type="checkbox" id="preview-on"' + (preview ? ' checked' : '') + '> Show a preview beside the list</label>' +
      '</div>' +
      '<p class="muted" id="count-line" aria-live="polite"></p>' +
      '<div class="browse' + (preview ? ' with-preview' : '') + '"><section id="results" aria-labelledby="count-line"></section>' + (preview ? '<aside class="preview card" id="preview" aria-label="Preview"></aside>' : '') + '</div>';
    view.innerHTML = html;
    renderResults();
  }
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 19;
  // The preview panel only fits when the page is wide enough for the chosen text size (it matches the CSS rule).
  const previewShown = () => !!S.settings.preview && document.getElementById('main').clientWidth / remPx() > 62;
  function renderResults() {
    const box = document.getElementById('results');
    if (!box) return;
    const b = B(), all = visibleRecords();
    const rs = all.slice(0, b.limit), left = all.length - rs.length;
    const total = baseList(S.view).length;
    const line = document.getElementById('count-line');
    if (line) line.textContent = all.length === total ? 'Showing all ' + plural(total, 'record') + '.' : plural(all.length, 'record') + ' found, out of ' + total.toLocaleString() + '.';
    if (previewShown() && !all.find(r => r.id === b.sel)) b.sel = all[0] ? all[0].id : null;
    const layout = S.settings.layout || 'grid';
    const cur = id => (previewShown() && id === b.sel ? ' aria-current="true"' : '');
    let html;
    if (!rs.length) html = '<div class="empty"><p>No records match. Try fewer words, or choose “All records” under Show.</p>' + (b.q || b.filter !== 'all' ? btn({ action: 'clear-search', label: 'Show all records' }) : '') + '</div>';
    else if (layout === 'list') {
      html = '<div class="list-head" aria-hidden="true"><span></span><span>Title and artist</span><span class="c-lab">Label and number</span><span class="c-sleeve">Picture sleeve</span><span class="r">Value</span></div><div class="list">' +
        rs.map(r => '<button type="button" class="lrow" data-action="open-rec" data-id="' + attr(r.id) + '"' + cur(r.id) + '>' + coverImg(r, 'cover') +
          '<span><span class="t">' + esc(r.title || 'Untitled') + '</span><br><span class="a">' + esc([r.artist, r.year].filter(Boolean).join(' · ')) + '</span>' + (chartBadge(r) || checkBadge(r) ? '<br>' + chartBadge(r) + ' ' + checkBadge(r) : '') + '</span>' +
          '<span class="lab c-lab">' + esc([r.label, r.catno].filter(Boolean).join(' ')) + '</span><span class="c-sleeve">' + sleeveBadge(r) + '</span>' + valueText(r) + '</button>').join('') + '</div>';
    } else {
      html = '<div class="grid">' + rs.map(r => '<button type="button" class="rcard" data-action="open-rec" data-id="' + attr(r.id) + '"' + cur(r.id) + '>' +
        '<span class="art">' + coverImg(r, 'cover') + '</span><span class="t">' + esc(r.title || 'Untitled') + '</span><span class="a">' + esc(r.artist) + '</span>' +
        '<span class="meta"><span class="yr">' + esc(r.year) + '</span>' + valueText(r) + '</span><span class="badges">' + chartBadge(r) + sleeveBadge(r) + checkBadge(r) + '</span></button>').join('') + '</div>';
    }
    if (left) html += '<div class="more-row"><span class="muted">Showing ' + rs.length.toLocaleString() + ' of ' + all.length.toLocaleString() + '</span>' + btn({ action: 'show-more', label: 'Show ' + Math.min(left, PAGE) + ' more', cls: 'tall' }) + '</div>';
    box.innerHTML = html;
    renderPreview();
  }
  function renderPreview() {
    const box = document.getElementById('preview');
    if (!box) return;
    const r = byId(B().sel);
    if (!r) { box.innerHTML = '<p class="muted">Choose a record to see it here.</p>'; return; }
    const m = market(r), v = valueInfo(r);
    box.innerHTML = coverImg(r, 'cover') + '<div><h2>' + esc(r.title || 'Untitled') + '</h2><p class="muted">' + esc(r.artist) + '</p></div>' +
      '<dl class="facts">' + [['Year', r.year], ['Label', r.label], ['Number', r.catno], ['Condition', r.list === 'wish' ? '' : condLabel(r.condition)]]
        .filter(x => x[1]).map(([k, x]) => '<dt>' + k + '</dt><dd>' + esc(x) + '</dd>').join('') +
      '<dt>Value</dt><dd>' + (v ? esc(money(v.amount)) + ' <span class="muted small">(' + esc(v.source === 'mine' ? 'your value' : 'estimate') + ')</span>' : 'Not yet valued') + '</dd></dl>' +
      '<div class="badges row">' + chartBadge(r) + sleeveBadge(r) + checkBadge(r) + '</div>' +
      btn({ action: 'open-full', data: { id: r.id }, label: 'Open this record', cls: 'primary tall wide', icon: 'disc' }) +
      btn({ action: 'speak', data: { id: r.id }, label: 'Read it to me', icon: 'speaker', cls: 'quiet wide', id: 'speak-btn' });
  }

  // ================= one record =================
  function openRecord(id, o = {}) {
    const r = byId(id);
    if (!r) return;
    S.from = o.from || (['collection', 'wish', 'missing', 'value'].includes(S.view) ? S.view : (r.list === 'wish' ? 'wish' : 'collection'));
    S.edit = { rec: clone(r), isNew: false, dirty: false, songsText: songsToText(r.tracks) };
    go('record', { force: true });
  }
  function songsToText(tracks) { return (tracks || []).map(t => [t.pos, t.title, t.length].filter(Boolean).join('   ')).join('\n'); }
  function textToSongs(text) {
    return String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
      const m = /^([A-Za-z]?\d{1,2}[a-z]?)[.)]?\s+(.+?)(?:\s+(\d{1,2}:\d{2}))?$/.exec(l);
      if (m) return { side: /^[A-Za-z]/.test(m[1]) ? 'Side ' + m[1][0].toUpperCase() : '', pos: m[1], title: m[2], length: m[3] || '' };
      const t = /^(.+?)\s+(\d{1,2}:\d{2})$/.exec(l);
      return t ? { side: '', pos: '', title: t[1], length: t[2] } : { side: '', pos: '', title: l, length: '' };
    });
  }
  function markDirty() {
    if (!S.edit) return;
    S.edit.dirty = true;
    const st = document.getElementById('save-state');
    if (st) { st.className = 'state dirty'; st.textContent = 'You have changes that are not saved yet.'; }
  }

  // --- pieces shared by the record page and step 3 of "Add a record" ---
  function picsHtml(r) {
    const E = S.edit;
    const items = galleryItems(r);
    const waiting = E && E.pending && E.pending.cover;
    const sel = Math.max(0, Math.min(items.length - 1, (E && E.picSel) || 0));
    const it = items[sel];
    let html = '<div class="label">Pictures</div>';
    if (it) {
      html += '<div class="pic" data-drop="photo"><button type="button" class="pic-btn" data-action="enlarge" data-url="' + attr(it.url) + '" data-cap="' + attr(it.label) + '" aria-label="Make the picture bigger: ' + attr(it.label) + '">' +
        '<img class="cover" src="' + attr(it.url) + '" alt="' + attr(it.label + ', ' + (r.title || 'this record')) + '"></button>' +
        '<div class="cap">' + (it.kind === 'mine' ? badge('mine', sel === 0 ? 'Your photo · main picture' : 'Your photo') : badge('ref', 'Found online')) + '<span>Click the picture to make it bigger</span></div></div>';
    } else if (waiting) {
      html += '<div class="cover cover-wait"><div class="disc" aria-hidden="true"></div><div>Finding the sleeve pictures…</div></div>';
    } else {
      html += '<div data-drop="photo"><div class="cover cover-blank" aria-hidden="true"></div></div><p class="small muted">No pictures yet. Add a photo, or drag one here.</p>';
    }
    if (items.length > 1 || (items.length && waiting)) {
      html += '<div class="thumbs" role="group" aria-label="Choose a picture">' + items.map((x, i) => '<button type="button" class="thumb" data-action="pic-select" data-i="' + i + '" aria-pressed="' + (i === sel) + '" aria-label="' + attr(x.label) + '">' +
        '<img src="' + attr(x.url) + '" alt=""><span>' + (x.kind === 'mine' ? 'Yours' : 'Online') + '</span></button>').join('') +
        (waiting ? '<span class="thumb wait"><span class="disc mini" aria-hidden="true"></span><span>Looking…</span></span>' : '') + '</div>';
    }
    if (it && it.kind === 'mine') html += '<div class="row">' + (sel > 0 ? btn({ action: 'pic-main', data: { i: it.i }, label: 'Make this the main picture', cls: 'small' }) : '') +
      btn({ action: 'photo-remove', data: { name: it.name }, label: 'Remove this photo', icon: 'trash', cls: 'small quiet' }) + '</div>';
    if (it && it.kind === 'online') html += '<div class="row">' + btn({ action: 'online-remove', data: { side: it.side }, label: 'Remove this picture', icon: 'trash', cls: 'small quiet' }) + '</div>';
    html += '<div class="row">' + btn({ action: 'photo-file', data: { side: 'photo' }, label: 'Add a photo', icon: 'folder', cls: 'small' }) + btn({ action: 'photo-cam', data: { side: 'photo' }, label: 'Webcam', icon: 'camera', cls: 'small' }) +
      (!r.frontUrl && !waiting && (r.mbid || r.discogsId || S.settings.hasDiscogs) ? btn({ action: 'find-cover', label: 'Find pictures online', icon: 'search', cls: 'small' }) : '') + '</div>' +
      '<p class="small muted">Your own photos always come first. Pictures found online go after them and never replace them.</p>';
    return html;
  }
  function refreshPics() { const b = document.getElementById('pics'); if (b && S.edit) b.innerHTML = picsHtml(S.edit.rec); }

  function sleeveHtml(r) {
    return '<p class="muted">The picture sleeve is the printed paper sleeve with the artwork, not the plain paper inner sleeve.</p>' +
      choices({ label: 'Do you have the picture sleeve?', action: 'draft-choice', key: 'haveCover', value: r.haveCover === true ? 'true' : r.haveCover === false ? 'false' : 'null', cols: 3,
        options: [{ v: 'true', label: 'Yes, I have it', cls: 'have' }, { v: 'false', label: 'No, I need one', cls: 'need' }, { v: 'null', label: 'Not sure' }] }) +
      (r.haveCover === true ? '<div class="label" id="sc-l">What shape is the sleeve in? (optional)</div>' +
        choices({ label: 'Sleeve condition', action: 'draft-choice', key: 'sleeveCondition', value: r.sleeveCondition || '', options: SLEEVE_COND }) : '') +
      (r.oldSleeveCondition ? '<p class="old-word">In your old program the picture sleeve was graded <strong>' + esc(r.oldSleeveCondition) + '</strong>.</p>' : '');
  }
  function conditionHtml(r) {
    const c = condOf(r.condition);
    return choices({ label: 'Record condition', action: 'draft-choice', key: 'condition', value: r.condition || 'vgp', options: COND.map(x => ({ v: x.v, label: x.label, desc: x.desc })) }) +
      '<p class="small muted">Standard collector grade: <strong>' + esc(c.grade) + '</strong>. The condition is used to pick the right price.</p>' +
      (r.oldCondition ? '<p class="old-word">In your old program this record was graded <strong>' + esc(r.oldCondition) + '</strong>.' + (OLD_SCALE[String(r.oldCondition).toLowerCase()] ? ' ' + OLD_SCALE[String(r.oldCondition).toLowerCase()] : '') + '</p>' : '');
  }
  const SLEEVE_TEXT = {
    included: ['have', 'Included', 'Discogs lists this record with its picture sleeve, so the record price includes the sleeve.'],
    notFound: ['need', 'No online price found', 'Discogs lists this pressing without a picture sleeve, so its price is for the record alone. There is no reliable free source that prices picture sleeves on their own.'],
    unchecked: ['unknown', 'Not checked yet', 'Press “Update estimated value” to check whether the Discogs price includes the picture sleeve.'],
    notHave: ['unknown', 'Not needed', 'You don’t have the picture sleeve, so the record price is the right one.'],
    unmarked: ['unknown', 'Picture sleeve not marked', 'Mark whether you have the picture sleeve, above, to see how it is valued.']
  };
  function valuationHtml(r, o = {}) {
    const E = S.edit;
    const hasKey = !!S.settings.hasDiscogs;
    if (E && E.pending && E.pending.value) return '<div class="valuation"><div class="k">Online estimate</div>' + '<div class="row"><span class="disc mini" aria-hidden="true"></span><span>Checking Discogs…</span></div></div>';
    const on = onlineInfo(r), m = on && on.record, p = r.prices || {}, note = p.note || '';
    let why = '';
    if (!m) {
      if (!hasKey) why = 'Online prices come from Discogs. Add your free Discogs key in Settings to look them up.';
      else if (!r.prices) why = 'The online price hasn’t been checked yet.';
      else if (note.includes('noMatch')) why = 'Discogs couldn’t find this exact record. Check the title, artist and catalog number, then update again.';
      else if (note.includes('noneForSale')) why = 'Nobody has this record for sale on Discogs right now, so there is no price to go by.';
      else why = 'No price was found on Discogs.';
    }
    const days = p.checkedAt ? (Date.now() - Date.parse(p.checkedAt)) / 86400000 : 0;
    const q = encodeURIComponent([r.artist, r.title].filter(Boolean).join(' '));
    const dUrl = r.discogsId ? 'https://www.discogs.com/release/' + encodeURIComponent(r.discogsId) : 'https://www.discogs.com/search/?type=release&q=' + q;
    const eUrl = 'https://www.ebay.com/sch/i.html?_nkw=' + q + (r.haveCover === true ? '+picture+sleeve' : '+record') + '&LH_Sold=1&LH_Complete=1';
    const st = on ? SLEEVE_TEXT[on.sleeve] : null;
    const found = (ok, text) => '<span class="found ' + (ok ? 'yes' : 'no') + '">' + (ok ? '✓ ' : '✗ ') + esc(text) + '</span>';
    // ---- 1. online estimate (from Discogs) ----
    let html = '<div class="valuation" id="valuation"><div class="k">Online estimate (Discogs)</div>' +
      (m ? '<div class="big">' + esc(money(m.amount)) + (on.sleeve === 'notFound' ? ' <span class="qual">record only</span>' : on.sleeve === 'included' ? ' <span class="qual">with picture sleeve</span>' : '') + '</div>'
        : '<div class="big none">Not yet valued</div><p class="basis">' + esc(why) + '</p>') +
      '<div class="found-row" aria-label="What was found online">' + found(!!m, m ? 'Record price found' : 'No record price found') +
      (r.list === 'wish' ? '' : r.haveCover === true ? (on && on.sleeve === 'unchecked' ? '<span class="found maybe">? Picture sleeve not checked yet</span>' : found(on && on.sleeve === 'included', on && on.sleeve === 'included' ? 'Picture sleeve included' : 'No picture sleeve price found')) : '') + '</div>' +
      (m ? '<dl class="val-lines"><dt>Record</dt><dd>' + esc(money(m.amount)) + ' · ' + esc(m.basis) + '</dd>' +
        (r.list === 'wish' ? '' : '<dt>Picture sleeve</dt><dd><strong>' + esc(st[1]) + '.</strong> ' + esc(st[2]) + '</dd>') + '</dl>' : '') +
      (p.checkedAt ? '<div class="meta"><span>Source: Discogs</span><span>Checked ' + esc(dateText(p.checkedAt)) + ' (' + esc(ago(p.checkedAt)) + ')</span></div>' : '') +
      (m && days > 180 ? '<p class="basis"><strong>This price is more than six months old.</strong> Prices change, so it is worth updating.</p>' : '') +
      (r.valueTriedAt ? '<p class="basis">The last update, ' + esc(dateText(r.valueTriedAt)) + ', found no newer price, so the last known price is kept.</p>' : '') +
      (m && m.kind !== 'cond' && note.includes('needsSeller') ? '<p class="basis">For a price that matches the condition, fill in Seller Settings on the Discogs account once (see Settings).</p>' : '') +
      '<div class="row">' + (hasKey ? btn({ action: 'update-value', label: 'Update estimated value', icon: 'refresh', id: 'upd-val' }) : btn({ view: 'settings', label: 'Set up values in Settings', icon: 'gear' })) +
      btn({ action: 'open', data: { url: dUrl }, label: 'See it on Discogs' }) + btn({ action: 'open', data: { url: eUrl }, label: r.haveCover === true ? 'eBay sold prices (with sleeve)' : 'eBay sold prices' }) + '</div>' +
      '<p class="disclaim">An estimate to guide you, not a guaranteed selling price. Online prices never change your own values below.</p></div>';
    const conds = COND.filter(c => p[c.v] > 0);
    if (conds.length) {
      html += '<table class="price-table"><caption class="sr-only">Discogs suggested prices by condition</caption><thead><tr><th scope="col">Record condition</th><th scope="col" class="num">Discogs suggested price</th></tr></thead><tbody>' +
        conds.map(c => '<tr' + (c.v === (r.condition || 'vgp') ? ' class="this"' : '') + '><td>' + esc(c.label) + (c.v === (r.condition || 'vgp') ? ' <strong>(yours)</strong>' : '') + '</td><td class="num">' + esc(money(p[c.v])) + '</td></tr>').join('') + '</tbody></table>';
    }
    if (p.forSale || p.anyForSale) html += '<p class="small muted">' + (p.forSale ? plural(p.forSale, 'copy', 'copies') + ' of this pressing for sale on Discogs' + (p.lowest ? ', from ' + money(p.lowest) : '') + '. ' : '') +
      (p.anyForSale && !p.forSale ? plural(p.anyForSale, 'copy', 'copies') + ' of other versions for sale' + (p.anyLowest ? ', from ' + money(p.anyLowest) : '') + '.' : '') + '</p>';
    if (o.noMine) return html;
    // ---- 2. his own values: kept separate, never changed by an update ----
    const old = oldValues(r), mine = parseMoney(r.myValue), v = valueInfo(r);
    html += '<div class="own-values"><h3>Your own values</h3><p class="small muted">Only you change these. Online updates never touch them.</p>' +
      (r.oldValue ? '<p class="old-word">From your old program: <strong>' + esc(r.oldValue) + '</strong></p>' : '') +
      '<div class="fields">' +
      field({ name: 'myValue', label: 'Your listed value (record and sleeve together)', value: r.myValue, placeholder: '$', inputmode: 'decimal', hint: 'When this is filled in, it is the value counted in your total.' + (old.record && old.sleeve ? ' Records from your old program have the record and sleeve added together here.' : '') }) +
      (r.list === 'wish' ? '' : field({ name: 'sleeveValue', label: 'Your picture sleeve value', value: r.sleeveValue, placeholder: old.sleeve ? 'From your old program: ' + money(old.sleeve) : '$', inputmode: 'decimal', hint: 'Added to the online record price when no online price covers the sleeve.' })) +
      field({ name: 'paid', label: 'What I paid (purchase price)', value: r.paid, placeholder: 'For example: $4 at a yard sale' }) + '</div>' +
      '<p id="counted" class="counted">' + countedText(r) + '</p>' +
      (mine && m ? btn({ action: 'use-market', label: 'Count the online estimate instead of my listed value', cls: 'small quiet' }) : '') + '</div>';
    return html;
  }
  function countedText(r) {
    const v = valueInfo(r);
    if (!v) return '<strong>Counted in your total:</strong> nothing yet. This record is not valued.';
    if (v.source === 'mine') return '<strong>Counted in your total:</strong> ' + esc(money(v.amount)) + ', your listed value.';
    if (v.withSleeve) return '<strong>Counted in your total:</strong> ' + esc(money(v.amount)) + ': the online record price ' + esc(money(market(r).amount)) + ' plus ' + (v.withSleeve.from === 'old' ? 'the picture sleeve value from your old program' : 'your picture sleeve value') + ', ' + esc(money(v.withSleeve.amount)) + '.';
    const on = onlineInfo(r);
    return '<strong>Counted in your total:</strong> ' + esc(money(v.amount)) + ', the online estimate' + (on && on.sleeve === 'notFound' ? ' for the record only. No value was found for the picture sleeve: type one above to include it.' : '.');
  }
  function refreshValue() { const b = document.getElementById('value-body'); if (b && S.edit) b.innerHTML = valuationHtml(S.edit.rec); }

  function aboutFields(r, part) {
    const f = (name, label, ph, full, hint) => field({ name, label, value: r[name], placeholder: ph, full, hint });
    const main = f('title', 'Title (song or album)', 'For example: Hound Dog', true) + f('artist', 'Artist or band', 'For example: Elvis Presley', true);
    const rest = f('year', 'Year', 'For example: 1956') + f('label', 'Record label', 'For example: RCA Victor') +
      f('catno', 'Catalog number', 'On the label or spine, like 47-6604') + f('country', 'Country', 'For example: US') +
      f('format', 'Format', 'For example: 7" Vinyl') + f('barcode', 'Barcode', 'Only on newer records') +
      f('pressing', 'Pressing', 'For example: first pressing, reissue, promo copy', true) +
      f('chartPeak', 'Billboard peak position', 'For example: 12') + f('musicType', 'Type of music', 'For example: Christmas, Instrumental') +
      f('chart', 'Billboard chart history', 'For example: peaked at #12; entered the Top 40 July 1958', true);
    return '<div class="fields">' + (part === 'main' ? main : part === 'rest' ? rest : main + rest) + '</div>';
  }
  // ---------- Listen: full songs from the Internet Archive, and links to hear it elsewhere ----------
  const mmss = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const songTitleOf = r => String(r.title || '').replace(/\s*\/.*$/, '').trim();
  function listenLinks(r) {
    const q = encodeURIComponent([r.artist, songTitleOf(r)].filter(Boolean).join(' '));
    return '<div class="label" style="margin-top:var(--s2)">Hear it somewhere else (opens your web browser)</div><div class="row">' +
      btn({ action: 'open', data: { url: 'https://www.youtube.com/results?search_query=' + q }, label: 'YouTube', icon: 'search', cls: 'small' }) +
      btn({ action: 'open', data: { url: 'https://open.spotify.com/search/' + q }, label: 'Spotify', cls: 'small' }) +
      btn({ action: 'open', data: { url: 'https://music.apple.com/us/search?term=' + q }, label: 'Apple Music', cls: 'small' }) +
      btn({ action: 'open', data: { url: 'https://archive.org/search?query=' + q + '&and%5B%5D=mediatype%3A%22audio%22' }, label: 'Internet Archive', cls: 'small' }) + '</div>';
  }
  function listenHtml(r) {
    const E = S.edit, L = E && E.listen;
    if (!L || L.stage === 'idle') return '<p>Hear the whole song, played from the original record where it has been preserved.</p>' +
      '<div class="row">' + btn({ action: 'listen-find', label: 'Find the full song', icon: 'speaker', cls: 'primary tall' }) + '</div>' + listenLinks(r);
    if (L.stage === 'searching') return '<div class="row"><span class="disc mini" aria-hidden="true"></span><span>Looking for the full song on the Internet Archive…</span></div>' + listenLinks(r);
    if (L.stage === 'none') return '<p><strong>No full recording of this song was found free to play.</strong> The Internet Archive has a great many old records, but not every one. Try the buttons below.</p>' +
      '<div class="row">' + btn({ action: 'listen-find', label: 'Look again', icon: 'refresh', cls: 'small' }) + '</div>' + listenLinks(r);
    if (L.stage === 'error') return '<p class="check-note">The song couldn’t be looked up just now: ' + esc(L.msg) + '</p><div class="row">' + btn({ action: 'listen-find', label: 'Try again', icon: 'refresh', cls: 'small' }) + '</div>' + listenLinks(r);
    if (L.stage === 'choose') return '<p><strong>Which recording is it?</strong> Pick the one by the right artist. You only have to choose once.</p><div class="matches">' +
      L.matches.map((m, i) => '<button type="button" class="match" data-action="listen-pick" data-i="' + i + '"><span class="ph listen-ph" aria-hidden="true">▶</span><span><span class="mt">' + esc(m.title) + '</span><br><span class="mm">' +
        esc([m.artist, (m.date || '').slice(0, 4)].filter(Boolean).join(' · ')) + (m.from78 ? ' · 78 rpm transfer' : '') + '</span></span><span class="pick">Choose ›</span></button>').join('') +
      '</div><div class="row">' + btn({ action: 'listen-none', label: 'None of these', cls: 'small quiet' }) + '</div>' + listenLinks(r);
    // ready to play
    const t = L.tracks[L.trackIdx] || L.tracks[0];
    const saved = r.listenId === L.pick.id && r.listenFile === t.name;
    return '<p class="listen-found">Full recording: <strong>' + esc(t.title) + '</strong>' + (L.pick.artist ? ' by ' + esc(L.pick.artist) : '') + (L.pick.date ? ' (' + esc(L.pick.date.slice(0, 4)) + ')' : '') +
      (L.pick.from78 ? ' <span class="badge ref">transferred from the original 78</span>' : '') + '</p>' +
      '<div class="player-row"><button type="button" class="btn gold tall play-btn" data-action="listen-play" id="play-btn" aria-label="Play the song">▶ <span>Play the song</span></button>' +
      '<span class="play-time" id="play-time">' + (t.length ? '0:00 / ' + mmss(t.length) : '') + '</span></div>' +
      '<audio id="player" preload="none" src="' + attr(t.url) + '"></audio>' +
      '<div class="seek"><input type="range" id="seek" min="0" max="' + Math.round(t.length || 180) + '" value="0" step="1" aria-label="Move through the song"></div>' +
      (L.tracks.length > 1 ? '<div class="label">Songs on this record</div>' + choices({ label: 'Songs on this record', action: 'listen-track', value: L.trackIdx, options: L.tracks.slice(0, 6).map((x, i) => ({ v: i, label: x.title, desc: x.length ? mmss(x.length) : '' })) }) : '') +
      '<div class="row">' + (saved ? '<span class="found yes">✓ Remembered for this record</span>' : btn({ action: 'listen-keep', label: 'Yes, this is the right recording', icon: 'check', cls: 'small primary' })) +
      ((L.matches || []).length > 1 ? btn({ action: 'listen-choose', label: 'Choose a different recording', cls: 'small' }) : btn({ action: 'listen-find', label: 'Look for other recordings', cls: 'small' })) +
      btn({ action: 'open', data: { url: 'https://archive.org/details/' + encodeURIComponent(L.pick.id) }, label: 'Open on the Internet Archive', cls: 'small quiet' }) + '</div>' +
      '<p class="small muted">Played free from the Internet Archive (archive.org). Old records can crackle a little: this is how the original disc sounds.</p>' + listenLinks(r);
  }
  function refreshListen() { const b = document.getElementById('listen-body'); if (b && S.edit) { b.innerHTML = listenHtml(S.edit.rec); wirePlayer(); } }
  function wirePlayer() {
    const a = document.getElementById('player'), b = document.getElementById('play-btn'), tm = document.getElementById('play-time'), sk = document.getElementById('seek');
    if (!a || !b || a.dataset.wired) return;
    a.dataset.wired = '1';
    const label = () => { const on = !a.paused && !a.ended; b.querySelector('span').textContent = on ? 'Pause' : (a.currentTime > 0 && !a.ended ? 'Carry on playing' : 'Play the song'); b.firstChild.textContent = on ? '❚❚ ' : '▶ '; b.setAttribute('aria-label', on ? 'Pause the song' : 'Play the song'); };
    a.addEventListener('play', label); a.addEventListener('pause', label); a.addEventListener('ended', label);
    a.addEventListener('waiting', () => { if (tm) tm.textContent = 'Loading…'; });
    a.addEventListener('loadedmetadata', () => { if (sk && isFinite(a.duration)) sk.max = Math.round(a.duration); });
    a.addEventListener('timeupdate', () => { if (tm) tm.textContent = mmss(a.currentTime) + ' / ' + mmss(isFinite(a.duration) ? a.duration : Number(sk && sk.max)); if (sk && !sk.matches(':active')) sk.value = Math.round(a.currentTime); });
    a.addEventListener('error', () => { if (tm) tm.textContent = 'The song couldn’t be played. Check the internet connection.'; label(); });
    if (sk) sk.addEventListener('input', () => { try { a.currentTime = Number(sk.value); } catch (e) { /* not loaded yet */ } });
  }
  async function findListen(force) {
    const E = S.edit; if (!E) return;
    const r = E.rec;
    if (!songTitleOf(r)) { E.listen = { stage: 'none' }; refreshListen(); return; }
    E.listen = { stage: 'searching' }; refreshListen();
    userLookup();
    try {
      // a recording he chose before plays straight away
      if (r.listenId && !force) {
        const tracks = await api.listenFiles(r.listenId, songTitleOf(r));
        if (S.edit !== E) return;
        if (tracks.length) {
          const i = Math.max(0, tracks.findIndex(t => t.name === r.listenFile));
          E.listen = { stage: 'ready', pick: { id: r.listenId, title: r.listenTitle || tracks[i].title, artist: r.artist, date: '' }, tracks, trackIdx: i, matches: [] };
          refreshListen(); return;
        }
      }
      const matches = await api.findListen({ title: r.title, artist: r.artist, year: r.year });
      if (S.edit !== E) return;
      if (!matches.length) { E.listen = { stage: 'none' }; refreshListen(); return; }
      if (matches[0].score >= 88 && !force) return pickListen(matches, 0);
      E.listen = { stage: 'choose', matches }; refreshListen();
    } catch (e) { if (S.edit === E) { E.listen = { stage: 'error', msg: e.message }; refreshListen(); } }
  }
  async function pickListen(matches, i) {
    const E = S.edit; if (!E) return;
    E.listen = { stage: 'searching' }; refreshListen();
    try {
      const tracks = await api.listenFiles(matches[i].id, songTitleOf(E.rec));
      if (S.edit !== E) return;
      if (!tracks.length) { const rest = matches.filter((_, k) => k !== i); E.listen = rest.length ? { stage: 'choose', matches: rest } : { stage: 'none' }; refreshListen(); return; }
      E.listen = { stage: 'ready', pick: matches[i], tracks, trackIdx: 0, matches };
      refreshListen();
    } catch (e) { if (S.edit === E) { E.listen = { stage: 'error', msg: e.message }; refreshListen(); } }
  }
  async function keepListen() {
    const E = S.edit; if (!E || !E.listen || E.listen.stage !== 'ready') return;
    const L = E.listen, t = L.tracks[L.trackIdx];
    const upd = { listenId: L.pick.id, listenFile: t.name, listenTitle: t.title };
    Object.assign(E.rec, upd);
    const stored = byId(E.rec.id);
    if (stored) { try { await saveRec({ ...stored, ...upd }); } catch (e) { fail('That couldn’t be remembered: ' + e.message); } }
    refreshListen(); toast('Remembered. It will play straight away next time.');
  }

  // Billboard chart history from your old program, shown where he will see it.
  function chartHtml(r) {
    const n = Number(r.chartPeak);
    if (!n && !r.chart) return '';
    const parts = String(r.chart || '').split(/;\s*/).map(x => x.trim()).filter(Boolean).map(x => x.replace(/^./, c => c.toUpperCase()));
    return '<section class="chart-card" aria-labelledby="chart-h"><div class="peak" aria-hidden="true"><span>#</span>' + (n || '?') + '</div><div>' +
      '<h2 id="chart-h">' + (n ? (n === 1 ? 'A number one hit on Billboard' : 'Peaked at number ' + n + ' on Billboard') : 'Billboard chart history') + '</h2>' +
      (parts.length ? '<ul>' + parts.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') + '</div></section>';
  }
  function songsHtml(r) {
    const E = S.edit;
    let list = '';
    if (r.tracks && r.tracks.length) {
      let side = null;
      list = '<ul class="songs">' + r.tracks.map(t => {
        let h = '';
        if (t.side !== side) { side = t.side; if (side) h += '<li class="side-name" aria-hidden="true">' + esc(side) + '</li>'; }
        return h + '<li class="song"><span>' + esc((t.pos ? t.pos + '. ' : '') + t.title) + '</span><span class="len">' + esc(t.length) + '</span></li>';
      }).join('') + '</ul>';
    } else list = '<p class="muted">No songs listed yet.</p>';
    const credits = r.credits && r.credits.length ? '<div><h3>From the sleeve</h3><dl class="facts">' + r.credits.map(c => '<dt>' + esc(c.role) + '</dt><dd>' + esc(c.name) + '</dd>').join('') + '</dl></div>' : '';
    return list + credits + more('Change the song list', field({ name: 'songs', label: 'One song per line. You can start a line with its side and number, like A1, and end it with the length, like 3:12.', value: E ? E.songsText : '', multiline: true, rows: 12, placeholder: 'A1  Heartbreak Hotel  2:08' }));
  }
  function memoriesHtml(r) {
    return '<div class="fields">' + field({ name: 'memWhere', label: 'Where I got it', value: r.memWhere, placeholder: 'For example: Ray’s Records, Buffalo, 1985' }) +
      field({ name: 'memWho', label: 'Who gave it to me, or who I bought it from', value: r.memWho, placeholder: 'For example: a gift from Mom' }) +
      field({ name: 'memories', label: 'Memories', value: r.memories, placeholder: 'The first time I heard it, who I played it for…', multiline: true, rows: 8, full: true }) + '</div>';
  }

  function renderRecord() {
    const E = S.edit;
    if (!E) { go(S.from || 'collection', { force: true }); return; }
    const r = E.rec, wish = r.list === 'wish';
    const backLabel = { collection: 'Back to My Collection', wish: 'Back to the Wish List', missing: 'Back to Missing Sleeves', value: 'Back to Collection Value' }[S.from] || 'Back to My Collection';
    const chips = [r.year, r.format, [r.label, r.catno].filter(Boolean).join(' ')].filter(Boolean).map(x => '<span class="badge ref">' + esc(x) + '</span>').join('');
    view.innerHTML =
      '<div class="row no-print" style="margin-bottom:var(--s3)">' + btn({ action: 'back', label: backLabel, icon: 'back', cls: 'quiet' }) + '</div>' +
      '<div class="rec-head"><div><p class="eyebrow">' + (wish ? 'On your wish list' : 'In your collection') + '</p><h1>' + esc(r.title || 'Untitled') + '</h1><p class="by">' + esc(r.artist || '') + '</p>' +
      '<div class="chips">' + chartBadge(r) + (r.musicType ? '<span class="badge ref">' + esc(r.musicType) + '</span>' : '') + chips + (wish ? '' : sleeveBadge(r)) + checkBadge(r) + '</div></div>' +
      '<div class="row">' + btn({ action: 'speak', label: 'Read it to me', icon: 'speaker', id: 'speak-btn' }) + '</div></div>' +
      (r.importStatus === 'notFound' ? '<p class="check-note" style="margin-bottom:var(--s4)">This came from your imported list but wasn’t found online for sure. Check the title and artist below, then press “Find this record online”.</p>' : '') +
      (wish ? '<div class="banner"><span><strong>Found this record?</strong> Move it to your collection.</span>' + btn({ action: 'got-it', label: 'I got it! Move it to my collection', icon: 'check', cls: 'gold tall' }) + '</div>' : '') +
      '<div class="rec-grid"><aside class="rec-side" id="pics" aria-label="Pictures">' + picsHtml(r) + '</aside><div class="rec-main">' +
      chartHtml(r) +
      card('Listen', '<div id="listen-body" aria-live="polite">' + listenHtml(r) + '</div>', { id: 'c-listen' }) +
      (wish ? '' : card('Picture sleeve', '<div id="sleeve-body">' + sleeveHtml(r) + '</div>', { id: 'c-sleeve' }) + card('Record condition', conditionHtml(r), { id: 'c-cond' })) +
      card('Value', '<div id="value-body">' + valuationHtml(r) + '</div>', { id: 'c-value' }) +
      card('About this record', aboutFields(r) + '<div class="row">' + btn({ action: 'find-online', label: r.mbid ? 'Look it up online again' : 'Find this record online', icon: 'search' }) + '</div>' +
        '<p class="small muted">Looking it up again fills in the songs and details. Your condition, picture sleeve, value, notes and memories are kept.</p>', { id: 'c-about' }) +
      card('Songs', songsHtml(r), { id: 'c-songs' }) +
      card('My memories', memoriesHtml(r), { id: 'c-mem' }) +
      card('Notes', field({ name: 'notes', label: 'Anything else you want to remember about this record', value: r.notes, multiline: true, rows: 8, full: true }) +
        (r.oldNotes ? more('Codes from your old program', '<p class="pre">' + esc(r.oldNotes) + '</p><p class="small muted">These are the short codes ORGANIZE! Your Collection used. They are kept here just in case.</p>') : ''), { id: 'c-notes' }) +
      card('Move or remove', '<div class="row">' + (wish ? btn({ action: 'got-it', label: 'Move to my collection', icon: 'check' }) : btn({ action: 'to-wish', label: 'Move to my wish list', icon: 'heart' })) +
        btn({ action: 'delete', label: 'Remove this record', icon: 'trash', cls: 'danger' }) + '</div>' +
        '<p class="small muted">' + (r.addedAt ? 'Added ' + esc(dateText(r.addedAt)) + '. ' : '') + 'A removed record can be brought back with Undo for 30 days.</p>', { id: 'c-move' }) +
      '</div></div>' + saveBar('Save changes', 'Undo changes');
    // look for the full song straight away (records still waiting for their first look-up are left until then)
    if (!E.listen) { E.listen = { stage: 'idle' }; if (r.listenId || r.importStatus !== 'pending') setTimeout(() => { if (S.edit === E && E.listen.stage === 'idle') findListen(false); }, 300); }
    else wirePlayer();
  }
  function saveBar(saveLabel, undoLabel, extra) {
    const E = S.edit;
    return '<div class="save-bar no-print"><span id="save-state" class="state' + (E && E.dirty ? ' dirty' : '') + '" aria-live="polite">' +
      (E && E.dirty ? 'You have changes that are not saved yet.' : (E && E.isNew ? 'Nothing is saved until you press Save.' : 'All changes are saved.')) + '</span>' +
      (extra || '') + (undoLabel ? btn({ action: 'draft-undo', label: undoLabel, cls: 'tall' }) : '') + btn({ action: 'draft-save', label: saveLabel, icon: 'check', cls: 'gold tall' }) + '</div>';
  }

  async function saveDraft() {
    const E = S.edit;
    if (!E) return;
    const r = E.rec;
    for (const k of ['title', 'artist', 'year', 'label', 'catno', 'country', 'format', 'barcode', 'pressing', 'paid', 'myValue', 'sleeveValue']) if (typeof r[k] === 'string') r[k] = r[k].trim();
    if (!r.title && !r.artist) { fail('Please type at least the title or the artist, so you can find the record again.'); focusField('title'); return; }
    if (r.sleeveValue && !parseMoney(r.sleeveValue)) { fail('Your picture sleeve value should be a number, like 15 or $15. Leave it empty if you don’t want one.'); focusField('sleeveValue'); return; }
    if (r.myValue && !parseMoney(r.myValue)) { fail('Your own valuation should be a number, like 25 or $25. Leave it empty if you don’t want one.'); focusField('myValue'); return; }
    if (E.songsText.trim() !== songsToText(r.tracks).trim()) r.tracks = textToSongs(E.songsText);
    if (r.importStatus === 'pending' && r.mbid) r.importStatus = '';
    if (E.isNew) {
      const key = CI.dupKey(r);
      const dupe = S.records.find(x => CI.dupKey(x) === key);
      if (dupe) {
        const v = await modal('<h2>You may already have this one</h2><p>“' + esc(dupe.title) + '” by ' + esc(dupe.artist || 'unknown') + ' is already ' + (dupe.list === 'wish' ? 'on your wish list' : 'in your collection') +
          (dupe.addedAt ? ' (added ' + esc(dateText(dupe.addedAt)) + ')' : '') + '. Add it again as another copy?</p><div class="row">' +
          '<button class="btn primary tall" data-modal="add" data-first>Yes, add another copy</button><button class="btn tall" data-modal="open">Show me the one I have</button><button class="btn tall" data-modal="cancel">Go back</button></div>', { label: 'Possible duplicate' });
        if (v === 'open') { S.edit = null; S.add = freshAdd(); openRecord(dupe.id, { from: dupe.list === 'wish' ? 'wish' : 'collection' }); return; }
        if (v !== 'add') return;
      }
    }
    const btnEl = view.querySelector('[data-action="draft-save"]');
    if (btnEl) btnEl.disabled = true;
    try {
      const saved = await saveRec(r);
      if (E.isNew) {
        S.add = freshAdd(); S.edit = null;
        toast(saved.list === 'wish' ? 'Added to your wish list' : 'Added to your collection');
        openRecord(saved.id, { from: saved.list === 'wish' ? 'wish' : 'collection' });
      } else {
        S.edit = { rec: clone(saved), isNew: false, dirty: false, songsText: songsToText(saved.tracks), listen: E.listen };
        const y = window.scrollY; renderRecord(); updateNav(); window.scrollTo(0, y);
        toast('Your changes are saved');
      }
    } catch (e) {
      fail('Your changes could not be saved: ' + e.message + ' They are still on the screen, so you can try Save again.');
      if (btnEl && btnEl.isConnected) btnEl.disabled = false;
    }
  }
  function focusField(name) { const el = view.querySelector('[data-f="' + name + '"]'); if (el) { const d = el.closest('details'); if (d) d.open = true; el.focus(); } }

  // ---------------- read aloud (uses the voices built into Windows) ----------------
  function stopSpeaking() { try { speechSynthesis.cancel(); } catch (e) { /* none */ } setSpeakLabel(false); }
  function speak(r) {
    if (!('speechSynthesis' in window)) { fail('This computer has no reading voice installed.'); return; }
    if (speechSynthesis.speaking) { stopSpeaking(); return; }
    const v = valueInfo(r);
    const parts = [(r.title || 'This record') + (r.artist ? ', by ' + r.artist + '.' : '.'),
      r.year ? 'Released in ' + r.year + (r.label ? ' on ' + r.label : '') + '.' : (r.label ? 'On ' + r.label + '.' : ''),
      v ? (v.source === 'mine' ? 'You valued it at ' : 'It is estimated to be worth about ') + money(v.amount) + '.' : 'It has not been valued yet.',
      Number(r.chartPeak) === 1 ? 'It was a number one hit on the Billboard chart.' : Number(r.chartPeak) > 0 ? 'It peaked at number ' + Number(r.chartPeak) + ' on the Billboard chart.' : '',
      r.list !== 'wish' && r.haveCover === true ? 'You have the picture sleeve.' : '', r.list !== 'wish' && r.haveCover === false ? 'You still need a picture sleeve for this one.' : ''];
    if (r.tracks && r.tracks.length) { let side = null; parts.push('The songs are:'); for (const t of r.tracks) { if (t.side && t.side !== side) { side = t.side; parts.push(side + '.'); } parts.push(t.title + '.'); } }
    if (r.memories) parts.push('Your memories: ' + r.memories);
    if (r.notes) parts.push('Your notes say: ' + r.notes);
    const u = new SpeechSynthesisUtterance(parts.filter(Boolean).join(' '));
    u.rate = S.settings.voiceRate || 0.9; u.lang = 'en-US';
    u.onend = u.onerror = () => setSpeakLabel(false);
    speechSynthesis.speak(u); setSpeakLabel(true);
  }
  function setSpeakLabel(on) { const b = document.getElementById('speak-btn'); if (b) b.querySelector('span').textContent = on ? 'Stop reading' : 'Read it to me'; }

  // ================= Add a record: Find, Confirm, Save =================
  const ADD_STEPS = [['Find the record', 'Search or type it in'], ['Is this your record?', 'Check it is the right one'], ['Save it', 'Add the details you know']];
  const METHODS = [
    ['name', 'Search by name', 'Type the artist and title', 'search'],
    ['catno', 'Catalog number', 'The number on the label or spine', 'tag'],
    ['barcode', 'Barcode', 'Type it, or scan it with a barcode reader', 'barcode'],
    ['manual', 'Enter it myself', 'Type the details and add your own photos', 'pencil']
  ];
  function renderAdd() {
    const a = S.add;
    const wish = a.list === 'wish';
    const head = '<div class="page-head"><div><h1>' + (wish ? 'Add to my wish list' : 'Add a record') + '</h1><p class="sub">Three short steps. You can stop at any time; nothing is saved until the last step.</p></div>' +
      '<div class="view-ctl"><span class="label">This record goes in</span>' + segmented({ label: 'Where it goes', action: 'add-list', value: a.list, options: [{ v: 'collection', label: 'My collection' }, { v: 'wish', label: 'My wish list' }] }) + '</div></div>' +
      stepper(a.step, ADD_STEPS);
    if (a.step === 2) { view.innerHTML = head + confirmHtml(); return; }
    if (a.step === 3) { view.innerHTML = head + saveStepHtml(); return; }
    const m = METHODS.find(x => x[0] === a.method) || METHODS[0];
    let panel;
    if (a.method === 'manual') {
      panel = '<p class="help-a">Type in what you know, and add photos of the sleeve and the label from your computer or the webcam. Only the title or the artist is needed.</p>' +
        '<div class="row">' + btn({ action: 'add-manual', label: 'Start typing it in', icon: 'pencil', cls: 'gold tall' }) + '</div>';
    } else {
      const lab = { name: 'What record are you looking for?', catno: 'What number is printed on the label or spine?', barcode: 'What is the barcode number?' }[a.method];
      const ph = { name: 'For example: Elvis Presley Hound Dog', catno: 'For example: 47-6604', barcode: 'For example: 0 7464-35445-1 1' }[a.method];
      const hint = { name: 'The artist and the title together work best.', catno: 'Catalog numbers give the most exact match.', barcode: 'Barcodes are only on records made from about 1980 on. A barcode reader plugged into the computer types the number for you.' }[a.method];
      panel = '<form class="field" data-form="search" role="search"><label for="addq">' + esc(lab) + '</label><div class="row" style="flex-wrap:nowrap">' +
        '<div class="search big" style="flex:1">' + icon.search + '<input id="addq" type="search" value="' + attr(a.q) + '" placeholder="' + attr(ph) + '" autocomplete="off" aria-describedby="addq-hint"' + (a.method === 'barcode' ? ' inputmode="numeric"' : '') + '></div>' +
        btn({ type: 'submit', label: 'Find it', icon: 'search', cls: 'primary tall' }) + '</div><span class="hint" id="addq-hint">' + esc(hint) + ' Searching for: <strong>' + esc(typeInfo(S.settings.recordType || 'vinyl')[1]) + '</strong>. </span>' +
        '<div>' + btn({ view: 'settings', label: 'Change the kind of record', cls: 'small quiet' }) + '</div></form>';
    }
    view.innerHTML = head + '<h2 style="margin-bottom:var(--s2)">How would you like to find it?</h2>' +
      '<div class="methods" role="group" aria-label="How to find it">' + METHODS.map(x => '<button type="button" class="method" data-action="add-method" data-v="' + x[0] + '" aria-pressed="' + (a.method === x[0]) + '">' +
        '<span class="ic">' + icon[x[3]] + '</span><span class="tx"><strong>' + esc(x[1]) + '</strong><span>' + esc(x[2]) + '</span></span></button>').join('') + '</div>' +
      '<p class="small muted" style="margin:var(--s2) 0 var(--s4)">Photos can’t look a record up by themselves. To use a photo, choose “Enter it myself” and add it there.</p>' +
      card(m[1], panel, { id: 'c-method' }) +
      '<section id="add-results" aria-live="polite" style="margin-top:var(--s4)">' + resultsHtml() + '</section>';
    if (a.method !== 'manual' && a.stage === 'start') { const q = document.getElementById('addq'); if (q) q.focus(); }
  }
  function resultsHtml() {
    const a = S.add;
    const allBtn = (S.settings.recordType || 'vinyl') !== 'all' && !a.allKinds ? btn({ action: 'search-all', label: 'Search every kind of record' }) : '';
    switch (a.stage) {
      case 'searching': return loader('Searching for your record… This can take a few seconds.');
      case 'loading': return loader('Getting the details of that record…');
      case 'matches': {
        const other = a.matches[0] && a.matches[0].otherType;
        return card('Which one is yours?', (other ? '<p class="check-note">No ' + esc(typeInfo(S.settings.recordType || 'vinyl')[1].toLowerCase()) + ' were found, so here are other kinds. Check the format on each one.</p>'
          : '<p class="muted">Records were made in many versions. Pick the one whose label, year and number match yours. You’ll see it bigger on the next step.</p>') +
          '<div class="matches">' + a.matches.map(m => '<button type="button" class="match" data-action="pick-match" data-id="' + attr(m.mbid) + '">' +
            (safeUrl(m.thumb) ? '<img src="' + attr(safeUrl(m.thumb)) + '" alt="" loading="lazy" data-hide-broken>' : '<span class="ph" aria-hidden="true"></span>') +
            '<span><span class="mt">' + esc(m.title) + '</span><br><span class="ma">' + esc(m.artist) + '</span><br><span class="mm">' + esc([m.year, m.label, m.catno, m.country, m.format].filter(Boolean).join(' · ')) + '</span></span>' +
            '<span class="pick">Choose ›</span></button>').join('') + '</div>' +
          '<div class="row">' + (other ? '' : allBtn) + btn({ action: 'add-manual', label: 'None of these. I’ll type it in myself', icon: 'pencil' }) + '</div>', { id: 'c-matches' });
      }
      case 'nothing': return card('Nothing was found', '<p class="help-a">' + esc(a.msg) + '</p><div class="row">' + allBtn + btn({ action: 'add-manual', label: 'Type it in myself', icon: 'pencil' }) + '</div>', { id: 'c-none' });
      case 'error': return card('The search didn’t work', '<p class="help-a">' + esc(a.msg) + '</p><div class="row">' + btn({ action: 'search-again', label: 'Try again', icon: 'refresh', cls: 'primary' }) + btn({ action: 'add-manual', label: 'Type it in myself', icon: 'pencil' }) + '</div>', { id: 'c-err' });
      default: return '';
    }
  }
  function setStage(stage, extra) {
    Object.assign(S.add, extra || {}, { stage });
    const box = document.getElementById('add-results');
    if (!box || S.view !== 'add' || S.add.step !== 1) return;
    box.innerHTML = resultsHtml();
    if (stage !== 'start') box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const h = box.querySelector('h2'); if (h && (stage === 'matches' || stage === 'nothing' || stage === 'error')) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }
  function searchTries(t, method) {
    const compact = t.replace(/[\s-]/g, '');
    if (method === 'barcode') return [{ barcode: compact }, { catno: t }];
    if (method === 'catno') return [{ catno: t }, { text: t }];
    if (/^\d{8,14}$/.test(compact)) return [{ barcode: compact }, { catno: t }];
    const parts = t.split(/\s+[-–—]\s+/);
    return parts.length === 2 ? [{ artist: parts[0], title: parts[1] }, { text: t }] : [{ text: t }];
  }
  async function runSearch(allKinds) {
    userLookup();
    const a = S.add;
    let tries = searchTries(a.q, a.method);
    a.allKinds = !!allKinds;
    if (allKinds) tries = tries.map(t => ({ ...t, recordType: 'all' }));
    const mine = ++ticket;
    setStage('searching');
    try {
      for (const t of tries) {
        const m = await api.search(t);
        if (mine !== ticket) return;
        if (m && m.length) { setStage('matches', { matches: m }); return; }
      }
      setStage('nothing', { msg: a.method === 'name' ? 'Check the spelling, or try the number printed on the label.' : 'Check the number, or try searching by name instead.' });
    } catch (e) { if (mine === ticket) setStage('error', { msg: e.message }); }
  }
  async function pickMatch(mbid) {
    userLookup();
    const a = S.add;
    if (a.busy) return;
    a.busy = true;
    const mine = ++ticket;
    const m = a.matches.find(x => x.mbid === mbid) || {};
    setStage('loading');
    try {
      const d = await api.details(mbid);
      if (mine !== ticket || S.view !== 'add') return;
      a.pick = { ...d, thumb: m.thumb, otherType: !!m.otherType };
      a.step = 2; render(); window.scrollTo(0, 0);
    } catch (e) { if (mine === ticket) setStage('error', { msg: e.message }); }
    finally { a.busy = false; }
  }
  function confirmHtml() {
    const d = S.add.pick || {};
    const facts = [['Title', d.title], ['Artist', d.artist], ['Year', d.year], ['Label', d.label], ['Catalog number', d.catno], ['Country', d.country], ['Format', d.format],
      ['Songs', d.tracks && d.tracks.length ? plural(d.tracks.length, 'song') : '']].filter(x => x[1]);
    return '<section class="card"><div class="confirm">' + (safeUrl(d.thumb) ? '<img class="cover" src="' + attr(safeUrl(d.thumb)) + '" alt="Sleeve of ' + attr(d.title) + '" data-hide-broken>' : '<div class="cover cover-blank" aria-hidden="true"></div>') +
      '<div style="display:flex;flex-direction:column;gap:var(--s3)"><h2 class="q">Is this your record?</h2>' +
      '<dl>' + facts.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl>' +
      (d.otherType ? '<p class="check-note">This is a different kind of record from the one you usually search for. Check the format.</p>' : '') +
      '<p class="muted">Compare the label and the catalog number with your record. The same song was often pressed many times.</p>' +
      '<div class="row">' + btn({ action: 'confirm-yes', label: 'Yes, this is my record', icon: 'check', cls: 'gold tall' }) + btn({ action: 'confirm-no', label: 'No, show me the list again', icon: 'back', cls: 'tall' }) + '</div>' +
      '<div>' + btn({ action: 'add-manual', label: 'None of them are mine. I’ll type it in myself', cls: 'small quiet' }) + '</div></div></div></section>';
  }
  function startSave(rec, fromLookup) {
    S.edit = { rec, isNew: true, fromLookup, dirty: false, songsText: songsToText(rec.tracks) };
    S.add.step = 3;
    render(); window.scrollTo(0, 0);
    if (fromLookup) fillInBackground(); else focusField('title');
  }
  function fillInBackground() {
    userLookup();
    const E = S.edit;
    if (!E) return;
    const r = E.rec;
    E.pending = { cover: !!(r.mbid || S.settings.hasDiscogs), value: !!S.settings.hasDiscogs };
    refreshPics(); refreshValue();
    if (E.pending.cover) {
      api.fetchCover(r).then(c => {
        if (S.edit !== E || !c) return;
        if (c.coverFront) { r.coverFront = c.coverFront; r.frontUrl = c.frontUrl; }
        if (c.coverBack) { r.coverBack = c.coverBack; r.backUrl = c.backUrl; }
        if (c.discogsId && !r.discogsId) r.discogsId = c.discogsId;
      }).catch(() => {}).finally(() => { if (S.edit === E) { E.pending.cover = false; refreshPics(); } });
    }
    if (E.pending.value) {
      api.prices(r).then(p => { if (S.edit === E) Object.assign(r, mergePrices(r, p)); })
        .catch(e => { if (S.edit === E) fail('The value could not be checked just now: ' + e.message + ' You can update it later from the record.', { key: 'val' }); })
        .finally(() => { if (S.edit === E) { E.pending.value = false; refreshValue(); } });
    }
  }
  function saveStepHtml() {
    const E = S.edit, r = E.rec, wish = r.list === 'wish';
    return '<div class="rec-grid"><aside class="rec-side" id="pics" aria-label="Pictures">' + picsHtml(r) + '</aside><div class="rec-main">' +
      card(E.fromLookup ? 'Check the details' : 'Type in the details', '<p class="muted">' + (E.fromLookup ? 'We filled in what we found. Change anything that isn’t right.' : 'Only the title or the artist is needed. You can fill in the rest later.') + '</p>' +
        aboutFields(r, 'main') + more('More details', aboutFields(r, 'rest'), { hint: 'year, label, catalog number, pressing', open: !E.fromLookup }), { id: 'c-about' }) +
      (wish ? '' : card('Do you have the picture sleeve?', '<div id="sleeve-body">' + sleeveHtml(r) + '</div>', { id: 'c-sleeve' }) + card('What condition is the record in?', conditionHtml(r), { id: 'c-cond' })) +
      card('Value', '<div id="value-body">' + valuationHtml(r) + '</div>', { id: 'c-value' }) +
      more('My memories', memoriesHtml(r), { hint: 'optional', id: 'm-mem' }) +
      more('Songs', songsHtml(r), { hint: E.rec.tracks && E.rec.tracks.length ? plural(E.rec.tracks.length, 'song') : 'optional', id: 'm-songs' }) +
      more('Notes', field({ name: 'notes', label: 'Anything else to remember', value: r.notes, multiline: true, rows: 6, full: true }), { hint: 'optional', id: 'm-notes' }) +
      '</div></div>' + saveBar(wish ? 'Save to my wish list' : 'Save this record', '', btn({ action: 'save-back', label: 'Back', icon: 'back', cls: 'tall' }) + btn({ action: 'add-cancel', label: 'Cancel', cls: 'tall quiet' }));
  }
  function newRecord(extra) {
    return { list: S.add.list, condition: 'vgp', haveCover: null, title: '', artist: '', format: typeInfo(S.settings.recordType || 'vinyl')[2], tracks: [], credits: [], photos: [], photoUrls: [], ...extra };
  }
  function openManual() {
    const a = S.add, typed = (a.q || '').trim(), extra = {};
    if (typed) {
      const first = searchTries(typed, a.method === 'manual' ? 'name' : a.method)[0];
      if (first.barcode) extra.barcode = first.barcode; else if (first.catno) extra.catno = first.catno;
      else if (first.artist) { extra.artist = first.artist; extra.title = first.title; } else extra.title = typed;
    }
    startSave(newRecord(extra), false);
  }

  // From the record page: search with what is typed, let him pick, then fill in songs and details.
  // What he chose himself (condition, picture sleeve, notes, memories, values) is always kept.
  async function findOnline() {
    userLookup();
    const E = S.edit, r = E.rec;
    if (!r.title && !r.catno && !r.barcode) { fail('Please type the title first, then press “Find this record online” again.'); focusField('title'); return; }
    const p = modal('<h2>Looking for “' + esc(r.title || r.catno || r.barcode) + '”</h2><div id="fo-body">' + loader('Searching the music database…') + '</div>' +
      '<div class="row"><button class="btn tall" data-modal="cancel" data-first>Cancel</button></div>', { cls: 'wide', label: 'Find this record online' });
    const tries = [];
    if (r.barcode) tries.push({ barcode: r.barcode });
    if (r.catno) tries.push({ catno: r.catno });
    if (r.title && r.artist) tries.push({ artist: r.artist, title: r.title });
    if (r.title) tries.push({ text: [r.artist, r.title].filter(Boolean).join(' ') });
    let matches = [], err = '';
    try { for (const t of tries) { matches = await api.search(t); if (matches.length) break; } } catch (e) { matches = []; err = e.message; }
    const body = document.getElementById('fo-body');
    if (body) body.innerHTML = matches.length
      ? '<p class="muted" style="margin-bottom:.6rem">Pick the one that matches your label and number.</p><div class="matches">' + matches.map(m => '<button class="match" data-modal="pick:' + attr(m.mbid) + '">' +
        (safeUrl(m.thumb) ? '<img src="' + attr(safeUrl(m.thumb)) + '" alt="" loading="lazy" data-hide-broken>' : '<span class="ph" aria-hidden="true"></span>') +
        '<span><span class="mt">' + esc(m.title) + '</span><br><span class="ma">' + esc(m.artist) + '</span><br><span class="mm">' + esc([m.year, m.label, m.catno, m.country, m.format].filter(Boolean).join(' · ')) + '</span></span><span class="pick">Choose ›</span></button>').join('') + '</div>'
      : '<p>' + esc(err || 'Nothing was found. Check the spelling of the title and artist, or add the catalog number, and try again.') + '</p>';
    modalWrap.querySelectorAll('img[data-hide-broken]').forEach(i => i.addEventListener('error', () => { i.style.visibility = 'hidden'; }));
    const v = await p;
    if (!v || !v.startsWith('pick:') || S.edit !== E) return;
    toast('Getting the songs and details…');
    try {
      const d = await api.details(v.slice(5));
      if (S.edit !== E) return;
      for (const k of ['title', 'artist', 'year', 'label', 'catno', 'barcode', 'country', 'format', 'mbid', 'rgid']) if (d[k]) r[k] = d[k];
      if (d.tracks && d.tracks.length) r.tracks = d.tracks;
      if (d.credits && d.credits.length) r.credits = d.credits;
      if (d.discogsId) r.discogsId = d.discogsId;
      r.importStatus = '';
      E.songsText = songsToText(r.tracks);
      const y = window.scrollY; render(); window.scrollTo(0, y); markDirty();
      fillInBackground();
      notify('The details were filled in. Check them, then press “Save changes”.', { key: 'found' });
    } catch (e) { fail(e.message); }
  }

  // ================= update values (one record, or all of them) =================
  async function updateOneValue() {
    userLookup();
    const E = S.edit; if (!E) return;
    const r = E.rec;
    if (!r.title && !r.catno && !r.barcode) { fail('Please type the title first.'); return; }
    const b = document.getElementById('upd-val'); if (b) { b.disabled = true; b.querySelector('span').textContent = 'Checking Discogs…'; }
    try {
      const res = await api.prices(r);
      if (S.edit !== E) return;
      const merged = mergePrices(r, res);
      Object.assign(r, merged);
      if (!E.isNew) { const stored = byId(r.id); if (stored) await saveRec({ ...stored, ...merged }); }
      refreshValue();
      if (hasPrice(res && res.prices)) toast('The value is updated');
      else notify(merged.valueTriedAt ? 'No newer price was found, so the last known value is kept.' : 'No price was found on Discogs for this record.', { key: 'val' });
    } catch (e) {
      fail('The value could not be updated: ' + e.message + ' Nothing was changed.', { key: 'val' });
      refreshValue();
    }
  }
  async function runValueJob(ids) {
    if (S.valJob && !S.valJob.done) return;
    const J = S.valJob = { ids, i: 0, found: 0, none: 0, failed: 0, stop: false, done: false, started: Date.now() };
    if (S.view === 'value') renderValue();
    for (; J.i < J.ids.length; J.i++) {
      if (J.stop) break;
      const r = byId(J.ids[J.i]);
      if (!r) continue;
      J.current = [r.artist, r.title].filter(Boolean).join(' – ');
      updateJob();
      try {
        const res = await api.prices(r);
        const cur = byId(r.id) || r;
        await saveRec({ ...cur, ...mergePrices(cur, res) });
        hasPrice(res && res.prices) ? J.found++ : J.none++;
      } catch (e) {
        J.failed++;
        if (/key|internet|connect|offline/i.test(e.message)) { J.error = e.message; break; }
      }
      await new Promise(res => setTimeout(res, 300));
    }
    J.done = true; J.current = '';
    if (J.error) fail('Updating values stopped: ' + J.error + ' The values already found are saved. You can start again later.', { key: 'valjob', sticky: true });
    else notify((J.stop ? 'Stopped updating values. ' : 'Finished updating values. ') + plural(J.found, 'record') + ' got a price' + (J.none ? ', ' + J.none.toLocaleString() + ' had none on Discogs (old values kept)' : '') + '.', { key: 'valjob', sticky: true });
    render();
  }
  function updateJob() {
    const box = document.getElementById('val-job');
    const J = S.valJob;
    if (!box || !J) return;
    const pct = J.ids.length ? Math.round(J.i / J.ids.length * 100) : 100;
    const per = J.i ? (Date.now() - J.started) / J.i / 60000 : 0;
    box.innerHTML = '<h2>' + (J.done ? 'Value update finished' : 'Updating values…') + '</h2>' +
      '<div class="bar" role="progressbar" aria-label="Values checked" aria-valuemin="0" aria-valuemax="' + J.ids.length + '" aria-valuenow="' + J.i + '"><div style="width:' + pct + '%"></div></div>' +
      '<p class="run-line"><strong>' + J.i.toLocaleString() + ' of ' + J.ids.length.toLocaleString() + '</strong>' + (!J.done && per ? ' · ' + minutes(per * (J.ids.length - J.i)) + ' left' : '') + '</p>' +
      (J.current ? '<p class="run-now"><span class="disc mini" aria-hidden="true"></span>Now: ' + esc(J.current) + '</p>' : '') +
      '<p>' + plural(J.found, 'price') + ' found · ' + J.none.toLocaleString() + ' with no price (old value kept)' + (J.failed ? ' · ' + J.failed + ' could not be checked' : '') + '</p>' +
      (!J.done ? '<div class="row">' + btn({ action: 'val-stop', label: 'Stop for now', cls: 'tall' }) + '</div><p class="muted">You can keep using the app while this runs. Discogs allows about one look-up a second, so large collections take a while.</p>' : '');
  }

  // ================= Collection Value =================
  function renderValue() {
    const col = collection();
    const valued = col.filter(r => amountFor(r) != null);
    const total = valued.reduce((t, r) => t + amountFor(r), 0);
    const mineRs = valued.filter(r => valueInfo(r).source === 'mine');
    const mineTotal = mineRs.reduce((t, r) => t + amountFor(r), 0);
    const paidRs = col.filter(r => parseMoney(r.paid));
    const paidTotal = paidRs.reduce((t, r) => t + parseMoney(r.paid), 0);
    const pct = col.length ? Math.round(valued.length / col.length * 100) : 0;
    // online estimates, kept apart from his own values
    const onl = col.map(r => [r, onlineInfo(r)]).filter(x => x[1]);
    const onlTotal = onl.reduce((t, x) => t + x[1].record.amount, 0);
    const withSleeve = col.filter(r => r.haveCover === true);
    const sIncluded = withSleeve.filter(r => { const o = onlineInfo(r); return o && o.sleeve === 'included'; }).length;
    const sMissing = withSleeve.length - sIncluded;
    const sMissingOwn = withSleeve.filter(r => { const o = onlineInfo(r); return !(o && o.sleeve === 'included') && sleeveValueOf(r); }).length;
    const top = sortRecords(valued.slice(), 'value').slice(0, 10);
    const none = col.filter(r => amountFor(r) == null);
    const checked = col.filter(r => r.prices && r.prices.checkedAt);
    const oldest = checked.length ? checked.reduce((a, r) => (r.prices.checkedAt < a ? r.prices.checkedAt : a), checked[0].prices.checkedAt) : '';
    const J = S.valJob;
    let html = '<div class="page-head"><div><h1>Collection Value</h1><p class="sub">Prepared ' + esc(dateText(new Date().toISOString())) + '</p></div><div class="row no-print">' +
      btn({ action: 'print-list', data: { v: 'value' }, label: 'Print the value list', icon: 'print', cls: 'tall' }) + btn({ action: 'csv', label: 'Save as a spreadsheet', icon: 'sheet', cls: 'tall' }) + '</div></div>' +
      '<div class="stats"><div class="stat feature"><div class="n">' + (valued.length ? esc(money(total)) : 'Not yet valued') + '</div><div class="l">Total estimated value</div></div>' +
      '<div class="stat"><div class="n">' + valued.length.toLocaleString() + ' of ' + col.length.toLocaleString() + '</div><div class="l">records have a value (' + pct + '%)</div><div class="coverage" aria-hidden="true"><div style="width:' + pct + '%"></div></div></div>' +
      '<div class="stat"><div class="n">' + esc(money(mineTotal) || '$0') + '</div><div class="l">your listed values (' + plural(mineRs.length, 'record') + ')</div></div>' +
      '<div class="stat"><div class="n">' + esc(money(total - mineTotal) || '$0') + '</div><div class="l">counted from online estimates, for records without your own value (' + plural(valued.length - mineRs.length, 'record') + ')</div></div>' +
      '<div class="stat"><div class="n">' + esc(onl.length ? money(onlTotal) : 'None yet') + '</div><div class="l">online estimates for all records that have one (' + plural(onl.length, 'record') + '), shown for comparison only</div></div>' +
      (paidRs.length ? '<div class="stat"><div class="n">' + esc(money(paidTotal)) + '</div><div class="l">what you paid (' + plural(paidRs.length, 'record') + ' with a price)</div></div>' : '') + '</div>' +
      '<p class="muted" style="margin-bottom:var(--s4)">The total only counts records that have a value. ' + plural(none.length, 'record') + (none.length === 1 ? ' is' : ' are') + ' not valued yet, so the real value of the collection is higher. ' +
      'Values are estimates to guide you, not guaranteed selling prices.</p>';
    const job = J ? '<section class="panel wide-panel" id="val-job" aria-live="polite"></section>' : '';
    const noKey = !S.settings.hasDiscogs;
    const missingIds = none.map(r => r.id);
    const allIds = sortRecords(col.slice(), 'artist').sort((a, b) => String((a.prices && a.prices.checkedAt) || '').localeCompare(String((b.prices && b.prices.checkedAt) || ''))).map(r => r.id);
    html += job + card('Update the values', noKey ? '<p>Values come from Discogs, the biggest record marketplace. Add the free Discogs key in Settings first.</p><div class="row">' + btn({ view: 'settings', label: 'Open Settings', icon: 'gear', cls: 'primary' }) + '</div>'
      : '<p>Each record is looked up on Discogs. Your own values are never changed, and if a record has no new price, its last known value is kept.' + (oldest ? ' The oldest price was checked ' + esc(ago(oldest)) + '.' : '') + '</p>' +
      '<div class="row">' + btn({ action: 'val-run', data: { v: 'missing' }, label: 'Value the ' + plural(missingIds.length, 'record') + ' with no value', icon: 'refresh', cls: 'primary tall', disabled: !missingIds.length || (J && !J.done) }) +
      btn({ action: 'val-run', data: { v: 'all' }, label: 'Update every record, oldest first', icon: 'refresh', cls: 'tall', disabled: J && !J.done }) + '</div>' +
      '<p class="small muted">Valuing the records with no value takes ' + minutes(missingIds.length * 4 / 60) + '. You can stop at any time and carry on another day.</p>', { id: 'c-upd' });
    if (withSleeve.length) html += '<div style="height:var(--s4)"></div>' + card('Picture sleeves',
      '<p>' + plural(withSleeve.length, 'record') + ' have their picture sleeve. For <strong>' + sIncluded.toLocaleString() + '</strong>, the online price includes the sleeve (Discogs lists the record with it).</p>' +
      (sMissing ? '<p class="check-note">For ' + plural(sMissing, 'record') + ', no online price was found for the picture sleeve. Online prices for those are for the record alone. ' +
        (sMissingOwn ? sMissingOwn.toLocaleString() + ' of them have a picture sleeve value from you or your old program, which is added to the online record price when there is no listed value. ' : '') +
        'There is no reliable free source that prices picture sleeves on their own, so for the rest, a value you type on the record is the best guide.</p>' +
        '<div class="row">' + btn({ action: 'show-sleevenoprice', label: 'Show the picture sleeves with no online price', icon: 'search' }) + '</div>' : ''), { id: 'c-sleeves' }) +
      '<div style="height:var(--s4)"></div>' + card('Most valuable records', top.length ? '<div class="toplist">' + top.map((r, i) => '<button type="button" data-action="open-rec-from-value" data-id="' + attr(r.id) + '"><span class="rank">' + (i + 1) + '</span>' + coverImg(r, 'cover') +
      '<span><strong>' + esc(r.title) + '</strong><br><span class="muted">' + esc([r.artist, r.year].filter(Boolean).join(' · ')) + '</span></span><span class="money"><strong>' + esc(money(amountFor(r))) + '</strong><br><span class="small muted">' + (valueInfo(r).source === 'mine' ? 'your value' : 'estimate') + '</span></span></button>').join('') + '</div>' : '<p class="muted">No records have a value yet.</p>', { id: 'c-top' });
    if (none.length) html += '<div style="height:var(--s4)"></div>' + card('Not yet valued', '<p>' + plural(none.length, 'record') + (none.length === 1 ? ' has' : ' have') + ' no value yet. You can value them all with the button above, or type your own value on any record.</p><div class="row">' +
      btn({ action: 'show-novalue', label: 'Show the records with no value', icon: 'search' }) + '</div>', { id: 'c-none' });
    view.innerHTML = html;
    updateJob();
  }

  // ================= printable lists =================
  function renderPrint() {
    const kind = S.printKind;
    const date = dateText(new Date().toISOString());
    const rs = sortRecords((kind === 'wish' ? wishes() : kind === 'missing' ? collection().filter(r => r.haveCover === false) : collection()).slice(), 'artist');
    const titles = { collection: 'Record collection inventory', value: 'Record collection value list', missing: 'Picture sleeves still needed', wish: 'Wish list' };
    const valued = rs.filter(r => amountFor(r) != null);
    const total = valued.reduce((t, r) => t + amountFor(r), 0);
    const lab = r => esc([r.label, r.catno].filter(Boolean).join(' '));
    let head, row, foot = '';
    if (kind === 'missing') {
      head = '<th>Artist</th><th>Title</th><th>Year</th><th>Label and number</th><th>Found it</th>';
      row = r => '<td data-l="Artist">' + esc(r.artist) + '</td><td data-l="Title">' + esc(r.title) + '</td><td data-l="Year">' + esc(r.year) + '</td><td data-l="Label">' + lab(r) + '</td><td aria-label="Box to tick on paper">☐</td>';
    } else if (kind === 'wish') {
      head = '<th>Artist</th><th>Title</th><th>Year</th><th>Label and number</th><th class="num">Estimated value</th>';
      row = r => '<td data-l="Artist">' + esc(r.artist) + '</td><td data-l="Title">' + esc(r.title) + '</td><td data-l="Year">' + esc(r.year) + '</td><td data-l="Label">' + lab(r) + '</td><td class="num" data-l="Value">' + esc(amountFor(r) != null ? money(amountFor(r)) : 'Not yet valued') + '</td>';
    } else {
      head = '<th>Artist</th><th>Title</th><th>Year</th><th>Label and number</th><th>Condition</th><th>Picture sleeve</th><th class="num">Value</th>';
      row = r => '<td data-l="Artist">' + esc(r.artist) + '</td><td data-l="Title">' + esc(r.title) + (Number(r.chartPeak) ? ' <span class="small muted">(Billboard #' + Number(r.chartPeak) + ')</span>' : '') + '</td><td data-l="Year">' + esc(r.year) + '</td><td data-l="Label">' + lab(r) + '</td><td data-l="Condition">' + esc(condLabel(r.condition)) + '</td>' +
        '<td data-l="Picture sleeve">' + (r.haveCover === true ? 'Have it' : r.haveCover === false ? 'Needed' : 'Not marked') + '</td><td class="num" data-l="Value">' + esc(amountFor(r) != null ? money(amountFor(r)) + (valueInfo(r).source === 'mine' ? '' : ' (est.)') : 'Not yet valued') + '</td>';
      foot = '<tfoot><tr><td colspan="6">Total of ' + plural(valued.length, 'valued record') + ' (' + (rs.length - valued.length).toLocaleString() + ' not yet valued)</td><td class="num">' + esc(money(total) || '$0') + '</td></tr></tfoot>';
    }
    view.innerHTML = '<div class="row no-print" style="margin-bottom:var(--s4)">' + btn({ action: 'print-back', label: 'Back', icon: 'back', cls: 'quiet tall' }) +
      btn({ action: 'print', label: 'Print', icon: 'print', cls: 'primary tall' }) + btn({ action: 'pdf', data: { name: titles[kind] }, label: 'Save as a PDF', cls: 'tall' }) + '</div>' +
      '<div class="page-head"><div><h1>' + esc(titles[kind]) + '</h1><p class="sub">Killion’s Record Shelf · ' + esc(date) + ' · ' + plural(rs.length, 'record') + (kind === 'collection' || kind === 'value' ? ' · estimated value ' + esc(money(total) || '$0') : '') + '</p></div></div>' +
      (rs.length ? '<table class="report-table stack"><thead><tr>' + head + '</tr></thead><tbody>' + rs.map(r => '<tr>' + row(r) + '</tr>').join('') + '</tbody>' + foot + '</table>' : '<p class="muted">Nothing on this list.</p>') +
      (kind !== 'missing' ? '<p class="muted small" style="margin-top:var(--s3)">Values marked “est.” are Discogs estimates; the others are your own values. They are a guide, not an appraisal.</p>' : '');
  }
  function csv() {
    const cell = v => { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['Artist', 'Title', 'Year', 'Label', 'Catalog number', 'Barcode', 'Country', 'Format', 'Pressing', 'List', 'Condition', 'Have picture sleeve', 'Sleeve condition',
      'Value counted (USD)', 'Value source', 'My own value', 'My picture sleeve value', 'Old program value', 'Online record estimate', 'Online price includes picture sleeve', 'Value checked', 'What I paid', 'Billboard peak', 'Billboard chart history', 'Type of music', 'Where I got it', 'Who from', 'Memories', 'Notes', 'Added'];
    const rows = S.records.map(r => { const v = valueInfo(r), m = market(r); return [r.artist, r.title, r.year, r.label, r.catno, r.barcode, r.country, r.format, r.pressing,
      r.list === 'wish' ? 'Wish list' : 'My collection', condLabel(r.condition), r.haveCover === true ? 'Yes' : r.haveCover === false ? 'No' : '',
      r.sleeveCondition ? condLabel(r.sleeveCondition) : '', v ? v.amount : '', v ? (v.source === 'mine' ? 'My value' : v.withSleeve ? 'Discogs record + my sleeve value' : 'Discogs') : 'Not yet valued', parseMoney(r.myValue) || '', parseMoney(r.sleeveValue) || '', r.oldValue || '', m ? m.amount : '',
      (() => { const o = onlineInfo(r); return !o ? '' : o.sleeve === 'included' ? 'Yes' : o.sleeve === 'notFound' ? 'No, record only' : o.sleeve === 'notHave' ? 'No sleeve' : ''; })(),
      r.prices && r.prices.checkedAt ? dateText(r.prices.checkedAt) : '', r.paid, r.chartPeak, r.chart, r.musicType, r.memWhere, r.memWho, r.memories, r.notes, dateText(r.addedAt)]; });
    return [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
  }

  // ================= Import Records (CSV) =================
  const csvPick = document.createElement('input');
  csvPick.type = 'file'; csvPick.accept = '.csv,.tsv,.txt,text/csv'; csvPick.hidden = true;
  document.body.appendChild(csvPick);
  csvPick.addEventListener('change', () => { const f = csvPick.files && csvPick.files[0]; if (f) loadCsvFile(f); });
  async function loadCsvFile(file) {
    if (!/\.(csv|tsv|txt)$/i.test(file.name) && !/csv|text/.test(file.type)) { fail('Please choose a CSV file. In Excel use File › Save As › CSV.'); return; }
    try {
      const rows = CI.parseCSV(CI.decode(await file.arrayBuffer()));
      if (!rows.length) { fail('That file looks empty.'); return; }
      const d = CI.detectColumns(rows);
      Object.assign(S.imp, { stage: 'map', fileName: file.name, rows, hasHeader: d.hasHeader, map: d.map, values: !!S.settings.hasDiscogs });
      go('import');
    } catch (e) { fail('That file could not be read: ' + e.message); }
  }
  const impRows = () => (S.imp.hasHeader ? S.imp.rows.slice(1) : S.imp.rows);
  const impRecords = () => impRows().map(r => CI.rowToRecord(r, S.imp.map, { list: S.imp.list })).filter(r => r.title || r.artist);
  const pendingIds = () => S.records.filter(r => r.importStatus === 'pending').map(r => r.id);
  const minutes = n => n < 1.5 ? 'about a minute' : n < 90 ? 'about ' + Math.round(n) + ' minutes' : 'about ' + Math.round(n / 60) + ' hours';
  function renderImport() {
    const I = S.imp;
    const head = '<div class="page-head"><div><h1>Import Records</h1><p class="sub">Already have your records in a spreadsheet? Bring them all in at once, and each one is looked up for its songs, sleeve pictures and value.</p></div></div>';
    if (I.stage === 'map') { view.innerHTML = head + importMapHtml(); return; }
    view.innerHTML = head + '<div class="banner bg-banner" hidden></div>' +
      '<div class="add-wrap"><section class="add-left"><div class="step"><div class="step-num" aria-hidden="true">1</div><h2>Choose the file</h2></div>' +
      '<div class="drop" data-drop="csv"><div class="sheet-art bob" aria-hidden="true"></div><div class="drop-title">Drag the list file here</div><div class="muted">or</div>' +
      btn({ action: 'imp-choose', label: 'Choose the file on my computer', icon: 'folder', cls: 'primary tall' }) + '</div></section>' +
      '<section class="add-right"><h2>How to make the file</h2>' +
      '<ol class="steps-list"><li>Open the list in Excel or Google Sheets.</li><li>Put one record on each row.</li><li>In Excel: <strong>File › Save As</strong> and choose <strong>CSV</strong>. In Google Sheets: <strong>File › Download › CSV</strong>.</li></ol>' +
      '<p>Helpful columns (any you have; the names don’t need to match exactly): artist, title, year, label, catalog number, condition, picture sleeve, value.</p>' +
      '<p class="muted">A collection exported from Discogs works too. Barcodes and catalog numbers give the best matches.</p></section></div>';
  }
  function importMapHtml() {
    const I = S.imp, rows = I.rows, recs = impRecords();
    const headRow = rows[0] || [], sample = I.hasHeader ? rows[1] || [] : rows[0] || [];
    const colName = i => (I.hasHeader && headRow[i] ? '“' + headRow[i] + '”' : 'Column ' + (i + 1)) + (sample[i] ? ' (e.g. ' + String(sample[i]).slice(0, 24) + ')' : '');
    const ncols = Math.max(...rows.slice(0, 20).map(r => r.length));
    const selects = CI.FIELDS.map(f => '<div class="field"><label for="map-' + f.key + '">' + esc(f.label) + '</label><select id="map-' + f.key + '" class="input" data-map="' + f.key + '">' +
      '<option value="-1">Not in my file</option>' + Array.from({ length: ncols }, (_, i) => '<option value="' + i + '"' + (I.map[f.key] === i ? ' selected' : '') + '>' + esc(colName(i)) + '</option>').join('') + '</select></div>').join('');
    const sleeveTxt = v => v === true ? 'Have it' : v === false ? 'Need one' : 'Not marked';
    const perRec = I.values && S.settings.hasDiscogs ? 9 : 4;
    return '<section class="panel wide-panel"><h2>We found ' + plural(recs.length, 'record') + ' in “' + esc(I.fileName) + '”</h2>' +
      (recs.length ? '' : '<p class="check-note">No records yet: tell us which column has the title or the artist below.</p>') +
      '<label class="check"><input type="checkbox" id="imp-header"' + (I.hasHeader ? ' checked' : '') + '> The first row has the column names</label>' +
      '<h3>Check which column is which</h3><p class="muted">We guessed from the column names. Change any that are wrong.</p><div class="map-grid">' + selects + '</div></section>' +
      '<section class="panel wide-panel"><h2>The first few, as they will come in</h2><table class="report-table stack"><thead><tr><th>Artist</th><th>Title</th><th>Year</th><th>Label</th><th>Catalog #</th><th>Condition</th><th>Picture sleeve</th></tr></thead><tbody>' +
      recs.slice(0, 6).map(r => '<tr><td data-l="Artist">' + esc(r.artist) + '</td><td data-l="Title">' + esc(r.title) + '</td><td data-l="Year">' + esc(r.year) + '</td><td data-l="Label">' + esc(r.label) + '</td><td data-l="Catalog #">' + esc(r.catno) + '</td><td data-l="Condition">' + esc(condLabel(r.condition)) + '</td><td data-l="Picture sleeve">' + sleeveTxt(r.haveCover) + '</td></tr>').join('') +
      '</tbody></table></section>' +
      '<section class="panel wide-panel"><h2>Before we start</h2><div class="label">Put them in</div>' +
      choices({ label: 'Put them in', action: 'imp-list', value: I.list, cols: 2, options: [{ v: 'collection', label: 'My collection' }, { v: 'wish', label: 'My wish list' }] }) +
      '<label class="check"><input type="checkbox" id="imp-values"' + (I.values && S.settings.hasDiscogs ? ' checked' : '') + (S.settings.hasDiscogs ? '' : ' disabled') + '> Look up the value of each record too' + (S.settings.hasDiscogs ? '' : ' <span class="muted">(add your Discogs key in Settings first)</span>') + '</label>' +
      '<label class="check"><input type="checkbox" id="imp-dupes"' + (I.skipDupes ? ' checked' : '') + '> Skip records that are already on the shelf</label>' +
      '<label class="check"><input type="checkbox" id="imp-now"' + (I.lookupNow ? ' checked' : '') + '> Look them up online in the background, one at a time (songs and sleeve pictures)</label>' +
      '<p class="muted">All the records are on the shelf straight away. ' + (I.lookupNow ? 'Looking up ' + plural(recs.length, 'record') + ' takes ' + minutes(recs.length * perRec / 60) + ' in all. It carries on quietly while the program is open, waits whenever you are looking something up yourself, and picks up where it left off the next time.'
        : 'You can look them up later with “Look them up now”.') + '</p>' +
      '<div class="row">' + btn({ action: 'imp-start', label: 'Import ' + plural(recs.length, 'record'), icon: 'check', cls: 'gold tall', disabled: !recs.length }) +
      btn({ action: 'imp-reset', label: 'Choose a different file', cls: 'tall' }) + '</div></section>';
  }
  async function startImport() {
    const I = S.imp;
    let recs = impRecords(), skipped = 0;
    if (I.skipDupes) {
      const onShelf = new Set(S.records.map(CI.dupKey));
      recs = recs.filter(r => { if (onShelf.has(CI.dupKey(r))) { skipped++; return false; } return true; });
    }
    if (!recs.length) { fail(skipped ? 'All of those are already on the shelf.' : 'There are no records to import.'); return; }
    try {
      const saved = await api.addMany(recs);
      const d = await api.load(); S.records = d.records || S.records;
      notify('Imported ' + plural(saved.length, 'record') + (skipped ? ' (' + skipped.toLocaleString() + (skipped === 1 ? ' was' : ' were') + ' already on the shelf)' : '') + '.' +
        (I.lookupNow ? ' They are being looked up online in the background, one at a time. You can keep using the program, or close it and it carries on next time.' : ''), { key: 'imp', sticky: true });
      const list = I.list, now = I.lookupNow;
      S.imp = freshImp();
      if (now) startBackground(true);
      go(list === 'wish' ? 'wish' : 'collection');
    } catch (e) { fail('The import didn’t work: ' + e.message); }
  }

  // ---------- looking records up in the background, one at a time ----------
  // It gives way whenever he is adding a record or looking something up himself, and never stops for good
  // on an error: it waits (longer each time) and tries again, so nothing is lost and nothing piles up.
  const BG = { running: false, paused: false, manual: false, found: 0, notFound: 0, current: '', tries: new Map(), skip: new Set(), fails: 0, waitUntil: 0, lastUser: 0, error: '' };
  const sleep = ms => new Promise(res => setTimeout(res, ms));
  const lookupOn = () => S.settings.autoLookup !== false || BG.manual;
  const coversOn = () => S.settings.autoCovers !== false || BG.manual;
  const bgAllowed = () => !BG.paused && (lookupOn() || coversOn());
  const userLookup = () => { BG.lastUser = Date.now(); };
  const editing = r => S.edit && S.edit.rec.id === r.id;
  // A record that can have its sleeve pictures found: none found yet, and something exact to go on
  // (a match in the music database, or with the Discogs key a catalog number, barcode or Discogs number),
  // so a record never gets the wrong picture. Records tried without luck are tried again after a month.
  const MONTH = 30 * 86400000;
  const needsCover = r => !r.coverFront && r.importStatus !== 'pending' && !BG.skip.has(r.id) && !editing(r) &&
    (r.mbid || (S.settings.hasDiscogs && (r.discogsId || r.catno || r.barcode))) && (!r.coverTriedAt || Date.now() - Date.parse(r.coverTriedAt) > MONTH);
  const pendingLeft = () => S.records.filter(r => r.importStatus === 'pending').length;
  const coversLeft = () => S.records.filter(needsCover).length;
  function bgNext() {
    if (lookupOn()) { const r = S.records.find(x => x.importStatus === 'pending' && !BG.skip.has(x.id) && !editing(x)); if (r) return { rec: r, kind: 'lookup' }; }
    if (coversOn()) { const r = S.records.find(needsCover); if (r) return { rec: r, kind: 'cover' }; }
    return null;
  }
  // Second job: sleeve pictures for records that have none. They go behind his own photos, never in place of them.
  async function addCover(rec) {
    const c = await api.fetchCover(rec);
    const cur = byId(rec.id) || rec;
    const upd = { coverTriedAt: new Date().toISOString() };
    if (c && c.coverFront && !cur.coverFront) upd.coverFront = c.coverFront;
    if (c && c.coverBack && !cur.coverBack) upd.coverBack = c.coverBack;
    if (c && c.discogsId && !cur.discogsId) upd.discogsId = c.discogsId;
    await saveRec({ ...cur, ...upd });
    return !!upd.coverFront;
  }
  function startBackground(manual) {
    BG.paused = false;
    if (manual) BG.manual = true;
    BG.waitUntil = 0; BG.fails = 0; BG.skip.clear(); BG.tries.clear();
    bgStatus();
    bgLoop();
  }
  async function bgLoop() {
    if (BG.running) return;
    BG.running = true;
    try {
      while (bgAllowed()) {
        // give way to him first
        while (bgAllowed() && (S.view === 'add' || Date.now() - BG.lastUser < 8000 || (S.valJob && !S.valJob.done) || Date.now() < BG.waitUntil)) { bgStatus(); await sleep(1500); }
        if (!bgAllowed()) break;
        const next = bgNext();
        if (!next) break;
        const rec = next.rec;
        BG.kind = next.kind;
        BG.current = [rec.artist, rec.title].filter(Boolean).join(' – ');
        bgStatus();
        try {
          const ok = next.kind === 'cover' ? await addCover(rec) : await lookupImported(rec, !!S.settings.hasDiscogs && S.settings.autoValues !== false);
          ok ? BG.found++ : BG.notFound++;
          BG.fails = 0; BG.error = '';
        } catch (e) {
          BG.error = e.message;
          const t = (BG.tries.get(rec.id) || 0) + 1;
          BG.tries.set(rec.id, t);
          if (/busy|internet|reach|took too long|slow down/i.test(e.message)) {
            // the site asked us to slow down, or the connection dropped: everything waits a while, longer each time
            BG.fails++;
            if (t >= 3) BG.skip.add(rec.id); // leave this one until the program is opened again
            BG.waitUntil = Date.now() + Math.min(10 * 60000, 30000 * Math.pow(2, BG.fails - 1));
          } else if (t >= 2) {
            // a problem with just this record: keep what the list said, mark it to check, and carry on
            if (next.kind === 'lookup') { const cur = byId(rec.id) || rec; try { await saveRec({ ...cur, importStatus: 'notFound' }); } catch (x) { BG.skip.add(rec.id); } }
            else BG.skip.add(rec.id);
          }
        }
        BG.current = '';
        bgStatus();
        await sleep(1200);
      }
    } finally {
      BG.running = false;
      if (!bgNext()) BG.manual = false;
      BG.kind = '';
      bgStatus();
    }
  }
  function bgBannerHtml() {
    const pend = lookupOn() ? pendingLeft() : 0, cov = coversOn() ? coversLeft() : 0;
    const left = pend || cov;
    if (!left) return '';
    const what = pend ? 'Looking up records in the background, one at a time:' : 'Adding sleeve pictures found online, one record at a time:';
    const waiting = BG.running && Date.now() < BG.waitUntil;
    let text, button;
    if (BG.running && !BG.paused) {
      text = waiting ? (BG.fails < 3 ? '<strong>' + what + '</strong> ' + plural(left, 'record') + ' left. Pausing for a moment, because ' + (/internet|reach/i.test(BG.error) ? 'the internet connection dropped.' : 'the site asked us to slow down.')
          : 'The record websites aren’t answering well right now (' + esc(BG.error) + '), so the look-ups will try again at ' + new Date(BG.waitUntil).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + '. ' + plural(left, 'record') + ' left. Nothing is lost.')
        : '<strong>' + what + '</strong> ' + plural(left, 'record') + ' left.' + (BG.current ? ' Now: ' + esc(BG.current) : (S.view === 'add' || Date.now() - BG.lastUser < 8000 ? ' (waiting while you look something up)' : ''));
      button = btn({ action: 'bg-pause', label: 'Pause', cls: 'small' });
    } else {
      text = '<strong>' + plural(left, 'record') + '</strong> ' + (pend ? (left === 1 ? 'hasn’t' : 'haven’t') + ' been looked up online yet.' : (left === 1 ? 'has' : 'have') + ' no sleeve picture yet.') + (BG.paused ? ' Looking up is paused.' : '');
      button = btn({ action: 'bg-start', label: 'Look them up now', icon: 'refresh', cls: 'gold small' });
    }
    return '<span class="disc mini' + (BG.running && !waiting ? '' : ' still') + '" aria-hidden="true"></span><span class="grow">' + text + '</span>' + button;
  }
  function bgStatus() {
    document.querySelectorAll('.bg-banner').forEach(el => { const h = bgBannerHtml(); el.hidden = !h; if (el.innerHTML !== h) el.innerHTML = h; });
  }

  // One record: find it online, then fill in what's missing. What he typed or chose himself (condition, picture sleeve,
  // notes, memories, values, his photos) is never replaced. Online pictures only fill empty spaces.
  async function lookupImported(rec, withValues) {
    const r = { ...rec }, tries = [];
    if (r.barcode && r.barcode.length >= 8) tries.push({ barcode: r.barcode });
    if (r.catno) tries.push({ catno: r.catno });
    if (r.title && r.artist) tries.push({ artist: r.artist, title: r.title });
    if (r.title) tries.push({ text: [r.artist, r.title].filter(Boolean).join(' ') });
    const upd = {};
    let best = null;
    for (const t of tries) { const cands = (await api.search(t)).filter(c => !c.otherType); best = CI.pickBest(r, cands); if (best) break; }
    if (best) {
      const d = await api.details(best.match.mbid);
      for (const k of ['year', 'label', 'catno', 'barcode', 'country', 'format', 'title', 'artist']) if (!r[k] && d[k]) upd[k] = d[k];
      upd.mbid = d.mbid; upd.rgid = d.rgid;
      if (d.tracks && d.tracks.length && !(r.tracks && r.tracks.length)) upd.tracks = d.tracks;
      if (d.credits && d.credits.length && !(r.credits && r.credits.length)) upd.credits = d.credits;
      if (!r.discogsId && d.discogsId) upd.discogsId = d.discogsId;
    }
    // Not matched by name? Only trust Discogs if the list gave something exact, so a record never gets someone else's picture or price.
    const look = { ...r, ...upd };
    const exact = !!(best || look.discogsId || look.catno || look.barcode);
    if ((best || (exact && S.settings.hasDiscogs)) && (!r.coverFront || !r.coverBack)) {
      const c = await api.fetchCover(look).catch(() => null);
      if (c && c.coverFront && !r.coverFront) upd.coverFront = c.coverFront;
      if (c && c.coverBack && !r.coverBack) upd.coverBack = c.coverBack;
      if (c && c.discogsId && !look.discogsId) upd.discogsId = c.discogsId;
    }
    if (withValues && exact) {
      try { Object.assign(upd, mergePrices(look, await api.prices({ ...look, ...upd }))); }
      catch (e) { BG.valueSkipped = (BG.valueSkipped || 0) + 1; } // the value can be checked later; the songs and pictures are kept
    }
    upd.importStatus = best ? '' : 'notFound';
    const cur = byId(rec.id) || rec; // the latest copy, in case it changed meanwhile
    await saveRec({ ...cur, ...upd });
    return !!best;
  }

  // ================= Settings =================
  function renderSettings() {
    const s = S.settings, bs = s.backupStatus || {};
    const status = (on, yes, no) => '<span class="key-status ' + (on ? 'on' : 'off') + '">' + (on ? icon.check : '!') + ' ' + esc(on ? yes : no) + '</span>';
    view.innerHTML = '<div class="page-head"><div><h1>Settings</h1><p class="sub">Changes here are saved straight away.</p></div></div>' +
      '<section class="panel"><h2>Text size</h2><p>Bigger text makes everything larger, including buttons. The size is remembered.</p>' +
      choices({ label: 'Text size', action: 'text-size', value: s.textSize || 1, cols: 3, options: [{ v: 1, label: 'Standard' }, { v: 2, label: 'Large' }, { v: 3, label: 'Extra large' }] }) +
      '<p class="muted small">You can also hold Ctrl and press + or − to zoom the whole window.</p></section>' +

      '<section class="panel"><h2>What kind of records do you collect?</h2><p>Searches show this kind first, and values are looked up for this kind.</p>' +
      choices({ label: 'Kind of record', action: 'record-type', value: s.recordType || 'vinyl', cols: 2, options: RECORD_TYPES.map(([v, label]) => ({ v, label })) }) + '</section>' +

      '<section class="panel" id="lookups"><h2>Looking records up online</h2>' +
      '<p>Records brought in from a list are looked up one at a time in the background, for their songs and sleeve pictures. It waits whenever you are looking something up yourself, and carries on where it left off the next time the program opens. Your own photos, values and notes are never replaced.</p>' +
      '<div class="label">Look up imported records automatically</div>' +
      choices({ label: 'Look up imported records automatically', action: 'auto-lookup', value: s.autoLookup === false ? 'off' : 'on', cols: 2, options: [{ v: 'on', label: 'Yes, in the background' }, { v: 'off', label: 'No, only when I ask' }] }) +
      '<div class="label">Add sleeve pictures found online to records that have none</div>' +
      choices({ label: 'Add sleeve pictures automatically', action: 'auto-covers', value: s.autoCovers === false ? 'off' : 'on', cols: 2, options: [{ v: 'on', label: 'Yes, behind my own photos' }, { v: 'off', label: 'No, only when I ask' }] }) +
      '<div class="label">Also check each record’s value on Discogs</div>' +
      choices({ label: 'Also check values', action: 'auto-values', value: s.autoValues === false ? 'off' : 'on', cols: 2, options: [{ v: 'on', label: 'Yes' + (s.hasDiscogs ? '' : ' (needs the Discogs key)') }, { v: 'off', label: 'No' }] }) +
      '<div class="banner bg-banner" hidden></div></section>' +
      '<section class="panel" id="backup"><h2>Automatic backup</h2>' +
      '<p>Once a day the whole collection, with its pictures, is saved as a single backup file (a .zip). Choose a folder on <strong>this computer</strong>, so a copy is safe even if the USB stick is lost.</p>' +
      '<div>' + status(!!s.backupDir, 'Turned on', 'Not set up yet') + '</div>' +
      (s.backupDir ? '<p><strong>Backup folder:</strong> ' + esc(s.backupDir) + '</p>' : '') +
      (s.backupDir && s.backupSameDrive ? '<p class="check-note">This folder is on the same drive as the program (the USB stick). Choose a folder on the computer instead, so the backup is safe if the stick is lost.</p>' : '') +
      (bs.at ? '<p>Last backup: <strong>' + esc(dateText(bs.at)) + '</strong> (' + esc(ago(bs.at)) + '), ' + plural(bs.records || 0, 'record') + '.</p>' : '') +
      (bs.error ? '<p class="check-note">The last try didn’t work: ' + esc(bs.error) + '</p>' : '') +
      '<div class="row">' + (s.backupDir ? '' : btn({ action: 'backup-suggest', label: 'Use my Documents folder', icon: 'shield', cls: 'gold tall' })) +
      btn({ action: 'backup-choose', label: s.backupDir ? 'Choose a different folder' : 'Choose a folder', icon: 'folder', cls: 'tall' }) +
      (s.backupDir ? btn({ action: 'backup-now', label: 'Back up now', icon: 'shield', cls: 'primary tall', id: 'backup-now' }) : '') + '</div>' +
      (s.backupDir ? '<div class="field" style="max-width:24rem"><label for="backup-keep">How many backup files to keep</label><select id="backup-keep" class="input">' +
        [3, 5, 10, 20].map(n => '<option value="' + n + '"' + (Number(s.backupKeep || 5) === n ? ' selected' : '') + '>The newest ' + n + '</option>').join('') + '</select><span class="hint">Older files are deleted, so the folder doesn’t fill up.</span></div>' +
        btn({ action: 'backup-off', label: 'Turn off the automatic backup', cls: 'small quiet' }) : '') +
      '<p class="small muted">The Discogs key is never put in a backup file.</p></section>' +

      '<section class="panel"><h2>Restore from a backup</h2><p>Bring back the collection from a backup file, for example after moving to a new computer. The records on this computer are replaced, and a safety copy of them is kept first.</p>' +
      '<div class="row">' + btn({ action: 'restore-zip', label: 'Restore from a backup file (.zip)', icon: 'undo', cls: 'tall' }) + '</div>' +
      more('Daily copies kept inside the program', '<div id="auto-list">' + loader('Looking for the daily copies…') + '</div>', { id: 'm-auto' }) +
      more('Other ways to save a copy', '<div class="row">' + btn({ action: 'backup', label: 'Save a copy in a folder', cls: 'small' }) + btn({ action: 'restore', label: 'Restore a copy from a folder', cls: 'small' }) + btn({ action: 'csv', label: 'Save as a spreadsheet', cls: 'small' }) + '</div>') + '</section>' +

      '<section class="panel"><h2>Record values (Discogs)</h2><div>' + status(s.hasDiscogs, 'Turned on', 'Not set up yet') + '</div>' +
      '<p>Values come from Discogs, the biggest record marketplace. It needs a free personal key:</p>' +
      '<ol class="steps-list"><li>Make a free account at Discogs.</li><li>Open <button type="button" class="link-btn" data-action="open" data-url="https://www.discogs.com/settings/developers">Discogs › Settings › Developers</button> and press <strong>Generate new token</strong>.</li><li>Copy the token and paste it below.</li></ol>' +
      '<form data-form="discogs" class="row"><label for="dkey" class="sr-only">Discogs token</label><input id="dkey" type="password" class="input" style="flex:1 1 18rem" placeholder="' + (s.hasDiscogs ? 'Saved. Paste a new one to replace it.' : 'Paste your Discogs token here') + '" autocomplete="off">' +
      btn({ type: 'submit', label: 'Save the key', cls: 'primary' }) + (s.hasDiscogs ? btn({ action: 'clear-key', label: 'Remove the key', cls: 'quiet' }) : '') + '</form>' +
      (s.hasDiscogs ? '<div class="row">' + btn({ action: 'test-discogs', label: 'Test my Discogs key', icon: 'check' }) + '</div><div id="dtest" aria-live="polite"></div>' : '') +
      '<p class="muted">For a price that matches each record’s condition, Discogs also asks you to fill in <button type="button" class="link-btn" data-action="open" data-url="https://www.discogs.com/settings/seller">Seller Settings</button> once (you never have to sell anything). Until then, the app shows the cheapest copy for sale.</p>' +
      '<p class="small muted">' + (s.portable ? 'In the portable version the key is kept in the program’s own folder, so it moves with it.' : 'The key is kept on this computer only, locked with Windows’ own protection.') + '</p></section>' +

      '<section class="panel"><h2>Where everything is kept</h2>' + (s.portable ? '<p><strong>Portable version:</strong> the records, pictures and settings are kept in a folder next to the program, so the whole thing can be copied to another computer.</p>' : '') +
      '<p class="small muted">' + esc(s.dataDir || '') + '</p><div class="row">' + btn({ action: 'data-folder', label: 'Show the folder', icon: 'folder', cls: 'small' }) + btn({ action: 'open-log', label: 'Open the look-up log', cls: 'small' }) + '</div></section>' +
      '<p class="small muted">Killion’s Record Shelf ' + esc(S.version) + '. Record details from MusicBrainz and the Cover Art Archive; values from Discogs. Text in Atkinson Hyperlegible, made by the Braille Institute for easy reading.</p>';
    loadAutoList();
  }
  async function loadAutoList() {
    const box = document.getElementById('auto-list');
    if (!box) return;
    try {
      const list = await api.autoBackups();
      if (!document.getElementById('auto-list')) return;
      box.innerHTML = list.length ? '<p class="muted">A copy of the record list is also kept inside the program each day you use it (the last two weeks).</p><div class="list">' +
        list.map(b => '<div class="row" style="justify-content:space-between;border-bottom:1px solid var(--line);padding:.3rem 0"><span><strong>' + esc(dateText(b.date + 'T12:00:00')) + '</strong>' + (b.count != null ? ' · ' + plural(b.count, 'record') : '') + '</span>' +
          btn({ action: 'restore-auto', data: { file: b.file, date: b.date }, label: 'Restore this day', cls: 'small' }) + '</div>').join('') + '</div>' : '<p class="muted">No daily copies yet. One is made each day the program is opened.</p>';
    } catch (e) { box.innerHTML = '<p class="muted">The daily copies could not be listed: ' + esc(e.message) + '</p>'; }
  }

  // ================= Help =================
  function renderHelp() {
    const qa = [
      ['How do I add a record?', 'Press “Add a Record” at the top left. Choose how to find it (by name, catalog number or barcode), press “Find it”, and choose your record from the list. Check it on the next page and press “Yes, this is my record”. Add what you know, then press “Save this record”.'],
      ['Can it recognise a record from a photo?', 'No. Photos can’t look a record up by themselves. Choose “Enter it myself”, type the title and artist, and add your photos of the sleeve and label there. You can then press “Find this record online” on the record’s page.'],
      ['Why does it show several versions?', 'Most records were pressed many times, in different years and countries. Pick the one whose label, year and catalog number match yours. The catalog number is usually on the label and the spine.'],
      ['How do I change a record?', 'Click it to open its page. Change anything you like, then press “Save changes” at the bottom. Nothing changes until you press Save, and you are warned if you try to leave with changes not saved.'],
      ['How do I mark that I have the picture sleeve?', 'Open the record and press “Yes, I have it” or “No, I need one” under Picture sleeve, then Save. “Missing Sleeves” on the left lists every record that still needs one, and you can print it to take to a record show.'],
      ['How is the value worked out?', 'From Discogs, the biggest record marketplace. Best is its suggested price for the condition you chose. Otherwise it shows the cheapest copy for sale now. You can type your own value on any record; your own value is the one counted, and updating never changes it. Values are a guide, not an appraisal.'],
      ['What does “Not yet valued” mean?', 'No price has been found for that record yet. It isn’t counted in the total, so the real value of the collection is higher. Open “Collection Value” and press “Value the records with no value”, or type your own value on the record.'],
      ['I removed a record by mistake.', 'Press “Undo” in the message at the top of the screen. Removed records are kept for 30 days.'],
      ['How do I keep my collection safe?', 'In Settings, turn on the automatic backup and choose a folder on the computer. A backup file is saved once a day. To bring a collection back, press “Restore from a backup file”.'],
      ['Can I bring in a list I already have?', 'Yes. Save the list from Excel or Google Sheets as a CSV file, then open “Import Records”. Each record is looked up for its songs, sleeve pictures and value. Any that can’t be matched for sure are marked “Check this one”.'],
      ['The words are too small.', 'Use the Text size buttons at the bottom left: Standard, Large or Extra large. The choice is remembered.'],
      ['Can it read a record out loud?', 'Yes. Open a record and press “Read it to me”.'],
      ['Can I use the keyboard?', 'Yes. Press Tab to move between buttons and Enter to press one. Ctrl+F jumps to the search box, Ctrl+S saves the record you are on, and Escape closes a message box.']
    ];
    view.innerHTML = '<div class="page-head"><div><h1>Help</h1><p class="sub">Answers to common questions.</p></div></div><section class="panel">' +
      qa.map(([q, a]) => '<div><h2 class="help-q">' + esc(q) + '</h2><p class="help-a">' + esc(a) + '</p></div>').join('') + '</section>';
  }

  // ================= clicks =================
  const draftPick = el => el.dataset.v === 'true' ? true : el.dataset.v === 'false' ? false : el.dataset.v === 'null' ? null : el.dataset.v;
  const actions = {
    'notice-close': el => { S.notices = S.notices.filter(n => n.id !== Number(el.dataset.id)); renderNotices(); },
    'notice-act': el => { const n = S.notices.find(x => x.id === Number(el.dataset.id)); S.notices = S.notices.filter(x => x !== n); renderNotices(); if (n && n.act) return n.act(); },
    'go-view': el => go(el.dataset.v),
    'go-add': el => go('add', { list: el.dataset.list || 'collection' }),
    'sum-filter': el => { S.br.collection.filter = el.dataset.v; S.br.collection.limit = PAGE; renderBrowse(); },
    'show-more': () => { B().limit += PAGE; renderResults(); },
    'clear-search': () => { const b = B(); b.q = ''; b.filter = 'all'; b.limit = PAGE; renderBrowse(); },
    'layout': async el => { await saveSetting({ layout: el.dataset.v }); renderBrowse(); },
    'open-rec': el => {
      if (previewShown()) {
        if (B().sel === el.dataset.id) return openRecord(el.dataset.id);
        B().sel = el.dataset.id;
        view.querySelectorAll('[data-action="open-rec"]').forEach(x => { if (x.dataset.id === B().sel) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); });
        stopSpeaking(); renderPreview(); return;
      }
      openRecord(el.dataset.id);
    },
    'open-full': el => openRecord(el.dataset.id),
    'open-rec-from-value': el => openRecord(el.dataset.id, { from: 'value' }),
    'show-sleevenoprice': () => { S.br.collection = { ...freshBr(), filter: 'sleevenoprice' }; go('collection'); },
    'show-novalue': () => { S.br.collection = { ...freshBr(), filter: 'novalue' }; go('collection'); },
    'back': () => go(S.from || 'collection', { keepScroll: true }),
    'enlarge': el => viewer(el.dataset.url, el.dataset.cap),
    'photo-file': el => choosePhoto(el.dataset.side),
    'photo-cam': el => webcam(el.dataset.side),
    'pic-select': el => { if (!S.edit) return; S.edit.picSel = Number(el.dataset.i); refreshPics(); const b = document.querySelector('#pics .thumb[aria-pressed="true"]'); if (b) b.focus(); },
    'pic-main': el => {
      const E = S.edit; if (!E) return;
      const i = Number(el.dataset.i), r = E.rec;
      const [n] = r.photos.splice(i, 1); r.photos.unshift(n);
      const [u] = r.photoUrls.splice(i, 1); r.photoUrls.unshift(u);
      E.picSel = 0; markDirty(); refreshPics(); toast('That is now the main picture. Press Save to keep it.');
    },
    'online-remove': async el => {
      const E = S.edit; if (!E) return;
      if (!(await confirmBox('Remove this picture that was found online? Your own photos are not touched.', 'Yes, remove it', 'No, keep it', { danger: true, safeFirst: true }))) return;
      if (el.dataset.side === 'back') { E.rec.coverBack = ''; E.rec.backUrl = ''; } else { E.rec.coverFront = ''; E.rec.frontUrl = ''; }
      E.picSel = 0; markDirty(); refreshPics();
    },
    'photo-remove': async el => {
      const E = S.edit; if (!E) return;
      if (!(await confirmBox('Remove this photo from the record?', 'Yes, remove it', 'No, keep it', { danger: true, safeFirst: true }))) return;
      E.rec.photos = (E.rec.photos || []).filter(n => n !== el.dataset.name);
      E.rec.photoUrls = (E.rec.photoUrls || []).filter(p => p.name !== el.dataset.name);
      E.picSel = 0; markDirty(); refreshPics();
    },
    'find-cover': async el => {
      const E = S.edit; if (!E) return;
      userLookup();
      el.disabled = true; el.querySelector('span').textContent = 'Looking…';
      try {
        const c = await api.fetchCover(E.rec);
        if (S.edit !== E) return;
        if (c && (c.coverFront || c.coverBack)) {
          if (c.coverFront) { E.rec.coverFront = c.coverFront; E.rec.frontUrl = c.frontUrl; }
          if (c.coverBack && !E.rec.coverBack) { E.rec.coverBack = c.coverBack; E.rec.backUrl = c.backUrl; }
          markDirty(); toast('Picture found. Press Save to keep it.');
        } else notify('No picture could be found online. You can add your own photo.', { key: 'cover' });
      } catch (e) { fail(e.message); }
      refreshPics();
    },
    'draft-choice': el => {
      const E = S.edit; if (!E) return;
      const k = el.dataset.k, v = draftPick(el);
      E.rec[k] = k === 'sleeveCondition' && E.rec[k] === v ? '' : v;
      markDirty();
      if (k === 'haveCover') { const b = document.getElementById('sleeve-body'); if (b) b.innerHTML = sleeveHtml(E.rec); const f = b && b.querySelector('[aria-pressed="true"]'); if (f) f.focus(); }
      else el.parentElement.querySelectorAll('.choice').forEach(b => b.setAttribute('aria-pressed', String(b === el && E.rec[k] === v)));
      if (k === 'condition') { refreshValue(); const c = document.getElementById('c-cond'); if (c) c.querySelector('p.small').innerHTML = 'Standard collector grade: <strong>' + esc(condOf(v).grade) + '</strong>. The condition is used to pick the right price.'; }
    },
    'draft-save': () => saveDraft(),
    'draft-undo': async () => {
      const E = S.edit; if (!E || !E.dirty) { toast('There are no changes to undo.'); return; }
      if (!(await confirmBox('Undo the changes you made since the last save?', 'Yes, undo them', 'No, keep them', { safeFirst: true }))) return;
      openRecord(E.rec.id, { from: S.from });
    },
    'update-value': () => updateOneValue(),
    'listen-find': () => findListen(true),
    'listen-pick': el => pickListen(S.edit.listen.matches, Number(el.dataset.i)),
    'listen-none': () => { S.edit.listen = { stage: 'none' }; refreshListen(); },
    'listen-choose': () => { S.edit.listen = { stage: 'choose', matches: S.edit.listen.matches }; refreshListen(); },
    'listen-keep': () => keepListen(),
    'listen-track': el => { const L = S.edit.listen; L.trackIdx = Number(el.dataset.v); refreshListen(); const a = document.getElementById('player'); if (a) a.play().catch(() => {}); },
    'listen-play': () => { const a = document.getElementById('player'); if (!a) return; stopSpeaking(); if (a.paused || a.ended) a.play().catch(e => fail('The song couldn’t be played: ' + e.message)); else a.pause(); },
    'use-market': async () => {
      const E = S.edit; if (!E) return;
      if (!(await confirmBox('Clear your listed value and count the online estimate instead? You can type it back in at any time.', 'Yes, use the estimate', 'No, keep my value', { safeFirst: true }))) return;
      E.rec.myValue = ''; markDirty(); refreshValue();
    },
    'find-online': () => findOnline(),
    'speak': el => { const r = el.dataset.id ? byId(el.dataset.id) : S.edit && S.edit.rec; if (r) speak(r); },
    'open': el => api.openExternal(el.dataset.url),
    'got-it': async () => {
      const E = S.edit; if (!E) return;
      E.rec.list = 'collection'; E.rec.addedAt = new Date().toISOString();
      await saveDraft();
      if (S.edit && !S.edit.dirty) { S.from = 'collection'; notify('“' + (E.rec.title || 'The record') + '” is now in your collection. Mark the picture sleeve and condition below.', { key: 'gotit' }); render(); }
    },
    'to-wish': async () => {
      const E = S.edit; if (!E) return;
      if (!(await confirmBox('Move this record to your wish list?', 'Yes, move it', 'No', { safeFirst: true }))) return;
      E.rec.list = 'wish'; await saveDraft(); if (S.edit && !S.edit.dirty) { S.from = 'wish'; render(); }
    },
    'delete': async () => {
      const E = S.edit; if (!E) return;
      const r = E.rec;
      if (!(await confirmBox('Remove “' + (r.title || 'this record') + '”? You can bring it back with Undo for 30 days.', 'Yes, remove it', 'No, keep it', { danger: true, safeFirst: true }))) return;
      try {
        await api.deleteRecord(r.id);
        S.records = S.records.filter(x => x.id !== r.id);
        S.edit = null;
        notify('Removed “' + (r.title || 'the record') + '”.', { key: 'undo-' + r.id, actLabel: 'Undo', act: async () => {
          try { const back = await api.undoDelete(r.id); if (back) { S.records.unshift(back); toast('Brought back'); render(); } } catch (e) { fail('It could not be brought back: ' + e.message); }
        } });
        go(S.from === 'record' ? 'collection' : S.from, { force: true, keepScroll: true });
      } catch (e) { fail('The record could not be removed: ' + e.message); }
    },
    // add a record
    'add-list': el => { S.add.list = el.dataset.v; if (S.edit && S.edit.isNew) S.edit.rec.list = el.dataset.v; const y = window.scrollY; render(); window.scrollTo(0, y); },
    'add-method': el => { S.add.method = el.dataset.v; S.add.stage = 'start'; S.add.matches = []; ticket++; render(); },
    'pick-match': el => { view.querySelectorAll('.match').forEach(b => { b.disabled = true; }); return pickMatch(el.dataset.id); },
    'search-all': () => runSearch(true),
    'search-again': () => runSearch(S.add.allKinds),
    'confirm-yes': () => {
      const d = S.add.pick; if (!d) return;
      const { thumb, otherType, ...rest } = d;
      startSave(newRecord({ ...rest, format: d.format || typeInfo(S.settings.recordType || 'vinyl')[2] }), true);
    },
    'confirm-no': () => { S.add.step = 1; S.add.stage = 'matches'; render(); const m = document.getElementById('add-results'); if (m) m.scrollIntoView({ block: 'start' }); },
    'add-manual': () => openManual(),
    'save-back': async () => {
      if (S.edit && S.edit.dirty && !(await confirmBox('Go back? The details you typed on this page will be lost.', 'Yes, go back', 'No, stay here', { safeFirst: true }))) return;
      const fromLookup = S.edit && S.edit.fromLookup;
      ticket++; S.edit = null;
      S.add.step = fromLookup ? 2 : 1; render(); window.scrollTo(0, 0);
    },
    'add-cancel': async () => {
      if (S.edit && (S.edit.dirty || S.edit.fromLookup) && !(await confirmBox('Stop adding this record? Nothing will be saved.', 'Yes, stop', 'No, carry on', { safeFirst: true }))) return;
      ticket++; S.edit = null; S.add = freshAdd(); go('collection', { force: true });
    },
    // value page
    'val-run': async el => {
      const col = collection();
      const ids = el.dataset.v === 'missing' ? col.filter(r => amountFor(r) == null).map(r => r.id)
        : col.slice().sort((a, b) => String((a.prices && a.prices.checkedAt) || '').localeCompare(String((b.prices && b.prices.checkedAt) || ''))).map(r => r.id);
      if (!ids.length) { toast('Nothing to update.'); return; }
      if (ids.length > 200 && !(await confirmBox('This checks ' + plural(ids.length, 'record') + ' on Discogs and takes ' + minutes(ids.length * 4 / 60) + '. You can keep using the app and stop at any time. Start now?', 'Yes, start', 'Not now'))) return;
      runValueJob(ids);
    },
    'val-stop': () => { if (S.valJob) S.valJob.stop = true; toast('Stopping after this record…'); },
    // printing
    'print-list': el => { S.printKind = el.dataset.v; S.printFrom = S.view; go('print'); },
    'print-back': () => go(S.printFrom || 'collection'),
    'print': () => api.reportPrint().catch(e => fail('Printing didn’t work: ' + e.message)),
    'pdf': async el => { try { const p = await api.reportPdf(el.dataset.name); if (p) notify('Saved the PDF: ' + p, { key: 'pdf' }); } catch (e) { fail('The PDF could not be saved: ' + e.message); } },
    'csv': async () => { try { const p = await api.exportCsv(csv()); if (p) notify('Saved the spreadsheet: ' + p, { key: 'csv' }); } catch (e) { fail('The spreadsheet could not be saved: ' + e.message); } },
    // import
    'imp-choose': () => { csvPick.value = ''; csvPick.click(); },
    'imp-reset': () => { S.imp = freshImp(); renderImport(); },
    'imp-list': el => { S.imp.list = el.dataset.v; el.parentElement.querySelectorAll('.choice').forEach(b => b.setAttribute('aria-pressed', String(b === el))); },
    'imp-start': () => startImport(),
    'bg-start': () => { if (!pendingLeft() && !S.records.some(needsCover)) { toast('Nothing left to look up.'); return; } startBackground(true); toast('Looking them up, one at a time'); },
    'bg-pause': () => { BG.paused = true; BG.manual = false; bgStatus(); toast('Paused. Press “Look them up now” to carry on.'); },
    'auto-lookup': async el => { await saveSetting({ autoLookup: el.dataset.v === 'on' }); if (el.dataset.v === 'on') startBackground(false); else { BG.manual = false; bgStatus(); } renderSettings(); },
    'auto-covers': async el => { await saveSetting({ autoCovers: el.dataset.v === 'on' }); if (el.dataset.v === 'on') startBackground(false); else bgStatus(); renderSettings(); },
    'auto-values': async el => { await saveSetting({ autoValues: el.dataset.v === 'on' }); renderSettings(); },
    // settings
    'text-size': el => setTextSize(Number(el.dataset.v)),
    'record-type': async el => { await saveSetting({ recordType: el.dataset.v }); toast('Searching for ' + typeInfo(el.dataset.v)[1].toLowerCase()); renderSettings(); },
    'clear-key': async () => {
      if (!(await confirmBox('Remove the Discogs key? Values already found are kept, but no new ones can be looked up.', 'Yes, remove it', 'No, keep it', { safeFirst: true }))) return;
      await saveSetting({ discogsToken: '' }); toast('Key removed'); renderSettings();
    },
    'backup-suggest': async () => {
      try {
        const s = await api.suggestBackupDir();
        await saveSetting({ backupDir: s.dir, backupKeep: S.settings.backupKeep || 5 });
        S.settings.backupSameDrive = s.sameDrive;
        renderSettings(); await actions['backup-now']();
      } catch (e) { fail('That folder could not be used: ' + e.message); }
    },
    'backup-choose': async () => {
      try {
        const s = await api.chooseBackupDir();
        if (!s) return;
        if (s.sameDrive && !(await confirmBox('That folder is on the same drive as the program (the USB stick). If the stick is lost, the backup is lost too. Use it anyway?', 'Use it anyway', 'Choose another folder', { safeFirst: true }))) return;
        await saveSetting({ backupDir: s.dir, backupKeep: S.settings.backupKeep || 5 });
        S.settings.backupSameDrive = s.sameDrive;
        renderSettings(); await actions['backup-now']();
      } catch (e) { fail('That folder could not be used: ' + e.message); }
    },
    'backup-now': async () => {
      const b = document.getElementById('backup-now'); if (b) { b.disabled = true; b.querySelector('span').textContent = 'Backing up…'; }
      try {
        const st = await api.zipBackupNow();
        S.settings.backupStatus = st;
        S.notices = S.notices.filter(n => n.key !== 'backup'); renderNotices();
        notify('Backup saved: ' + st.file, { key: 'bk' });
      } catch (e) {
        S.settings.backupStatus = { ...(S.settings.backupStatus || {}), error: e.message };
        fail('The backup could not be saved: ' + e.message, { key: 'backup' });
      }
      if (S.view === 'settings') { const y = window.scrollY; renderSettings(); window.scrollTo(0, y); }
    },
    'backup-off': async () => {
      if (!(await confirmBox('Turn off the automatic backup? Backup files already saved are kept.', 'Yes, turn it off', 'No, keep it on', { safeFirst: true }))) return;
      await saveSetting({ backupDir: '' }); renderSettings();
    },
    'restore-zip': async () => {
      if (!(await confirmBox('Restoring replaces the records on this computer with the ones in the backup file. A safety copy of the current records is kept first. Go ahead?', 'Yes, choose the file', 'Cancel', { safeFirst: true }))) return;
      try { const n = await api.restoreZip(); if (n != null) { await load(); notify('Restored ' + plural(n, 'record') + ' from the backup file.', { key: 'restore' }); } } catch (e) { fail('The backup could not be restored: ' + e.message + ' Nothing was changed.'); }
    },
    'restore-auto': async el => {
      if (!(await confirmBox('Replace the records with the copy from ' + dateText(el.dataset.date + 'T12:00:00') + '? A safety copy of the current records is kept first.', 'Yes, restore it', 'Cancel', { safeFirst: true }))) return;
      try { const n = await api.restoreAutoBackup(el.dataset.file); await load(); notify('Restored ' + plural(n, 'record') + '.', { key: 'restore' }); } catch (e) { fail('That copy could not be restored: ' + e.message + ' Nothing was changed.'); }
    },
    'backup': async () => { try { const p = await api.backup(); if (p) notify('A copy was saved.', { key: 'bk' }); } catch (e) { fail(e.message); } },
    'restore': async () => {
      if (!(await confirmBox('Restoring replaces the records on this computer with the ones in the copy. Go ahead?', 'Yes, restore', 'Cancel', { safeFirst: true }))) return;
      try { const n = await api.restore(); if (n != null) { await load(); notify('Restored ' + plural(n, 'record') + '.', { key: 'restore' }); } } catch (e) { fail(e.message); }
    },
    'data-folder': () => api.openDataFolder(),
    'open-log': () => api.openLog(),
    'test-discogs': async el => {
      const out = document.getElementById('dtest');
      el.disabled = true; out.innerHTML = '<p class="muted">Testing…</p>';
      try {
        const t = await api.testDiscogs();
        out.innerHTML = '<p><span class="key-status on">' + icon.check + ' The key works</span>' + (t.username ? ' (Discogs account: ' + esc(t.username) + ')' : '') + '.</p>' +
          (t.conditionPrices ? '<p><span class="key-status on">' + icon.check + ' Prices by condition are turned on.</span></p>'
            : '<p><span class="key-status off">! Prices by condition are not available yet.</span> Fill in Seller Settings on Discogs (link below), then test again. Until then you’ll see the cheapest copy for sale.</p>');
      } catch (e) { out.innerHTML = '<p><span class="key-status off">! ' + esc(e.message) + '</span></p>'; }
      el.disabled = false;
    }
  };

  document.addEventListener('click', e => {
    const nav = e.target.closest('[data-view]');
    if (nav && !modalWrap.contains(nav)) {
      e.preventDefault();
      const v = nav.dataset.view;
      // The menu always opens a list showing everything, so a search or filter left on from before can't hide records.
      if (nav.closest('#nav') && S.br[v]) go(v).then(ok => { if (ok) { S.br[v] = freshBr(); renderBrowse(); } });
      else go(v);
      return;
    }
    const el = e.target.closest('[data-action]');
    if (!el || modalWrap.contains(el) || el.disabled) return;
    e.preventDefault();
    const fn = actions[el.dataset.action];
    if (fn) Promise.resolve(fn(el)).catch(err => fail(err.message));
  });
  document.addEventListener('submit', async e => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    if (form.dataset.form === 'search') {
      const t = form.querySelector('input').value.trim();
      S.add.q = t;
      if (!t) { fail('Please type what you are looking for first.', { key: 'empty' }); form.querySelector('input').focus(); return; }
      S.notices = S.notices.filter(n => n.key !== 'empty'); renderNotices();
      await runSearch(false);
    } else if (form.dataset.form === 'discogs') {
      const v = form.querySelector('input').value.trim();
      if (!v) { fail('Please paste the key first.'); return; }
      try { S.settings = { ...S.settings, ...(await api.saveSettings({ discogsToken: v })) }; toast('Key saved'); renderSettings(); } catch (err) { fail(err.message); }
    }
  });
  let searchTimer = 0;
  view.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'q') { B().q = t.value; B().limit = PAGE; clearTimeout(searchTimer); searchTimer = setTimeout(renderResults, S.records.length > 2000 ? 160 : 40); return; }
    if (t.id === 'addq') { S.add.q = t.value; return; }
    if (t.dataset && t.dataset.f && S.edit) {
      if (t.dataset.f === 'songs') S.edit.songsText = t.value; else S.edit.rec[t.dataset.f] = t.value;
      markDirty();
      if (t.dataset.f === 'myValue' || t.dataset.f === 'sleeveValue') { const c = document.getElementById('counted'); if (c) c.innerHTML = countedText(S.edit.rec); }
    }
  });
  view.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset && t.dataset.map) { S.imp.map[t.dataset.map] = Number(t.value); renderImport(); return; }
    if (t.id === 'imp-header') { S.imp.hasHeader = t.checked; renderImport(); return; }
    if (t.id === 'imp-values') { S.imp.values = t.checked; renderImport(); return; }
    if (t.id === 'imp-dupes') { S.imp.skipDupes = t.checked; return; }
    if (t.id === 'imp-now') { S.imp.lookupNow = t.checked; renderImport(); return; }
    if (t.id === 'filter') { B().filter = t.value; B().limit = PAGE; renderResults(); return; }
    if (t.id === 'sort') { B().limit = PAGE; await saveSetting({ sort: t.value }); renderResults(); return; }
    if (t.id === 'preview-on') { await saveSetting({ preview: t.checked }); renderBrowse(); return; }
    if (t.id === 'backup-keep') { await saveSetting({ backupKeep: Number(t.value) }); toast('Saved'); }
  });
  // Pictures that can't be shown are replaced by the plain record design.
  document.addEventListener('error', e => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG') return;
    if (img.hasAttribute('data-hide-broken')) { img.style.visibility = 'hidden'; return; }
    if (img.classList.contains('cover')) {
      const blank = document.createElement('div');
      blank.className = img.className + ' cover-blank';
      blank.setAttribute('aria-hidden', 'true');
      img.replaceWith(blank);
    }
  }, true);
  // Resize between wide and narrow: the preview panel only shows on wide windows.
  let wasWide = previewShown();
  window.addEventListener('resize', () => { const w = previewShown(); if (w !== wasWide) { wasWide = w; if (['collection', 'wish', 'missing'].includes(S.view)) renderResults(); } });

  load();
}
