// Films a guided tour of Killion's Record Shelf: drives the real screens in Chrome with demo records,
// draws a pointer and captions on top, and saves JPEG frames per scene (30 fps).
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fs = require('fs');
const path = require('path');

const APP = '/home/claude/killions-record-tracker';
const OUT = '/home/claude/video/frames';
const FPS = 30;
const ONLY = process.argv[2] ? process.argv[2].split(',') : null; // film only some scenes (for checking)

const svg = (a, b, c, shape) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/>` +
  (shape === 'stripes' ? `<path d="M0 70h100v8H0zM0 84h100v5H0z" fill="${c}"/>` : shape === 'ring' ? `<circle cx="50" cy="50" r="28" fill="none" stroke="${c}" stroke-width="7"/>` : shape === 'star' ? `<path d="M50 18l9 22 24 2-18 15 6 24-21-13-21 13 6-24-18-15 24-2z" fill="${c}"/>` : `<circle cx="68" cy="32" r="16" fill="${c}"/>`) + '</svg>');

// Demo collection (made-up records and plain artwork)
const now = Date.now();
const T = (side, pos, title, length) => ({ side, pos, title, length });
const iso = d => new Date(now - d * 86400000).toISOString();
const R = (id, title, artist, year, o) => ({ id, list: 'collection', title, artist, year, condition: 'vgp', haveCover: null, tracks: [], credits: [], photos: [], photoUrls: [], addedAt: iso(o.days || 30), ...o });
const seed = [
  R('r1', 'Midnight Harbor', 'The Velvet Tides', '1967', { days: 1, label: 'Harborline', catno: 'HL-2041', country: 'US', format: '7" Vinyl', mbid: 'm1', haveCover: true, sleeveCondition: 'vg', condition: 'vgp',
    frontUrl: svg('#0F2D63', '#1E5BC6', '#F5B700'), backUrl: svg('#F3EEE2', '#D8D1BF', '#C9C2B0', 'stripes'), prices: { nm: 62, vgp: 44, vg: 25, g: 9, lowest: 30, forSale: 12, checkedAt: iso(0), sleeve: 'no' },
    chartPeak: '1', chart: 'peaked at #1 (2 weeks at #1); entered the Top 40 July 7, 1967, 9 weeks; entered the Hot 100 June 9, 1967, 13 weeks', musicType: 'Pop', oldCondition: 'Excellent', oldSleeveCondition: 'Good',
    oldValue: 'record $8.00 + picture sleeve $15.00', oldNotes: 'Label condition code: L', photos: ['mine1.jpg'], photoUrls: [{ name: 'mine1.jpg', url: svg('#C99A33', '#6B4E12', '#FFF7E0', 'ring') }],
    tracks: [T('Side A', 'A', 'Midnight Harbor', '2:58'), T('Side B', 'B', 'Last Ferry Home', '3:21')], credits: [{ role: 'Producer', name: 'Walt Becker' }, { role: 'Arranged by', name: 'June Albright' }],
    memWhere: 'Ray’s Records, Buffalo, 1985', memWho: 'Bought it myself', memories: 'Played it at our wedding party.', paid: '$4' }),
  R('r2', 'Three Rivers Blues', 'Earl Mason Trio', '1959', { days: 2, chartPeak: '14', label: 'Keystone', catno: 'K-118', haveCover: true, condition: 'vg', frontUrl: svg('#C2361F', '#16181D', '#F1E7D0'), myValue: '110' }),
  R('r3', 'Sunday Drive', 'Lucy Arden', '1962', { days: 3, label: 'Meadowlark', haveCover: false, frontUrl: svg('#2F7D5B', '#3E9B72', '#F5B700', 'stripes'), myValue: '15', chartPeak: '22' }),
  R('r4', 'Neon Boulevard', 'The Satellites', '1961', { days: 4, haveCover: true, condition: 'nm', frontUrl: svg('#1B1035', '#E0457B', '#FFB347', 'star'), myValue: '38', chartPeak: '3' }),
  R('r5', 'Copper Canyon', 'Dale Whitfield', '1958', { days: 5, haveCover: false, condition: 'g', frontUrl: svg('#8A4B0C', '#D9822B', '#FBE8CC', 'ring'), myValue: '6' }),
  R('r6', 'Starlight Serenade', 'The Moonglows Five', '1956', { days: 6, haveCover: true, frontUrl: svg('#101218', '#3B4A7A', '#F1E7D0', 'star'), myValue: '45', chartPeak: '1' }),
  R('r7', 'Lonesome Railway', 'Hank Delaney', '1954', { days: 7, haveCover: false, condition: 'vg', frontUrl: svg('#4A3B2A', '#9C7A4E', '#F6F3EB', 'stripes'), myValue: '12', chartPeak: '9' }),
  R('r8', 'Blue Velvet Moon', 'Rosie Carter', '1960', { days: 8, haveCover: true, frontUrl: svg('#1E3A8A', '#60A5FA', '#E0F2FE'), myValue: '22', chartPeak: '5' }),
  R('r9', 'Jukebox Saturday', 'The Rhythm Kings', '1957', { days: 9, haveCover: null, frontUrl: svg('#B91C1C', '#FBBF24', '#FFF7ED', 'star'), myValue: '18', chartPeak: '12' }),
  R('r10', 'Silver Bells Again', 'The Holiday Singers', '1955', { days: 10, haveCover: true, musicType: 'Christmas', frontUrl: svg('#14532D', '#B91C1C', '#F8FAFC', 'star'), myValue: '9' }),
  R('r11', 'Twistin’ Tonight', 'Bobby Lane', '1962', { days: 11, haveCover: false, frontUrl: svg('#7C2D12', '#F97316', '#FFEDD5', 'ring'), myValue: '7', chartPeak: '31' }),
  R('r12', 'Heartbreak Avenue', 'The Crestones', '1958', { days: 12, haveCover: true, frontUrl: svg('#581C87', '#C084FC', '#FAF5FF'), myValue: '28', chartPeak: '2' }),
  R('r13', 'Surf City Sunrise', 'The Breakers', '1963', { days: 13, haveCover: null, frontUrl: svg('#0E7490', '#FDE68A', '#FFFFFF', 'stripes'), myValue: '14', chartPeak: '17' }),
  R('r14', 'Cotton Fields Waltz', 'Mae Winslow', '1953', { days: 14, haveCover: false, condition: 'vg', frontUrl: svg('#78350F', '#FCD34D', '#FFFBEB'), myValue: '5' }),
  R('r15', 'Rocket Ride', 'Johnny Comet', '1959', { days: 15, haveCover: true, condition: 'nm', frontUrl: svg('#111827', '#EF4444', '#FDE047', 'star'), myValue: '60', chartPeak: '1' }),
  R('r16', 'Evening Bells', 'The Vesper Sisters', '1957', { days: 16, haveCover: null, frontUrl: svg('#1F2937', '#9CA3AF', '#F9FAFB', 'ring'), myValue: '11' }),
  { id: 'w1', list: 'wish', title: 'Moonlight Sessions', artist: 'Ada Bell Quartet', year: '1962', frontUrl: svg('#101218', '#2B2F3A', '#F1E7D0'), prices: { vgp: 70, checkedAt: iso(3) }, tracks: [], credits: [], photos: [], photoUrls: [], addedAt: iso(2) },
  { id: 'w2', list: 'wish', title: 'Golden Hour', artist: 'The Sundials', year: '1964', frontUrl: svg('#92400E', '#FCD34D', '#FFFBEB', 'star'), prices: { vgp: 25 }, tracks: [], credits: [], photos: [], photoUrls: [], addedAt: iso(4) }
];

// ---------------------------------------------------------------------------------------------
let page, n = 0, sceneDir = '', cur = { x: 800, y: 450 }, sceneName = '';
const frame = async (count = 1) => {
  const f = path.join(sceneDir, String(n).padStart(5, '0') + '.jpg');
  await page.screenshot({ path: f, type: 'jpeg', quality: 92 });
  n++;
  for (let i = 1; i < count; i++) { fs.linkSync(f, path.join(sceneDir, String(n).padStart(5, '0') + '.jpg')); n++; }
};
const hold = s => frame(Math.round(s * FPS));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
async function setCursor(x, y, press) {
  await page.evaluate(([x, y, press]) => { const c = document.getElementById('tour-cursor'); c.style.transform = `translate(${x}px, ${y}px) scale(${press ? .85 : 1})`; c.style.opacity = '1'; }, [x, y, !!press]);
}
async function center(sel) {
  const el = page.locator(sel).first();
  await el.scrollIntoViewIfNeeded();
  const b = await el.boundingBox();
  return { x: b.x + Math.min(b.width / 2, 60), y: b.y + Math.min(b.height / 2, 28) };
}
async function moveTo(sel, frames = 18) {
  const t = typeof sel === 'string' ? await center(sel) : sel;
  const from = { ...cur };
  for (let i = 1; i <= frames; i++) { const k = ease(i / frames); await setCursor(from.x + (t.x - from.x) * k, from.y + (t.y - from.y) * k); await frame(); }
  cur = t;
}
async function ripple() {
  for (let i = 0; i < 7; i++) {
    await page.evaluate(([x, y, i]) => { const r = document.getElementById('tour-ripple'); r.style.transform = `translate(${x - 30}px, ${y - 30}px) scale(${0.3 + i * 0.16})`; r.style.opacity = String(0.85 - i * 0.12); }, [cur.x, cur.y, i]);
    if (i === 1) await setCursor(cur.x, cur.y, true);
    if (i === 3) await setCursor(cur.x, cur.y, false);
    await frame();
  }
  await page.evaluate(() => { document.getElementById('tour-ripple').style.opacity = '0'; });
}
async function click(sel, o = {}) {
  await moveTo(sel, o.frames || 18);
  await ripple();
  await page.locator(sel).first().click(o.force ? { force: true } : {});
  await frame(2);
}
async function typeText(sel, text) {
  await page.locator(sel).first().focus();
  for (const ch of text) { await page.keyboard.type(ch); await frame(3); }
}
async function waitFor(fn, max = 240) {
  for (let i = 0; i < max; i++) { if (await page.evaluate(fn)) return; await frame(); }
  throw new Error('waited too long in ' + sceneName);
}
const waitSel = sel => waitFor(new Function('return !!document.querySelector(' + JSON.stringify(sel) + ')'));
async function scrollTo(sel, offset = 120, frames = 24) {
  const target = await page.evaluate(([s, off]) => { const e = document.querySelector(s); return e ? Math.max(0, e.getBoundingClientRect().top + window.scrollY - off) : 0; }, [sel, offset]);
  const from = await page.evaluate(() => window.scrollY);
  for (let i = 1; i <= frames; i++) { await page.evaluate(y => window.scrollTo(0, y), from + (target - from) * ease(i / frames)); await frame(); }
}
async function caption(text, step) {
  await page.evaluate(([t, s]) => {
    const c = document.getElementById('tour-cap');
    c.querySelector('.t').textContent = t; c.querySelector('.s').textContent = s || ''; c.style.opacity = t ? '1' : '0';
  }, [text, step]);
}
async function card(title, sub, small, seconds) {
  await page.evaluate(([a, b, c]) => { const e = document.getElementById('tour-card'); e.querySelector('h1').textContent = a; e.querySelector('p').textContent = b; e.querySelector('small').textContent = c; e.style.display = 'flex'; }, [title, sub, small]);
  await caption('');
  await page.evaluate(() => { document.getElementById('tour-cursor').style.opacity = '0'; });
  const frames = Math.round(seconds * FPS);
  for (let i = 0; i < frames; i++) { await page.evaluate(d => { document.querySelector('#tour-card .disc').style.transform = 'rotate(' + d + 'deg)'; }, i * 2.4); await frame(); }
  await page.evaluate(() => { document.getElementById('tour-card').style.display = 'none'; });
}
async function nav(view) { await click('#nav [data-view="' + view + '"]'); await frame(4); }

const OVERLAY = `
#tour-cursor { position: fixed; left: 0; top: 0; z-index: 9999; width: 34px; height: 34px; pointer-events: none; opacity: 0; transform-origin: 4px 3px; filter: drop-shadow(0 3px 4px rgba(0,0,0,.35)); }
#tour-ripple { position: fixed; left: 0; top: 0; z-index: 9998; width: 60px; height: 60px; border-radius: 50%; border: 5px solid #E7BE60; background: rgba(231,190,96,.25); pointer-events: none; opacity: 0; }
#tour-cap { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); z-index: 9997; max-width: 1180px; width: max-content; pointer-events: none; transition: none;
  background: rgba(26,56,38,.96); color: #fff; border-radius: 18px; padding: 16px 30px 18px 26px; border-left: 8px solid #E7BE60; box-shadow: 0 12px 40px rgba(0,0,0,.35);
  font: 700 27px/1.35 'Atkinson Hyperlegible', 'Segoe UI', sans-serif; display: flex; gap: 18px; align-items: baseline; }
