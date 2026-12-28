'use strict';
// Keeps the collection in one JSON file plus a folder of cover pictures.
// Everything lives in the user's own AppData folder, so it works offline.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeZip, readZip } = require('./zip');
const CsvImport = require('../renderer/csvimport');
const ZIP_NAME = /^Killion's Record Shelf backup \d{4}-\d{2}-\d{2}( \d{4})?\.zip$/;

const EMPTY = { version: 1, records: [], trash: [], settings: { textSize: 1, claudeModel: 'claude-sonnet-5-5', recordType: 'vinyl', layout: 'grid', sort: 'recent', preview: false }, secrets: {} };
const KEEP_TRASH_DAYS = 30;
const KEEP_AUTO_BACKUPS = 14;

class Store {
  constructor(dataDir, crypt) {
    this.dataDir = dataDir;
    this.coversDir = path.join(dataDir, 'covers');
    this.file = path.join(dataDir, 'records.json');
    this.crypt = crypt || null; // { encrypt(str)->base64, decrypt(base64)->str } or null
    fs.mkdirSync(this.coversDir, { recursive: true });
    this.data = this._read();
  }

  _read() {
    for (const f of [this.file, this.file + '.bak']) {
      try {
        const d = JSON.parse(fs.readFileSync(f, 'utf8'));
        if (d && Array.isArray(d.records)) {
          // Re-clean every record on load (also repairs values saved as $0 by version 1.0.0).
          return { ...EMPTY, ...d, records: d.records.map(sanitizeRecord), trash: Array.isArray(d.trash) ? d.trash : [], settings: { ...EMPTY.settings, ...(d.settings || {}) }, secrets: d.secrets || {} };
        }
      } catch (e) { /* try the backup copy next */ }
    }
    return JSON.parse(JSON.stringify(EMPTY));
  }

