'use strict';
// A small, dependency-free .zip writer and reader, used for the automatic backup files.
// Pictures are stored as they are (they are already compressed); the record list is compressed.
// Works on the Node version inside Electron 22, and never blocks the screen: everything is async.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { promisify } = require('util');
const deflateRaw = promisify(zlib.deflateRaw);
const inflateRaw = promisify(zlib.inflateRaw);

const TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function dosTime(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  };
}

/**
 * entries: [{ name: 'records.json', data: Buffer } | { name: 'covers/x.jpg', file: '/abs/path' }]
 * Writes to dest + '.part' first and renames when complete, so a half-written backup never
 * replaces a good one. Returns { bytes, count }.
 */
async function writeZip(dest, entries, onProgress) {
  if (entries.length > 65000) throw new Error('Too many files for one backup file.');
  const part = dest + '.part';
  const fh = await fs.promises.open(part, 'w');
  const central = [];
  let offset = 0;
  const { time, date } = dosTime(new Date());
  try {
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      let raw;
      try { raw = e.data || await fs.promises.readFile(e.file); }
      catch (err) { continue; } // a picture that has gone missing is simply left out
      const compress = !/\.(jpe?g|png|gif|webp)$/i.test(e.name) && raw.length > 64;
      const body = compress ? await deflateRaw(raw, { level: 6 }) : raw;
      const crc = crc32(raw);
      const name = Buffer.from(e.name, 'utf8');
      if (offset + body.length + 30 + name.length > 0xFFFFFFF0) throw new Error('The backup is too large for one file.');
      const h = Buffer.alloc(30);
      h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6);
      h.writeUInt16LE(compress ? 8 : 0, 8); h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12);
      h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(raw.length, 22);
      h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
      await fh.write(h); await fh.write(name); await fh.write(body);
      central.push({ name, crc, comp: body.length, size: raw.length, method: compress ? 8 : 0, offset });
      offset += 30 + name.length + body.length;
      if (onProgress && i % 200 === 0) onProgress(i, entries.length);
    }
    const cdStart = offset;
    for (const c of central) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(20, 6); h.writeUInt16LE(0x0800, 8);
      h.writeUInt16LE(c.method, 10); h.writeUInt16LE(time, 12); h.writeUInt16LE(date, 14);
      h.writeUInt32LE(c.crc, 16); h.writeUInt32LE(c.comp, 20); h.writeUInt32LE(c.size, 24);
      h.writeUInt16LE(c.name.length, 28); h.writeUInt32LE(c.offset, 42);
      await fh.write(h); await fh.write(c.name);
      offset += 46 + c.name.length;
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length, 8); end.writeUInt16LE(central.length, 10);
    end.writeUInt32LE(offset - cdStart, 12); end.writeUInt32LE(cdStart, 16);
    await fh.write(end);
    offset += 22;
  } finally {
    await fh.close();
  }
  await fs.promises.rename(part, dest);
  return { bytes: offset, count: central.length };
}

/** Reads the list of files in a zip made by writeZip (or any plain zip without ZIP64). */
async function readZip(file) {
  const buf = await fs.promises.readFile(file);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('That file is not a backup file (.zip).');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('The backup file is damaged.');
    const method = buf.readUInt16LE(p + 10), comp = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    entries.push({ name, method, comp, size, local, crc: buf.readUInt32LE(p + 16) });
    p += 46 + nlen + xlen + clen;
  }
  async function read(e) {
    const ln = buf.readUInt16LE(e.local + 26), lx = buf.readUInt16LE(e.local + 28);
    const start = e.local + 30 + ln + lx;
    const body = buf.slice(start, start + e.comp);
    const out = e.method === 8 ? await inflateRaw(body) : e.method === 0 ? Buffer.from(body) : null;
    if (!out) throw new Error('The backup file uses a format this app cannot read.');
    if (crc32(out) !== e.crc) throw new Error('The backup file is damaged (' + e.name + ').');
    return out;
  }
  return { entries, read };
}

module.exports = { writeZip, readZip, crc32 };
