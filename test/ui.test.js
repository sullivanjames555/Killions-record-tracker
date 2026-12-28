// Clicks through every workflow in Chrome with made-up data, at 1366×768 and 1920×1080 and with
// Extra large text, and saves screenshots to test/shots. Fails if anything goes wrong.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

(async () => {
  const out = path.join(__dirname, 'shots'); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/invalid\.example|ERR_NAME_NOT_RESOLVED|ERR_FILE_NOT_FOUND|ERR_TUNNEL_CONNECTION_FAILED|archive\.org/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('browser dialog: ' + d.message()); d.dismiss(); });
  await page.addInitScript({ path: path.join(__dirname, 'ui-mock.js') });
  await page.goto('file://' + path.join(__dirname, '..', 'renderer', 'index.html'));
  const shot = name => page.screenshot({ path: path.join(out, name + '.png') });
  const full = name => page.screenshot({ path: path.join(out, name + '.png'), fullPage: true });
  const noSideScroll = async where => {
    const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(w[0] <= w[1] + 1, where + ': the page scrolls sideways (' + w[0] + ' > ' + w[1] + ')');
  };
  const R = {};

  // ---- My Collection ----
  await page.waitForSelector('.rcard');
  await shot('01-collection-1366');
  R.summary = await page.$$eval('.sum .v', v => v.map(x => x.textContent));
  assert.strictEqual(R.summary[0], '5');
  assert.strictEqual(R.summary[2], '2');
  await noSideScroll('collection');
  R.unvalued = await page.$$eval('.rcard .val.none', v => v.length);
  assert.strictEqual(R.unvalued, 2, 'two records have no value and say so');
  assert.ok(!(await page.content()).includes('$0'), 'no $0 anywhere');
  await page.fill('#q', 'copper');
  await page.waitForTimeout(120);
  assert.strictEqual(await page.$$eval('.rcard', t => t.length), 1);
  await page.fill('#q', '');
  await page.waitForTimeout(120);
  await page.selectOption('#filter', 'need');
  assert.strictEqual(await page.$$eval('.rcard', t => t.length), 2);
  await page.selectOption('#filter', 'all');
  await page.click('[data-action="layout"][data-v="list"]');
  await page.waitForSelector('.lrow');
  await shot('02-collection-list');
  await page.click('[data-action="layout"][data-v="grid"]');
  await page.selectOption('#sort', 'value');
  R.firstByValue = await page.textContent('.rcard .t');
  assert.strictEqual(R.firstByValue, 'Three Rivers Blues');

  // ---- record page: edit, unsaved warning, save ----
  await page.click('.rcard:has-text("Sunday Drive")');
  await page.waitForSelector('.rec-head h1');
  await full('03-record-page');
  await page.click('#c-sleeve [data-v="true"]');
  await page.waitForSelector('[data-k="sleeveCondition"]');
  await page.click('[data-k="sleeveCondition"][data-v="vgp"]');
  await page.fill('#f-memWhere', 'Ray’s Records, Buffalo');
  assert.ok((await page.textContent('#save-state')).includes('not saved'));
  await page.click('[data-view="collection"]');
  await page.waitForSelector('.modal');
  await shot('04-unsaved-warning');
  await page.click('[data-modal="no"]');
  assert.ok(await page.$('.rec-head'), 'stayed on the record');
  await page.click('[data-action="draft-save"]');
  await page.waitForFunction(() => document.getElementById('save-state').textContent.includes('All changes are saved'));
  await page.click('[data-action="back"]');
  await page.waitForSelector('.rcard');
  R.summaryAfter = await page.$$eval('.sum .v', v => v.map(x => x.textContent));
  assert.strictEqual(R.summaryAfter[2], '1', 'one fewer missing sleeve');

  // ---- valuation: not valued, update, manual value never overwritten ----
  await page.click('.rcard:has-text("Neon Boulevard")');
  R.notValued = await page.textContent('#valuation .big');
  assert.strictEqual(R.notValued, 'Not yet valued');
  await page.click('[data-action="update-value"]');
  await page.waitForFunction(() => /\$/.test(document.querySelector('#valuation .big').textContent));
  R.updated = await page.textContent('#valuation .big');
  await page.fill('#f-myValue', '300');
  R.counted = await page.textContent('#counted');
  assert.ok(R.counted.includes('$300'));
  await page.click('[data-action="draft-save"]');
  await page.waitForFunction(() => document.getElementById('save-state').textContent.includes('All changes are saved'));
  await page.click('[data-action="update-value"]');
  await page.waitForTimeout(500);
  assert.strictEqual(await page.inputValue('#f-myValue'), '300', 'updating never changes his own value');
  await page.evaluate(() => document.getElementById('c-value').scrollIntoView());
  await shot('05-valuation');
  await page.click('[data-action="back"]');
  await page.click('.rcard:has-text("Copper Canyon")');
  R.noneForSale = await page.textContent('#valuation .basis');
  assert.ok(/Nobody has this record/.test(R.noneForSale));

  // ---- Billboard, the old program's grades, and his photo in front of the online pictures ----
  await page.click('[data-action="back"]');
  await page.selectOption('#filter', 'number1');
  assert.strictEqual(await page.$$eval('.rcard', t => t.length), 1);
  R.chartBadge = await page.textContent('.rcard .badge.chart');
  await page.click('.rcard:has-text("Midnight Harbor")');
  R.chartCard = await page.textContent('.chart-card h2');
  assert.strictEqual(R.chartCard, 'A number one hit on Billboard');
  R.oldWord = await page.textContent('#c-cond .old-word');
  assert.ok(R.oldWord.includes('Excellent') && R.oldWord.includes('Very good'));
  R.sleeveCounted = await page.textContent('#counted');
  assert.ok(R.sleeveCounted.includes('$59') && R.sleeveCounted.includes('old program'), 'online record price + old sleeve value');
  R.sleeveFound = await page.textContent('#valuation .found-row');
  assert.ok(R.sleeveFound.includes('Picture sleeve not checked yet'));
    R.firstPic = await page.textContent('#pics .cap .badge');
  assert.ok(R.firstPic.includes('Your photo'), 'his photo is shown first');
  R.thumbs = await page.$$eval('#pics .thumb span', t => t.map(x => x.textContent));
  assert.deepStrictEqual(R.thumbs, ['Yours', 'Online', 'Online']);
  await page.waitForSelector('#play-btn');
  R.listen = await page.textContent('#listen-body .listen-found');
  assert.ok(R.listen.includes('Midnight Harbor'));
  await page.click('[data-action="listen-keep"]');
  await page.waitForSelector('#listen-body .found.yes');
  await page.evaluate(() => document.getElementById('c-listen').scrollIntoView());
  await shot('05c-listen');
  await page.evaluate(() => window.scrollTo(0, 0));
  await full('05b-record-chart-gallery');
  await page.click('#pics .thumb >> nth=1');
  assert.ok((await page.textContent('#pics .cap .badge')).includes('Found online'));
  await page.click('[data-action="back"]');
  await page.selectOption('#filter', 'all');
  await page.click('.rcard:has-text("Copper Canyon")');

  // ---- listen: several recordings found, he picks one ----
  await page.click('[data-action="back"]');
  await page.click('.rcard:has-text("Three Rivers Blues")');
  await page.waitForSelector('[data-action="listen-pick"]');
  await page.click('[data-action="listen-pick"] >> nth=1');
  await page.waitForSelector('#play-btn');
  R.listenPicked = await page.textContent('#listen-body .listen-found');
  assert.ok(R.listenPicked.includes('Big Earl Mason Trio'));
  await page.click('[data-action="back"]');
  await page.click('.rcard:has-text("Copper Canyon")');
  await page.waitForFunction(() => /No full recording/.test(document.getElementById('listen-body').textContent));

  // ---- remove and undo ----
  await page.click('[data-action="delete"]');
  await page.click('[data-modal="yes"]');
  await page.waitForSelector('.notice');
  await shot('06-undo-notice');
  assert.strictEqual(await page.$$eval('.rcard', t => t.length), 4);
  await page.click('[data-action="notice-act"]');
  await page.waitForFunction(() => document.querySelectorAll('.rcard').length === 5);

  // ---- add: name search, confirm, save ----
  await page.click('[data-view="add"]');
  await page.waitForSelector('.stepper');
  await shot('07-add-step1');
  await page.fill('#addq', 'Miles Davis - Kind of Blue');
  await page.click('[data-form="search"] button[type="submit"]');
  await page.waitForSelector('.match');
  await shot('08-add-matches');
  await page.click('.match >> nth=0');
  await page.waitForSelector('.confirm');
  await shot('09-add-confirm');
  await page.click('[data-action="confirm-no"]');
  await page.waitForSelector('.match');
  await page.click('.match >> nth=0');
  await page.waitForSelector('[data-action="confirm-yes"]');
  await page.click('[data-action="confirm-yes"]');
  await page.waitForSelector('.cover-wait');
  await shot('10-add-step3-pending');
  await page.waitForSelector('#pics img.cover');
  await page.waitForFunction(() => /\$220|\$120/.test(document.getElementById('valuation').textContent));
  await page.click('#c-sleeve [data-v="false"]');
  await page.click('#c-cond [data-v="nm"]');
  R.nmValue = await page.textContent('#valuation .big');
  assert.strictEqual(R.nmValue, '$220');
  await full('11-add-step3');
  await page.click('[data-action="draft-save"]');
  await page.waitForSelector('.rec-head h1');
  R.addedTitle = await page.textContent('.rec-head h1');
  assert.strictEqual(R.addedTitle, 'Kind of Blue');

  // ---- add the same again: duplicate warning ----
  await page.click('[data-view="add"]');
  await page.fill('#addq', 'Kind of Blue');
  await page.click('[data-form="search"] button[type="submit"]');
  await page.click('.match >> nth=0');
  await page.click('[data-action="confirm-yes"]');
  await page.waitForSelector('[data-action="draft-save"]');
  await page.click('[data-action="draft-save"]');
  await page.waitForSelector('.modal:has-text("already have")');
  await shot('12-duplicate');
  await page.click('[data-modal="open"]');
  await page.waitForSelector('.rec-head');

  // ---- add: catalog number, barcode, nothing found, enter it myself ----
  await page.click('[data-view="add"]');
  await page.click('[data-action="add-method"][data-v="catno"]');
  await page.fill('#addq', 'LPM-1382');
  await page.click('[data-form="search"] button[type="submit"]');
  await page.waitForSelector('.match');
  R.catHit = await page.textContent('.match .mt');
  await page.click('[data-action="add-method"][data-v="name"]');
  await page.fill('#addq', 'Garage Tapes Vol 3');
  await page.click('[data-form="search"] button[type="submit"]');
  await page.waitForSelector('#c-none');
  await page.click('#c-none [data-action="add-manual"]');
  await page.waitForSelector('#f-title');
  R.manualTitle = await page.inputValue('#f-title');
  await shot('13-add-manual');
  await page.click('[data-action="add-cancel"]');
  await page.waitForSelector('.rcard');

  // ---- missing sleeves and printing ----
  await page.click('[data-view="missing"]');
  R.missing = await page.$$eval('.rcard .t', t => t.map(x => x.textContent));
  await page.click('[data-action="print-list"]');
  await page.waitForSelector('.report-table');
  await shot('14-print-missing');
  await page.click('[data-action="print-back"]');

  // ---- collection value ----
  await page.click('[data-view="value"]');
  await page.waitForSelector('.stats');
  await full('15-value');
  R.coverage = await page.textContent('.stats .stat:nth-child(2) .l');
  await page.click('[data-action="val-run"][data-v="missing"]');
  await page.waitForFunction(() => /finished/i.test(document.getElementById('val-job') ? document.getElementById('val-job').textContent : ''), { timeout: 15000 });
  R.valJob = await page.textContent('#val-job');

  // ---- wish list: I got it ----
  await page.click('[data-view="wish"]');
  await page.click('.rcard');
  await page.click('.banner [data-action="got-it"]');
  await page.waitForSelector('.notice:has-text("now in your collection")');
  R.wishLeft = await page.textContent('[data-view="wish"] .count');

  // ---- settings: background look-ups can be turned off ----
  await page.click('[data-view="settings"]');
  await page.click('[data-action="auto-lookup"][data-v="off"]');
  await page.click('[data-action="auto-lookup"][data-v="on"]');
  assert.strictEqual(await page.getAttribute('[data-action="auto-lookup"][data-v="on"]', 'aria-pressed'), 'true');
  // ---- settings: backup ----
  await page.click('[data-action="backup-suggest"]');
  await page.waitForSelector('.notice:has-text("Backup saved")');
  await page.click('#m-auto summary'); await page.waitForSelector('#auto-list .list');
  await page.evaluate(() => document.getElementById('backup').scrollIntoView());
  await shot('16-settings-backup');
  await page.click('[data-action="backup-choose"]');
  await page.waitForSelector('.modal:has-text("same drive")');
  await page.click('[data-modal="no"]');

  // ---- import ----
  await page.click('[data-view="import"]');
  await page.setInputFiles('input[accept=".csv,.tsv,.txt,text/csv"]', path.join(__dirname, 'sample-list.csv'));
  await page.waitForSelector('.map-grid');
  R.found = await page.textContent('.wide-panel h2');
  await page.click('[data-action="imp-start"]');
  await page.waitForSelector('.rcard');
  await page.waitForFunction(() => { const b = document.querySelector('.bg-banner'); return b && !b.hidden; });
  R.bgBanner = (await page.textContent('.bg-banner')).replace(/\s+/g, ' ');
  await shot('22-background-lookup');
  await page.waitForFunction(() => { const b = document.querySelector('.bg-banner'); return b && b.hidden; }, { timeout: 90000 });
  await page.selectOption('#filter', 'check');
  R.toCheck = await page.$$eval('.rcard .t', t => t.map(x => x.textContent));
  assert.deepStrictEqual(R.toCheck, ['Garage Tapes Vol. 3']);
  await page.selectOption('#filter', 'all');

  // ---- big screen, then Extra large text on the small screen ----
  await page.click('[data-view="collection"]');
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.check('#preview-on');
  await page.click('.rcard >> nth=1');
  await page.waitForSelector('#preview h2');
  await shot('17-collection-1920-preview');
  await page.uncheck('#preview-on');
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.click('[data-action="text-size"][data-v="3"]');
  await shot('18-collection-xl');
  await noSideScroll('collection XL');
  await page.click('.rcard >> nth=0');
  await noSideScroll('record XL');
  await full('19-record-xl');
  await page.click('[data-view="add"]');
  await noSideScroll('add XL');
  await shot('20-add-xl');
  await page.click('[data-view="value"]');
  await noSideScroll('value XL');
  await page.click('[data-view="settings"]');
  await noSideScroll('settings XL');
  await page.click('[data-view="help"]');
  await shot('21-help-xl');
  // keyboard: Tab reaches the menu and shows a focus ring
  await page.keyboard.press('Tab');
  R.focusRing = await page.evaluate(() => getComputedStyle(document.activeElement).boxShadow !== 'none');
  await page.click('[data-action="text-size"][data-v="1"]');

  console.log(JSON.stringify({ ...R, errors }, null, 1));
  assert.deepStrictEqual(errors, []);
  await browser.close();
  console.log('UI test passed');
})().catch(e => { console.error(e); process.exit(1); });