#tour-cap .s { color: #E7BE60; font-size: 20px; white-space: nowrap; flex: none; }
#tour-cap .t { flex: 1 1 auto; }
#tour-cap .s:empty { display: none; }
#tour-card { position: fixed; inset: 0; z-index: 10000; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 22px; text-align: center;
  background: radial-gradient(circle at 50% 35%, #2D5A40, #1A3826 70%); color: #fff; font-family: 'Atkinson Hyperlegible', 'Segoe UI', sans-serif; }
#tour-card .disc { width: 230px; height: 230px; border-radius: 50%; margin-bottom: 14px; box-shadow: 0 18px 50px rgba(0,0,0,.45);
  background: radial-gradient(circle, #1A3826 0 4px, #E7BE60 5px 21%, #C99A33 21.5% 22.5%, transparent 23%), repeating-radial-gradient(circle, #18191C 0 2px, #2A2C31 2px 4px); }
#tour-card h1 { font-size: 64px; margin: 0; letter-spacing: .01em; }
#tour-card p { font-size: 30px; margin: 0; color: #F3EEE0; }
#tour-card small { font-size: 20px; color: #E7BE60; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
.toast { display: none !important; }
`;
async function addOverlay() {
  await page.evaluate(css => {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    document.body.insertAdjacentHTML('beforeend',
      '<svg id="tour-cursor" viewBox="0 0 34 34"><path d="M4 3 L4 27 L10.5 21 L15 31 L19.5 29 L15 19.5 L24 19.5 Z" fill="#fff" stroke="#202820" stroke-width="2.2" stroke-linejoin="round"/></svg>' +
      '<div id="tour-ripple"></div><div id="tour-cap"><span class="s"></span><span class="t"></span></div>' +
      '<div id="tour-card"><div class="disc"></div><small></small><h1></h1><p></p></div>');
  }, OVERLAY);
}

// ---------------------------------------------------------------------------------------------
const scenes = [
  ['01-title', async () => { await card('Killion’s Record Shelf', 'A quick tour of everything it can do', 'Welcome', 4.2); }],
  ['02-home', async () => {
    await caption('Your whole collection on one screen: what you own, what it’s worth, and which sleeves are missing.', 'My Collection');
    await setCursor(cur.x, cur.y); await hold(1.2);
    for (let i = 0; i < 4; i++) { await moveTo('.sum >> nth=' + i, 16); await hold(0.7); }
    await moveTo('#q', 20); await hold(1.4);
  }],
  ['03-search', async () => {
    await caption('Type in the big search box. Matching records appear as you type.', 'Search');
    await click('#q'); await typeText('#q', 'harbor'); await hold(2.2);
    await page.fill('#q', ''); await page.evaluate(() => document.getElementById('q').dispatchEvent(new Event('input', { bubbles: true }))); await frame(6);
  }],
  ['04-filters', async () => {
    await caption('Show just what you want, like Billboard number one hits, and sort any way you like.', 'Show and sort');
    await moveTo('#filter'); await ripple();
    await page.selectOption('#filter', 'number1'); await page.waitForTimeout(150); await hold(2.2);
    await caption('Look at the records as big pictures or as a tidy list.', 'Layout');
    await click('[data-action="layout"][data-v="list"]'); await hold(2.2);
    await click('[data-action="layout"][data-v="grid"]'); await page.selectOption('#filter', 'all'); await page.waitForTimeout(150); await hold(0.8);
  }],
  ['05-record', async () => {
    await caption('Click any record to open it. Chart hits get their own Billboard card.', 'A record');
    await click('.rcard:has-text("Midnight Harbor")'); await page.waitForSelector('.chart-card'); await hold(2.6);
    await caption('His own photos always come first. Pictures found online go behind them, never in their place.', 'Pictures');
    await click('#pics .thumb >> nth=1'); await hold(1.6); await click('#pics .thumb >> nth=2'); await hold(1.4); await click('#pics .thumb >> nth=0'); await hold(0.8);
    await click('[data-action="enlarge"]'); await hold(1.8); await click('[data-modal="close"]'); await hold(0.6);
  }],
  ['06-condition', async () => {
    await caption('Picture sleeve and condition in plain words, with the grade from his old program alongside.', 'Condition');
    await scrollTo('#c-sleeve'); await moveTo('#c-sleeve [aria-pressed="true"]'); await hold(1.8);
    await moveTo('#c-cond .old-word'); await hold(2.4);
  }],
  ['07-value', async () => {
    await caption('The online estimate from Discogs says exactly what it found, including whether the sleeve is priced.', 'Value');
    await scrollTo('#c-value'); await moveTo('#valuation .found-row'); await hold(3);
    await caption('His own values sit apart, and online updates never change them. The total is explained in plain words.', 'His values');
    await scrollTo('.own-values', 60); await moveTo('#counted'); await hold(3.2);
  }],
  ['08-read', async () => {
    await caption('“Read it to me” reads the record out loud: songs, value, memories and all.', 'Read aloud');
    await scrollTo('main', 0, 20); await click('#speak-btn'); await hold(2.4); await click('#speak-btn'); await hold(0.4);
  }],
  ['09-add', async () => {
    await caption('Adding a record takes three steps. First, find it by name, catalog number or barcode.', 'Add a record');
    await nav('add'); await hold(1.2);
    await click('#addq'); await typeText('#addq', 'Kind of Blue'); await click('[data-form="search"] button[type="submit"]');
    await waitSel('.match'); await caption('Pick your pressing from the list…', 'Step 1'); await hold(1.8);
    await click('.match >> nth=0'); await waitSel('.confirm'); await caption('…check that it really is your record…', 'Step 2'); await hold(2.6);
    await click('[data-action="confirm-yes"]'); await caption('…and save. Sleeve pictures, songs and the value are filled in for you.', 'Step 3');
    await waitFor(() => !!document.querySelector('#pics img.cover') && /\$/.test((document.getElementById('valuation') || {}).textContent || ''));
    await hold(1.4); await click('#c-sleeve [data-v="true"]'); await hold(0.8);
    await click('[data-action="draft-save"]'); await waitSel('.rec-head'); await hold(2);
  }],
  ['10-missing', async () => {
    await caption('Missing Sleeves lists every picture sleeve still to find. Print it for the next record show.', 'Missing Sleeves');
    await nav('missing'); await hold(1.6);
    await click('[data-action="print-list"]'); await waitSel('.report-table'); await hold(2.4); await click('[data-action="print-back"]'); await hold(0.4);
  }],
  ['11-value-page', async () => {
    await caption('Collection Value adds it all up, and says how many records still need a value.', 'Collection Value');
    await nav('value'); await hold(2.4);
    await caption('It also counts the picture sleeves that have no price online.', 'Collection Value');
    await scrollTo('#c-sleeves'); await hold(2.6);
  }],
  ['12-wish', async () => {
    await caption('The Wish List remembers records to look for. Found one? Press “I got it”.', 'Wish List');
    await nav('wish'); await hold(1); await click('.rcard >> nth=0'); await hold(0.8);
    await click('.banner [data-action="got-it"]'); await waitSel('.notice'); await hold(2.4);
  }],
  ['13-import', async () => {
    await caption('Already have a list? Bring the whole thing in from a spreadsheet.', 'Import');
    await nav('import'); await hold(1);
    await page.setInputFiles('input[accept=".csv,.tsv,.txt,text/csv"]', path.join(APP, 'test/sample-list.csv'));
    await waitSel('.map-grid'); await hold(2);
    await scrollTo('[data-action="imp-start"]', 400); await click('[data-action="imp-start"]');
    await caption('Then each one is looked up in the background, one at a time, while he keeps using the program.', 'Background look-ups');
    await waitFor(() => { const b = document.querySelector('.bg-banner'); return b && !b.hidden; }); await moveTo('.bg-banner'); await hold(3.4);
  }],
  ['14-text', async () => {
    await caption('Text too small? Three sizes, and the choice is remembered.', 'Text size');
    await page.evaluate(() => window.scrollTo(0, 0));
    await click('[data-action="text-size"][data-v="2"]'); await hold(1.6);
    await click('[data-action="text-size"][data-v="3"]'); await hold(1.8);
    await click('[data-action="text-size"][data-v="1"]'); await hold(0.8);
  }],
  ['15-backup', async () => {
    await caption('A backup file is saved every day to a folder on the computer, so the collection is always safe.', 'Backup');
    await nav('settings'); await scrollTo('#backup', 30); await hold(1);
    await click('[data-action="backup-suggest"]'); await waitSel('.notice'); await scrollTo('#backup', 30, 10); await hold(2.6);
  }],
  ['16-undo', async () => {
    await caption('Removed a record by mistake? One press of Undo brings it back.', 'Undo');
    await nav('collection'); await click('.rcard:has-text("Copper Canyon")');
    await scrollTo('#c-move', 200); await click('[data-action="delete"]'); await hold(1.2);
    await click('[data-modal="yes"]'); await waitSel('.notice [data-action="notice-act"]'); await hold(1.2);
    await click('.notice [data-action="notice-act"]'); await hold(1.8);
  }],
  ['17-end', async () => { await card('Killion’s Record Shelf', 'A lifetime of music, all in one place.', 'Merry Christmas', 4.5); }]
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--allow-file-access-from-files'] });
  page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.2 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(s => { window.__seed = s; }, seed);
  await page.addInitScript(() => { // a silent stand-in for the Windows reading voice
    let on = false;
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { value: { get speaking() { return on; }, speak(u) { on = true; this.u = u; }, cancel() { on = false; if (this.u && this.u.onend) this.u.onend(); } } });
  });
  await page.addInitScript({ path: path.join(APP, 'test/ui-mock.js') });
  await page.goto('file://' + path.join(APP, 'renderer/index.html'));
  await page.waitForSelector('.rcard');
  await page.evaluate(() => document.fonts.ready);
  await addOverlay();
  for (const [name, fn] of scenes) {
    sceneName = name;
    sceneDir = path.join(OUT, name);
    if (ONLY && !ONLY.includes(name)) { // keep the app state moving the same way, without saving frames
      fs.mkdirSync('/tmp/skip', { recursive: true }); sceneDir = '/tmp/skip'; fs.rmSync(sceneDir, { recursive: true, force: true }); fs.mkdirSync(sceneDir);
    } else { fs.rmSync(sceneDir, { recursive: true, force: true }); fs.mkdirSync(sceneDir); }
    n = 0;
    const t0 = Date.now();
    await fn();
    console.log(name, n, 'frames', (n / FPS).toFixed(1) + 's', 'took', ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  console.log('errors', errors);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
