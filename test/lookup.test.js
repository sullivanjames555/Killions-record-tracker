'use strict';
// Offline tests for the look-up and storage code, using made-up server answers.
// Run with:  npm test
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../src/lookup');
L.setPacing(false); // no need to wait between made-up answers
const { Store, sanitizeRecord } = require('../src/store');

let passed = 0;
async function t(name, fn) {
  try { await fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e)); process.exitCode = 1; }
}
const json = (obj, status = 200) => ({ status, headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify(obj)) });
function fakeHttp(routes) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url, opts });
    for (const [match, reply] of routes) if (url.includes(match)) return typeof reply === 'function' ? reply(url, opts) : reply;
    return json({ error: 'not found' }, 404);
  };
  fn.calls = calls;
  return fn;
}

const MB_SEARCH = { releases: [
  { id: 'cd-1', score: 100, title: 'Kind of Blue', 'artist-credit': [{ name: 'Miles Davis' }], date: '1997', country: 'US', 'track-count': 6,
    'label-info': [{ 'catalog-number': 'CK 64935', label: { name: 'Columbia' } }], media: [{ format: 'CD' }], 'release-group': { id: 'rg-1' } },
  { id: 'lp-1', score: 95, title: 'Kind of Blue', 'artist-credit': [{ name: 'Miles Davis' }], date: '1959-08-17', country: 'US', 'track-count': 5,
    'label-info': [{ 'catalog-number': 'CL 1355', label: { name: 'Columbia' } }], media: [{ format: '12" Vinyl' }], 'release-group': { id: 'rg-1' } }
] };

const MB_RELEASE = {
  id: 'lp-1', title: 'Kind of Blue', date: '1959-08-17', country: 'US', barcode: '',
  'artist-credit': [{ name: 'Miles Davis', joinphrase: '' }],
  'label-info': [{ 'catalog-number': 'CL 1355', label: { name: 'Columbia' } }],
  'release-group': { id: 'rg-1' },
  media: [{ format: '12" Vinyl', tracks: [
    { number: 'A1', title: 'So What', length: 562000 },
    { number: 'A2', title: 'Freddie Freeloader', length: 586000 },
    { number: 'B1', title: 'All Blues', length: 693000 }
  ] }],
  relations: [
    { 'target-type': 'artist', type: 'producer', attributes: [], artist: { name: 'Teo Macero' } },
    { 'target-type': 'artist', type: 'photography', attributes: ['cover'], artist: { name: 'Jay Maisel' } },
    { 'target-type': 'url', type: 'discogs', url: { resource: 'https://www.discogs.com/release/1234567-Miles-Davis-Kind-Of-Blue' } }
  ]
};

