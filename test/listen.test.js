// Internet Archive look-ups, with made-up answers (no internet needed)
const assert = require('assert');
const Listen = require('../src/listen');
Listen.setPacing(false);
let passed = 0;
const t = async (name, fn) => { await fn(); passed++; console.log('  ✓ ' + name); };
(async () => {
  const docs = [
    { identifier: '78_hound-dog_elvis-presley_gbia0001', title: 'Hound Dog', creator: ['Elvis Presley', 'Leiber'], date: '1956', collection: ['georgeblood', '78rpm'] },
    { identifier: 'houndog-cover', title: 'Hound Dog', creator: 'The Bar Band', date: '2004', collection: ['opensource_audio'] },
    { identifier: 'locked', title: 'Hound Dog', creator: 'Elvis Presley', 'access-restricted-item': 'true' },
    { identifier: 'other', title: 'Heartbreak Hotel', creator: 'Elvis Presley' }
  ];
  const urls = [];
  const fake = url => { urls.push(url); if (url.includes('advancedsearch')) return Promise.resolve({ response: { docs: url.includes('creator') ? docs : [] } });
    return Promise.resolve({ result: [
      { name: '_78_hound-dog_restored.mp3', format: 'VBR MP3', title: 'Hound Dog (alt)', length: '140' },
      { name: 'Dont Be Cruel - Elvis Presley.mp3', format: 'VBR MP3', title: "Don't Be Cruel", length: '122.4' },
      { name: 'Hound Dog - Elvis Presley.mp3', format: 'VBR MP3', title: 'Hound Dog', length: '135.1' },
      { name: 'Hound Dog - Elvis Presley.flac', format: 'Flac' }, { name: 'cover.jpg', format: 'JPEG' }] }); };
  await t('finds the original 78 first, leaves out locked items and other songs', async () => {
    const m = await Listen.search({ title: 'Hound Dog / Don’t Be Cruel', artist: 'Elvis Presley', year: '1956' }, fake);
    assert.strictEqual(m[0].id, '78_hound-dog_elvis-presley_gbia0001');
    assert.strictEqual(m[0].from78, true);
    assert.ok(m[0].score >= 88, 'confident enough to play straight away: ' + m[0].score);
    assert.ok(!m.find(x => x.id === 'locked') && !m.find(x => x.id === 'other'));
    assert.ok(m.find(x => x.id === 'houndog-cover').score < 88, 'a different artist must be chosen by hand');
    assert.ok(decodeURIComponent(urls[0]).includes('title:("Hound Dog")'), 'searches the A-side title');
  });
  await t('lists the songs as MP3s, the asked-for song first, no alternative takes', async () => {
    const f = await Listen.files('78_hound-dog_elvis-presley_gbia0001', 'Hound Dog', fake);
    assert.deepStrictEqual(f.map(x => x.title), ['Hound Dog', "Don't Be Cruel"]);
    assert.strictEqual(f[0].url, 'https://archive.org/download/78_hound-dog_elvis-presley_gbia0001/Hound%20Dog%20-%20Elvis%20Presley.mp3');
    assert.strictEqual(f[0].length, 135.1);
  });
  await t('uses the "_78_" files when those are all there is', async () => {
    const only = () => Promise.resolve({ result: [{ name: '_78_x_restored.mp3', format: 'VBR MP3', title: 'X' }] });
    assert.strictEqual((await Listen.files('abc', 'X', only)).length, 1);
  });
  await t('nothing found, and odd ids are refused', async () => {
    assert.deepStrictEqual(await Listen.search({ title: 'Nothing Like It', artist: '' }, () => Promise.resolve({ response: { docs: [] } })), []);
    await assert.rejects(Listen.files('../etc', 'x', fake), /could not be opened/);
  });
  console.log(passed + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });
