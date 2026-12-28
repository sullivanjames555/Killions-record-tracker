'use strict';
// Full-length recordings from the Internet Archive (archive.org). Its search and file lists are public:
// no account, no key. Many 78s and 1950s-60s singles are there in full, as digitized from the original discs
// (the Great 78 Project and others). Items that are only lent to signed-in readers are left out.
const CI = require('../renderer/csvimport');

const IA = 'https://archive.org';
let PACE = true;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let last = 0;
async function polite(fn) { // about one request a second, so the archive is never strained
  if (PACE) { const wait = last + 1000 - Date.now(); if (wait > 0) await sleep(wait); last = Date.now(); }
  return fn();
}
const phrase = s => '"' + String(s).replace(/["\\]/g, ' ').replace(/\s+/g, ' ').trim() + '"';
const words = s => String(s || '').replace(/^the\s+/i, '').replace(/[^\p{L}\p{N}' ]+/gu, ' ').split(/\s+/).filter(w => w.length > 1);
const first = v => (Array.isArray(v) ? v[0] : v) || '';
const arr = v => (Array.isArray(v) ? v : v ? [v] : []);
const songTitle = t => String(t || '').replace(/\s*\/.*$/, '').replace(/\s*\(.*?\)\s*$/, '').trim(); // "A-side / B-side" → A-side

function score(rec, d) {
  const t = CI.similarity(songTitle(rec.title), first(d.title));
  const a = rec.artist ? CI.similarity(rec.artist, first(d.creator)) : 0.5;
  let s = t * 60 + a * 35;
  const coll = arr(d.collection).join(' ');
  if (/georgeblood|78rpm|45rpm/i.test(coll)) s += 4; // transfers of the original records
  if (rec.year && String(d.date || '').startsWith(rec.year)) s += 3;
  return Math.round(s);
}

async function search(rec, getJSON) {
  const title = songTitle(rec.title);
  if (!title) return [];
  const fl = ['identifier', 'title', 'creator', 'date', 'collection', 'access-restricted-item'].map(f => '&fl[]=' + f).join('');
  const base = 'title:(' + phrase(title) + ') AND mediatype:(audio) AND NOT access-restricted-item:(true)';
  const aw = words(rec.artist).slice(0, 3);
  const queries = aw.length ? [base + ' AND creator:(' + aw.join(' AND ') + ')', base] : [base];
  for (const q of queries) {
    const url = IA + '/advancedsearch.php?q=' + encodeURIComponent(q) + fl + '&rows=15&output=json';
    const j = await polite(() => getJSON(url));
    const docs = ((j && j.response && j.response.docs) || []).filter(d => d.identifier && String(d['access-restricted-item']) !== 'true');
    const found = docs.map(d => ({
      id: String(d.identifier), title: String(first(d.title)), artist: String(first(d.creator)), date: String(first(d.date)).slice(0, 10),
      from78: /georgeblood|78rpm/i.test(arr(d.collection).join(' ')), score: score(rec, d)
    })).filter(d => d.score >= 45).sort((a, b) => b.score - a.score).slice(0, 8);
    if (found.length) return found;
  }
  return [];
}

// The playable songs in one item: its MP3s (the main transfer first, not the alternative "_78_" takes).
async function files(id, songTitleWanted, getJSON) {
  if (!/^[A-Za-z0-9._-]+$/.test(id)) throw new Error('That recording could not be opened.');
  const j = await polite(() => getJSON(IA + '/metadata/' + encodeURIComponent(id) + '/files'));
  const mp3s = ((j && j.result) || []).filter(f => /\.mp3$/i.test(f.name || ''));
  const main = mp3s.filter(f => !/(^|\/)_/.test(f.name));
  const list = main.length ? main : mp3s; // some transfers only have the "_78_" files
  const seen = new Set();
  const tracks = list.filter(f => { const k = f.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).map(f => ({
    name: f.name, title: String(f.title || f.name.replace(/\.mp3$/i, '').replace(/^\d+\s*[-.]\s*/, '')), length: Number(f.length) || 0,
    url: IA + '/download/' + encodeURIComponent(id) + '/' + f.name.split('/').map(encodeURIComponent).join('/')
  }));
  const want = songTitle(songTitleWanted);
  if (want) tracks.sort((a, b) => CI.similarity(want, b.title) - CI.similarity(want, a.title));
  return tracks.slice(0, 20);
}

module.exports = { search, files, songTitle, setPacing: on => { PACE = !!on; } };