(async () => {
  console.log('Look-up tests');

  await t('builds the right search for each kind of input', () => {
    assert.strictEqual(L.buildQuery({ barcode: '0 74646 49352 8' }), 'barcode:074646493528');
    assert.strictEqual(L.buildQuery({ catno: 'CL 1355' }), 'catno:"CL 1355"');
    assert.strictEqual(L.buildQuery({ artist: 'Miles Davis', title: 'Kind of Blue' }), 'release:"Kind of Blue" AND artist:"Miles Davis"');
    assert.strictEqual(L.buildQuery({ text: 'AC/DC Back in Black' }), 'AC\\/DC Back in Black');
    assert.strictEqual(L.buildQuery({ text: '   ' }), '');
  });

  await t('search shows only vinyl by default, everything when asked', async () => {
    const http = fakeHttp([['/release/?', json(MB_SEARCH)]]);
    const r = await L.search({ text: 'kind of blue' }, http);
    assert.deepStrictEqual(r.map(x => x.mbid), ['lp-1']);
    assert.strictEqual(r[0].year, '1959');
    assert.strictEqual(r[0].catno, 'CL 1355');
    assert.ok(decodeURIComponent(http.calls[0].url).includes('AND format:vinyl'));
    const all = await L.search({ text: 'kind of blue', recordType: 'all' }, fakeHttp([['/release/?', json(MB_SEARCH)]]));
    assert.deepStrictEqual(all.map(x => x.mbid), ['lp-1', 'cd-1']);
  });

  const rel = (id, fmt, type) => ({ id, score: 90, title: 'Hound Dog', 'artist-credit': [{ name: 'Elvis Presley' }], date: '1956', media: [{ format: fmt }], 'release-group': { id: 'rg', 'primary-type': type } });
  const MIXED = { releases: [rel('lp', '12" Vinyl', 'Album'), rel('s7', '7" Vinyl', 'Single'), rel('sv', 'Vinyl', 'Single'), rel('s12', '12" Vinyl', 'Single'), rel('cd', 'CD', 'Single'), rel('78', '10" Shellac', 'Single')] };

  await t('7-inch singles only', async () => {
    const r = await L.search({ text: 'hound dog', recordType: '7' }, fakeHttp([['/release/?', json(MIXED)]]));
    assert.deepStrictEqual(r.map(x => x.mbid).sort(), ['s7', 'sv']);
  });
  await t('12-inch albums, 12-inch singles and 78s', async () => {
    const ids = async t => (await L.search({ text: 'hound dog', recordType: t }, fakeHttp([['/release/?', json(MIXED)]]))).map(x => x.mbid).sort();
    assert.deepStrictEqual(await ids('12lp'), ['lp']);
    assert.deepStrictEqual(await ids('12s'), ['s12']);
    assert.deepStrictEqual(await ids('78'), ['78']);
  });
  await t('when nothing of that kind exists, shows the others marked as another kind', async () => {
    const r = await L.search({ text: 'hound dog', recordType: '10' }, fakeHttp([['/release/?', json({ releases: [rel('cd', 'CD', 'Album')] })]]));
    assert.strictEqual(r.length, 1); assert.strictEqual(r[0].otherType, true);
  });
  await t('a search word MusicBrainz rejects falls back to the wide search', async () => {
    let n = 0;
    const http = async url => (++n === 1 ? json({ error: 'bad query' }, 400) : json(MIXED));
    const r = await L.search({ text: 'hound dog', recordType: '7' }, http);
    assert.strictEqual(n, 2); assert.ok(r.length >= 1);
  });
  await t('Discogs value look-up asks for the right kind first', async () => {
    const http = fakeHttp([['database/search', json({ results: [] })]]);
    await L.discogsFind({ artist: 'Elvis Presley', title: 'Hound Dog' }, 'T', http, '7');
    assert.ok(http.calls[0].url.includes('format=7%22'));
    assert.ok(http.calls[1].url.includes('format=Vinyl'));
  });

  await t('details reads songs by side, credits and the Discogs link', async () => {
    const http = fakeHttp([['/release/lp-1', json(MB_RELEASE)]]);
    const d = await L.details('lp-1', http);
    assert.strictEqual(d.tracks.length, 3);
    assert.deepStrictEqual(d.tracks[0], { side: 'Side A', pos: 'A1', title: 'So What', length: '9:22' });
    assert.strictEqual(d.tracks[2].side, 'Side B');
    assert.deepStrictEqual(d.credits[0], { role: 'Producer', name: 'Teo Macero' });
    assert.strictEqual(d.credits[1].role, 'Photography (cover)');
    assert.strictEqual(d.discogsId, '1234567');
  });

  await t('finds front and back cover pictures', async () => {
    const http = fakeHttp([['coverartarchive.org/release/lp-1', json({ images: [
      { front: true, back: false, image: 'https://x/front.jpg', thumbnails: { 500: 'https://x/front-500.jpg' } },
      { front: false, back: true, image: 'https://x/back.jpg', thumbnails: {} }
    ] })]]);
    const c = await L.coverUrls('lp-1', 'rg-1', http);
    assert.strictEqual(c.front, 'https://x/front-500.jpg');
    assert.strictEqual(c.back, 'https://x/back.jpg');
  });

  await t('falls back to the album cover when the pressing has none', async () => {
    const http = fakeHttp([]);
    const c = await L.coverUrls('lp-9', 'rg-1', http);
    assert.strictEqual(c.front, 'https://coverartarchive.org/release-group/rg-1/front-500');
    assert.strictEqual(c.back, '');
  });

  await t('downloads only real pictures', async () => {
    const img = { status: 200, headers: { 'content-type': 'image/jpeg' }, body: Buffer.alloc(2000, 1) };
    const html = { status: 200, headers: { 'content-type': 'text/html' }, body: Buffer.alloc(2000, 1) };
    assert.strictEqual((await L.download('https://a/img', fakeHttp([['img', img]]))).ext, 'jpg');
    assert.strictEqual(await L.download('https://a/page', fakeHttp([['page', html]])), null);
  });

  await t('reads Discogs value for each condition', async () => {
    const http = fakeHttp([
      ['price_suggestions/1234567', json({ 'Near Mint (NM or M-)': { currency: 'USD', value: 61.237 }, 'Very Good Plus (VG+)': { currency: 'USD', value: 44.5 },
        'Very Good (VG)': { currency: 'USD', value: 25 }, 'Good (G)': { currency: 'USD', value: 9.99 } })],
      ['/releases/1234567', json({ lowest_price: 30, num_for_sale: 12, master_id: 77 })],
      ['/masters/77', json({ lowest_price: 8, num_for_sale: 300 })]
    ]);
    const p = await L.prices('1234567', 'TOKEN', http);
    assert.strictEqual(p.nm, 61.24); assert.strictEqual(p.vgp, 44.5); assert.strictEqual(p.g, 9.99);
    assert.strictEqual(p.lowest, 30); assert.strictEqual(p.forSale, 12);
    assert.strictEqual(p.anyLowest, 8); assert.strictEqual(p.anyForSale, 300);
    assert.strictEqual(p.note, '');
    assert.strictEqual(http.calls[0].opts.headers.Authorization, 'Discogs token=TOKEN');
  });

  await t('without Seller Settings: falls back to cheapest copy and says why', async () => {
    const http = fakeHttp([
      ['price_suggestions', json({ message: 'You must fill out your seller settings first.' }, 422)],
      ['/releases/55', json({ lowest_price: 18.5, num_for_sale: 3, master_id: 9 })],
      ['/masters/9', json({ lowest_price: 4.99, num_for_sale: 80 })]
    ]);
    const p = await L.prices('55', 'T', http);
    assert.strictEqual(p.vgp, null); assert.strictEqual(p.lowest, 18.5); assert.strictEqual(p.anyLowest, 4.99);
    assert.ok(p.note.includes('needsSeller'));
  });

  await t('nothing for sale: uses any pressing of the same album', async () => {
    const http = fakeHttp([
      ['price_suggestions', json({})],
      ['/releases/66', json({ lowest_price: null, num_for_sale: 0, master_id: 10 })],
      ['marketplace/stats/66', json({ lowest_price: null, num_for_sale: 0 })],
      ['/masters/10', json({ lowest_price: 12, num_for_sale: 41 })]
    ]);
    const p = await L.prices('66', 'T', http);
    assert.strictEqual(p.lowest, null); assert.strictEqual(p.anyLowest, 12);
    assert.ok(p.note.includes('noneForSale')); assert.ok(p.note.includes('noSuggestions'));
  });

  await t('a rejected Discogs key is reported, not hidden', async () => {
    const http = fakeHttp([['price_suggestions', json({ message: 'Invalid consumer token' }, 401)]]);
    await assert.rejects(L.prices('1', 'BAD', http), e => e.status === 401);
  });

  await t('tests the Discogs key and whether condition prices work', async () => {
    const ok = await L.testDiscogs('T', fakeHttp([['oauth/identity', json({ username: 'killion' })], ['price_suggestions/1', json({ 'Mint (M)': { value: 5 } })]]));
    assert.deepStrictEqual(ok, { username: 'killion', conditionPrices: true, reason: '' });
    const no = await L.testDiscogs('T', fakeHttp([['oauth/identity', json({ username: 'killion' })], ['price_suggestions/1', json({}, 422)]]));
    assert.deepStrictEqual(no, { username: 'killion', conditionPrices: false, reason: 'needsSeller' });
  });

  await t('finds the Discogs release by barcode', async () => {
    const http = fakeHttp([['database/search', json({ results: [{ id: 999, cover_image: 'https://i.discogs.com/a.jpg' }] })]]);
    const hit = await L.discogsFind({ barcode: '0123', artist: 'A', title: 'B' }, 'T', http);
    assert.deepStrictEqual(hit, { id: '999', cover: 'https://i.discogs.com/a.jpg', title: '' });
    assert.ok(http.calls[0].url.includes('barcode=0123'));
  });

  await t('reads Claude’s answer about a photo', async () => {
    const http = fakeHttp([['api.anthropic.com', (url, opts) => {
      const body = JSON.parse(opts.body);
      assert.strictEqual(body.messages[0].content[0].type, 'image');
      assert.strictEqual(opts.headers['x-api-key'], 'KEY');
      return json({ content: [{ type: 'text', text: '```json\n{"artist":"Miles Davis","title":"Kind of Blue","year":"1959","label":"Columbia","catalog_number":"CL 1355","barcode":null,"confidence":"high"}\n```' }] });
    }]]);
    const id = await L.identifyPhoto('data:image/jpeg;base64,AAAA', 'KEY', 'claude-sonnet-5-5', http);
    assert.deepStrictEqual(id, { artist: 'Miles Davis', title: 'Kind of Blue', year: '1959', label: 'Columbia', catno: 'CL 1355', barcode: '', confidence: 'high' });
  });

  await t('explains a rejected Anthropic key', async () => {
    const http = fakeHttp([['api.anthropic.com', json({ error: {} }, 401)]]);
    await assert.rejects(L.identifyPhoto('data:image/png;base64,AAAA', 'BAD', null, http), /not accepted/);
  });

  await t('retries once when a service is busy', async () => {
    let n = 0;
    const http = async () => (++n === 1 ? json({}, 503) : json({ releases: [] }));
    const r = await L.search({ text: 'x', recordType: 'all' }, http);
    assert.deepStrictEqual(r, []); assert.strictEqual(n, 2);
  });

  console.log('Storage tests');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-'));
  const fakeCrypt = { encrypt: s => Buffer.from('x' + s).toString('base64'), decrypt: b => Buffer.from(b, 'base64').toString().slice(1) };

  await t('saves, updates and reloads records', () => {
    const s = new Store(dir, fakeCrypt);
    const r = s.upsert({ title: 'Kind of Blue', artist: 'Miles Davis', haveCover: false, condition: 'vgp', prices: { vgp: 44.5, currency: 'USD' }, frontUrl: 'file://ignored', evil: '<script>' });
    assert.ok(r.id && r.addedAt);
    assert.strictEqual(r.list, 'collection');
    assert.strictEqual(r.frontUrl, undefined);
    assert.strictEqual(r.evil, undefined);
    s.upsert({ ...r, haveCover: true });
    const s2 = new Store(dir, fakeCrypt);
    assert.strictEqual(s2.all().length, 1);
    assert.strictEqual(s2.all()[0].haveCover, true);
    assert.strictEqual(s2.all()[0].prices.vgp, 44.5);
  });

  await t('keeps keys encrypted and out of backups', () => {
    const s = new Store(dir, fakeCrypt);
    s.setSettings({ discogsToken: ' abc123 ', textSize: 3 });
    assert.strictEqual(s.getSecret('discogsToken'), 'abc123');
    assert.ok(!fs.readFileSync(path.join(dir, 'records.json'), 'utf8').includes('abc123'));
    assert.strictEqual(s.publicSettings().hasDiscogs, true);
    assert.strictEqual(s.publicSettings().textSize, 3);
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
    const dest = s.backupTo(out);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dest, 'records.json'), 'utf8')).secrets, {});
  });

  await t('removing goes to the trash; Undo brings it back with its pictures', () => {
    const s = new Store(dir, fakeCrypt);
    const name = s.writeCover(Buffer.from('img'), 'jpeg');
    assert.ok(/^[a-f0-9]{16}\.jpg$/.test(name));
    assert.strictEqual(s.coverPath('../../evil.txt'), null);
    const photo = s.writeCover(Buffer.from('mine'), 'png');
    const r = s.upsert({ title: 'X', coverFront: name, photos: [photo, '../bad'] });
    assert.deepStrictEqual(r.photos, [photo]);
    s.remove(r.id);
    assert.ok(!s.all().some(x => x.id === r.id));
    assert.ok(fs.existsSync(s.coverPath(name)) && fs.existsSync(s.coverPath(photo)));
    const back = s.undoRemove(r.id);
    assert.strictEqual(back.title, 'X'); assert.deepStrictEqual(back.photos, [photo]);
  });

  await t('trash older than 30 days is emptied, pictures and all', () => {
    const s = new Store(dir, fakeCrypt);
    const name = s.writeCover(Buffer.from('img'), 'jpeg');
    const r = s.upsert({ title: 'Old', coverFront: name });
    s.remove(r.id);
    s.data.trash[0].deletedAt = new Date(Date.now() - 31 * 86400000).toISOString();
    assert.strictEqual(s.emptyOldTrash(), 1);
    assert.ok(!fs.existsSync(s.coverPath(name)));
  });

  await t('automatic daily backups can be listed and restored', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-'));
    const s = new Store(d, fakeCrypt);
    s.upsert({ title: 'Keep me' });
    s.autoBackup(); s.autoBackup();
    const list = s.listAutoBackups();
    assert.strictEqual(list.length, 1); assert.strictEqual(list[0].count, 1);
    s.upsert({ title: 'Added later' });
    assert.strictEqual(s.restoreAutoBackup(list[0].file), 1);
    assert.strictEqual(s.all()[0].title, 'Keep me');
    assert.throws(() => s.restoreAutoBackup('../records.json'));
  });

  await t('backup file (.zip): written, old ones tidied, restored on a fresh computer', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'zipsrc-'));
    const s = new Store(d, fakeCrypt);
    const pic = s.writeCover(Buffer.alloc(5000, 7), 'jpg');
    s.upsert({ title: 'Hound Dog', artist: 'Elvis Presley', coverFront: pic, notes: 'Ünïcode ok' });
    s.setSettings({ discogsToken: 'SECRET', recordType: '7' });
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'zipout-'));
    for (let i = 0; i < 4; i++) fs.writeFileSync(path.join(out, "Killion's Record Shelf backup 2020-01-0" + (i + 1) + '.zip'), 'old');
    const st = await s.zipBackup(out, 3);
    assert.ok(fs.existsSync(st.file));
    assert.strictEqual(fs.readdirSync(out).filter(f => f.endsWith('.zip')).length, 3);
    assert.ok(!fs.readFileSync(st.file).includes(Buffer.from('SECRET')));
    const { readZip } = require('../src/zip');
    const z = await readZip(st.file);
    assert.deepStrictEqual(z.entries.map(e => e.name).sort(), ['covers/' + pic, 'records.json']);
    const fresh = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'zipnew-')), fakeCrypt);
    fresh.setSettings({ backupDir: 'C:\\Backups' });
    assert.strictEqual(await fresh.restoreZip(st.file), 1);
    assert.strictEqual(fresh.all()[0].notes, 'Ünïcode ok');
    assert.strictEqual(fresh.data.settings.recordType, '7');
    assert.strictEqual(fresh.data.settings.backupDir, 'C:\\Backups');
    assert.ok(fs.existsSync(fresh.coverPath(pic)));
    await assert.rejects(fresh.restoreZip(path.join(out, "Killion's Record Shelf backup 2020-01-04.zip")), /not a backup/);
  });

  await t('spots Discogs releases that come with a picture sleeve', () => {
    assert.strictEqual(L.listsPictureSleeve({ formats: [{ name: 'Vinyl', descriptions: ['7"', '45 RPM', 'Single'], text: 'Picture Sleeve' }] }), true);
    assert.strictEqual(L.listsPictureSleeve({ formats: [{ descriptions: ['7"'] }], notes: 'Issued in a P/S.' }), true);
    assert.strictEqual(L.listsPictureSleeve({ formats: [{ descriptions: ['7"', 'Single'] }], notes: 'Company sleeve.' }), false);
    const r = sanitizeRecord({ title: 'A', sleeveValue: '15', prices: { vgp: 9, sleeve: 'yes' } });
    assert.strictEqual(r.prices.sleeve, 'yes');
    assert.strictEqual(r.sleeveValue, '15');
  });

  await t('his photo from an older version moves in front; online pictures stay separate', () => {
    const r = sanitizeRecord({ title: 'A', coverFront: 'mine.jpg', coverSource: 'photo', coverBack: 'online-back.jpg', photos: ['two.jpg'], userPhoto: 'old.jpg' });
    assert.deepStrictEqual(r.photos, ['old.jpg', 'mine.jpg', 'two.jpg']);
    assert.strictEqual(r.coverFront, '');
    assert.strictEqual(r.coverBack, 'online-back.jpg');
  });

  await t('memories, sleeve condition and pressing are kept', () => {
    const s = new Store(dir, fakeCrypt);
    const r = s.upsert({ title: 'M', memWhere: 'Ray’s Records, 1985', memWho: 'Mom', memories: 'First dance', sleeveCondition: 'Good', pressing: 'First pressing' });
    assert.deepStrictEqual([r.memWhere, r.memWho, r.memories, r.sleeveCondition, r.pressing], ['Ray’s Records, 1985', 'Mom', 'First dance', 'Good', 'First pressing']);
  });

  await t('restores a backup into a fresh computer', () => {
    const s = new Store(dir, fakeCrypt);
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
    const dest = s.backupTo(out);
    const fresh = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'new-')), fakeCrypt);
    assert.strictEqual(fresh.restoreFrom(dest), s.all().length);
    assert.throws(() => fresh.restoreFrom(os.tmpdir()), /ENOENT|backup/);
  });

  await t('missing prices stay missing (no more $0)', () => {
    // (sanitizeRecord is imported at the top)
    const r = sanitizeRecord({ title: 'Elvis', prices: { nm: null, vgp: undefined, vg: '', g: 0, lowest: 0, forSale: 0, anyLowest: 7.5, note: 'needsSeller' } });
    assert.deepStrictEqual([r.prices.nm, r.prices.vgp, r.prices.vg, r.prices.g, r.prices.lowest, r.prices.anyLowest], [null, null, null, null, null, 7.5]);
    assert.strictEqual(r.prices.forSale, 0);
    assert.strictEqual(r.prices.note, 'needsSeller');
  });

  await t('repairs $0 values saved by version 1.0.0 when loading', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'old-'));
    fs.writeFileSync(path.join(d, 'records.json'), JSON.stringify({ version: 1, records: [{ id: 'a', title: 'Elvis', prices: { nm: 0, vgp: 0, vg: 0, g: 0, lowest: 0, forSale: 0 } }], settings: {}, secrets: {} }));
    const s = new Store(d, fakeCrypt);
    assert.strictEqual(s.all()[0].prices.vgp, null);
    assert.strictEqual(s.all()[0].prices.lowest, null);
  });

  await t('survives a damaged save file by using the spare copy', () => {
    const s = new Store(dir, fakeCrypt);
    s.upsert({ title: 'Spare test' });
    s.upsert({ title: 'Second' });
    fs.writeFileSync(path.join(dir, 'records.json'), '{ broken');
    const s2 = new Store(dir, fakeCrypt);
    assert.ok(s2.all().some(r => r.title === 'Spare test'));
  });

  console.log('\n' + passed + ' tests passed' + (process.exitCode ? ', some FAILED' : ''));
})();