  // Write within a second, gathering many quick changes into one write.
  saveSoon(ms = 1200) {
    this.dirty = true;
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; if (this.dirty) this.save(); }, ms);
  }

  flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.dirty) this.save();
  }

  save() {
    this.dirty = false;
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1), 'utf8');
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak');
    fs.renameSync(tmp, this.file);
  }

  // ---- records ----
  all() { return this.data.records; }

  upsert(rec, opts = {}) {
    const clean = sanitizeRecord(rec);
    const i = this.data.records.findIndex(r => r.id === clean.id);
    if (i >= 0) this.data.records[i] = { ...this.data.records[i], ...clean, updatedAt: new Date().toISOString() };
    else this.data.records.unshift({ ...clean, addedAt: clean.addedAt || new Date().toISOString() });
    if (!opts.noSave) this.save();
    return this.data.records.find(r => r.id === clean.id);
  }

  // Removing a record moves it to a trash for 30 days, so "Undo" can bring it back with its pictures.
  remove(id) {
    this.flush();
    const r = this.data.records.find(x => x.id === id);
    if (!r) return null;
    this.data.records = this.data.records.filter(x => x.id !== id);
    this.data.trash.unshift({ ...r, deletedAt: new Date().toISOString() });
    this.save();
    return r.id;
  }

  undoRemove(id) {
    const t = this.data.trash.find(x => x.id === id);
    if (!t) return null;
    this.data.trash = this.data.trash.filter(x => x.id !== id);
    const { deletedAt, ...rec } = t;
    this.data.records.unshift(sanitizeRecord(rec));
    this.save();
    return this.data.records[0];
  }

  emptyOldTrash() {
    const cut = Date.now() - KEEP_TRASH_DAYS * 86400000;
    const old = this.data.trash.filter(t => Date.parse(t.deletedAt) < cut);
    if (!old.length) return 0;
    this.data.trash = this.data.trash.filter(t => Date.parse(t.deletedAt) >= cut);
    this.save();
    for (const r of old) for (const f of pictureFiles(r)) this.deleteCover(f);
    return old.length;
  }

  // ---- covers ----
  coverPath(name) {
    if (!name || !/^[A-Za-z0-9_.-]+$/.test(name)) return null;
    return path.join(this.coversDir, name);
  }

  writeCover(buffer, ext) {
    const safeExt = /^(jpg|jpeg|png|webp|gif)$/i.test(ext || '') ? ext.toLowerCase().replace('jpeg', 'jpg') : 'jpg';
    const name = crypto.randomBytes(8).toString('hex') + '.' + safeExt;
    fs.writeFileSync(path.join(this.coversDir, name), buffer);
    return name;
  }

  deleteCover(name) {
    const p = this.coverPath(name);
    if (!p) return;
    if (this.data.records.concat(this.data.trash).some(r => pictureFiles(r).includes(name))) return;
    try { fs.unlinkSync(p); } catch (e) { /* already gone */ }
  }

  // Remove pictures that no record uses (left over from cancelled look-ups).
  cleanOrphans(maxAgeMs = 24 * 3600 * 1000) {
    const used = new Set();
    for (const r of this.data.records.concat(this.data.trash)) for (const f of pictureFiles(r)) used.add(f);
    let n = 0;
    for (const f of fs.readdirSync(this.coversDir)) {
      if (used.has(f)) continue;
      const p = path.join(this.coversDir, f);
      try { if (Date.now() - fs.statSync(p).mtimeMs > maxAgeMs) { fs.unlinkSync(p); n++; } } catch (e) { /* skip */ }
    }
    return n;
  }

  // ---- settings & keys ----
  publicSettings() {
    return {
      ...this.data.settings,
      backupStatus: this.data.backupStatus || null,
      hasDiscogs: !!this.getSecret('discogsToken'),
      hasClaude: !!this.getSecret('anthropicKey'),
      dataDir: this.dataDir
    };
  }

  setSettings(s) {
    const allowed = ['textSize', 'claudeModel', 'voiceRate', 'recordType', 'layout', 'sort', 'preview', 'backupDir', 'backupKeep'];
    for (const k of allowed) if (s[k] !== undefined) this.data.settings[k] = s[k];
    if (s.discogsToken !== undefined) this.setSecret('discogsToken', String(s.discogsToken).trim());
    if (s.anthropicKey !== undefined) this.setSecret('anthropicKey', String(s.anthropicKey).trim());
    this.save();
    return this.publicSettings();
  }

  setSecret(k, v) {
    if (!v) { delete this.data.secrets[k]; return; }
    this.data.secrets[k] = this.crypt ? { enc: this.crypt.encrypt(v) } : { plain: v };
  }

  getSecret(k) {
    const s = this.data.secrets[k];
    if (!s) return '';
    try { return s.enc ? this.crypt.decrypt(s.enc) : (s.plain || ''); } catch (e) { return ''; }
  }

  // ---- automatic backups: a copy of the record list once a day, the last 14 kept ----
  autoBackup() {
    const dir = path.join(this.dataDir, 'Automatic backups');
    fs.mkdirSync(dir, { recursive: true });
    const today = new Date().toISOString().slice(0, 10);
    const file = path.join(dir, 'records ' + today + '.json');
    if (!fs.existsSync(file) && this.data.records.length) {
      const copy = JSON.parse(JSON.stringify(this.data));
      copy.secrets = {};
      fs.writeFileSync(file, JSON.stringify(copy), 'utf8');
    }
    const all = fs.readdirSync(dir).filter(f => /^records \d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse();
    for (const f of all.slice(KEEP_AUTO_BACKUPS)) { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* skip */ } }
  }

  listAutoBackups() {
    const dir = path.join(this.dataDir, 'Automatic backups');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter(f => /^records \d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse().map(f => {
      let count = null;
      try { count = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).records.length; } catch (e) { /* unreadable */ }
      return { file: f, date: f.slice(8, 18), count };
    });
  }

  restoreAutoBackup(file) {
    if (!/^records \d{4}-\d{2}-\d{2}\.json$/.test(file)) throw new Error('That backup could not be found.');
    const d = JSON.parse(fs.readFileSync(path.join(this.dataDir, 'Automatic backups', file), 'utf8'));
    if (!d || !Array.isArray(d.records)) throw new Error('That backup could not be read.');
    this.flush();
    // keep today's list as a safety copy before replacing it
    fs.copyFileSync(this.file, path.join(this.dataDir, 'Automatic backups', 'before restore ' + Date.now() + '.json.bak'));
    this.data.records = d.records.map(sanitizeRecord);
    this.data.settings = { ...this.data.settings, ...(d.settings || {}) };
    this.save();
    return this.data.records.length;
  }

  // ---- backup files (.zip) in a folder of the owner's choosing, e.g. Documents on the computer ----
  async zipBackup(dir, keep = 5, onProgress) {
    this.flush();
    fs.mkdirSync(dir, { recursive: true });
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    let name = "Killion's Record Shelf backup " + day + '.zip';
    if (fs.existsSync(path.join(dir, name))) name = "Killion's Record Shelf backup " + day + ' ' + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0') + '.zip';
    const copy = JSON.parse(JSON.stringify(this.data));
    copy.secrets = {};          // keys never go into backups
    delete copy.backupStatus;
    const entries = [{ name: 'records.json', data: Buffer.from(JSON.stringify(copy), 'utf8') }];
    const pics = new Set();
    for (const r of this.data.records.concat(this.data.trash)) for (const f of pictureFiles(r)) pics.add(f);
    for (const f of pics) { const p = this.coverPath(f); if (p) entries.push({ name: 'covers/' + f, file: p }); }
    const res = await writeZip(path.join(dir, name), entries, onProgress);
    const old = fs.readdirSync(dir).filter(f => ZIP_NAME.test(f)).sort().reverse().slice(Math.max(1, keep));
    for (const f of old) { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* leave it */ } }
    this.data.backupStatus = { at: now.toISOString(), file: path.join(dir, name), bytes: res.bytes, records: this.data.records.length, error: '' };
    this.save();
    return this.data.backupStatus;
  }

  noteBackupError(message) {
    this.data.backupStatus = { ...(this.data.backupStatus || {}), errorAt: new Date().toISOString(), error: message };
    this.save();
  }

  async restoreZip(file) {
    const z = await readZip(file);
    const rj = z.entries.find(e => e.name === 'records.json');
    if (!rj) throw new Error('That file is not a Killion\'s Record Shelf backup.');
    const d = JSON.parse((await z.read(rj)).toString('utf8'));
    if (!d || !Array.isArray(d.records)) throw new Error('That backup could not be read.');
    this.flush();
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.before-restore');
    for (const e of z.entries) {
      const m = /^covers\/([A-Za-z0-9_.-]+)$/.exec(e.name);
      if (!m) continue;
      const dest = path.join(this.coversDir, m[1]);
      if (!fs.existsSync(dest)) fs.writeFileSync(dest, await z.read(e));
    }
    const keepSecrets = this.data.secrets;
    const keepBackup = { backupDir: this.data.settings.backupDir, backupKeep: this.data.settings.backupKeep };
    this.data = { ...EMPTY, ...d, secrets: keepSecrets, backupStatus: this.data.backupStatus,
      records: d.records.map(sanitizeRecord), trash: Array.isArray(d.trash) ? d.trash : [],
      settings: { ...EMPTY.settings, ...(d.settings || {}), ...keepBackup } };
    this.save();
    return this.data.records.length;
  }

  // ---- backup ----
  backupTo(folder) {
    this.flush();
    const stamp = new Date().toISOString().slice(0, 10);
    const dest = path.join(folder, 'Killion\'s Record Shelf backup ' + stamp);
    fs.mkdirSync(path.join(dest, 'covers'), { recursive: true });
    const copy = JSON.parse(JSON.stringify(this.data));
    copy.secrets = {}; // keys are tied to this computer; never copy them out
    fs.writeFileSync(path.join(dest, 'records.json'), JSON.stringify(copy, null, 1), 'utf8');
    for (const f of fs.readdirSync(this.coversDir)) fs.copyFileSync(path.join(this.coversDir, f), path.join(dest, 'covers', f));
    return dest;
  }

  restoreFrom(folder) {
    const src = path.join(folder, 'records.json');
    const d = JSON.parse(fs.readFileSync(src, 'utf8'));
    if (!d || !Array.isArray(d.records)) throw new Error('That folder does not hold a record backup.');
    const coversSrc = path.join(folder, 'covers');
    if (fs.existsSync(coversSrc)) {
      for (const f of fs.readdirSync(coversSrc)) {
        if (/^[A-Za-z0-9_.-]+$/.test(f)) fs.copyFileSync(path.join(coversSrc, f), path.join(this.coversDir, f));
      }
    }
    const keepSecrets = this.data.secrets;
    this.data = { ...EMPTY, ...d, settings: { ...EMPTY.settings, ...(d.settings || {}) }, secrets: keepSecrets };
    this.data.records = this.data.records.map(sanitizeRecord);
    this.save();
    return this.data.records.length;
  }
}

const STR = ['id', 'list', 'title', 'artist', 'year', 'label', 'catno', 'barcode', 'country', 'format', 'mbid', 'rgid',
  'discogsId', 'coverFront', 'coverBack', 'userPhoto', 'coverSource', 'condition', 'sleeveCondition', 'notes', 'paid', 'myValue',
  'importStatus', 'addedAt', 'memWhere', 'memWho', 'memories', 'pressing', 'valueTriedAt', 'valueTriedNote', 'backSource',
  'chart', 'chartPeak', 'musicType', 'oldCondition', 'oldSleeveCondition', 'oldValue', 'oldNotes', 'notesParsed', 'coverTriedAt', 'sleeveValue', 'listenId', 'listenFile', 'listenTitle'];

// Every picture file a record uses: reference artwork, its back, and the owner's own photos.
function pictureFiles(r) {
  return [r.coverFront, r.coverBack, r.userPhoto].concat(Array.isArray(r.photos) ? r.photos : []).filter(Boolean);
}

// His own photos always come first; pictures found online are kept separately (coverFront / coverBack)
// and are never allowed to replace his. Older versions stored his photo in coverFront: move it across.
function movePhotos(r) {
  const photos = Array.isArray(r.photos) ? r.photos.slice() : [];
  if (r.coverSource === 'photo' && r.coverFront) { if (!photos.includes(r.coverFront)) photos.unshift(r.coverFront); r.coverFront = ''; r.coverSource = ''; }
  if (r.backSource === 'photo' && r.coverBack) { if (!photos.includes(r.coverBack)) photos.push(r.coverBack); r.coverBack = ''; r.backSource = ''; }
  if (r.userPhoto) { if (!photos.includes(r.userPhoto)) photos.unshift(r.userPhoto); r.userPhoto = ''; }
  r.photos = photos;
}

function sanitizeRecord(input) {
  const r = { ...input };
  movePhotos(r);
  CsvImport.applyOldNotes(r); // "Record condition: Excellent", "Billboard: peaked at #12" ... become fields (once)
  const out = {};
  for (const k of STR) if (r[k] !== undefined && r[k] !== null) out[k] = String(r[k]).slice(0, 4000);
  out.id = out.id || crypto.randomBytes(8).toString('hex');
  out.list = out.list === 'wish' ? 'wish' : 'collection';
  out.haveCover = r.haveCover === true ? true : r.haveCover === false ? false : null;
  out.tracks = Array.isArray(r.tracks) ? r.tracks.slice(0, 200).map(t => ({
    side: String(t.side || ''), pos: String(t.pos || ''), title: String(t.title || ''), length: String(t.length || '')
  })) : [];
  out.photos = Array.isArray(r.photos) ? r.photos.filter(f => typeof f === 'string' && /^[A-Za-z0-9_.-]+$/.test(f)).slice(0, 40) : [];
  out.credits = Array.isArray(r.credits) ? r.credits.slice(0, 100).map(c => ({ role: String(c.role || ''), name: String(c.name || '') })) : [];
  const p = r.prices;
  out.prices = p && typeof p === 'object' ? {
    nm: price(p.nm), vgp: price(p.vgp), vg: price(p.vg), g: price(p.g),
    lowest: price(p.lowest), forSale: num(p.forSale), anyLowest: price(p.anyLowest), anyForSale: num(p.anyForSale),
    currency: String(p.currency || 'USD').slice(0, 3), checkedAt: String(p.checkedAt || ''), note: String(p.note || '').slice(0, 200),
    sleeve: p.sleeve === 'yes' || p.sleeve === 'no' ? p.sleeve : ''
  } : null;
  return out;
}
// Missing must stay missing: Number(null) is 0, which showed up as "$0".
function num(v) { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; }
function price(v) { const n = num(v); return n !== null && n > 0 ? n : null; }

module.exports = { Store, sanitizeRecord, pictureFiles };
