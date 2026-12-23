// Krishna Music — Saavn worker API (Krishna's own Cloudflare Worker, no API key)
// GET /api/search?q=  -> { tracks: [{ id, title, artist, duration, artworkURL, albumArtworkURL }] }
// GET /api/stream?id= -> { url, format, quality: "320kbps", ... }
import { dedupe } from './utils.js';

export const API = 'https://saavn-extension.work06731.workers.dev';

async function getJSON(path) {
  const r = await fetch(API + path);
  if (!r.ok) throw new Error('API ' + r.status);
  return r.json();
}

export async function search(q) {
  const d = await getJSON('/api/search?q=' + encodeURIComponent(q));
  return dedupe(d.tracks || []);
}

/** Wider search for the search page: merge a few query variants, deduped. */
export async function searchMulti(q) {
  const lists = await Promise.all([q, q + ' songs', q + ' hits'].map(v => search(v).catch(() => [])));
  let out = dedupe(lists.flat());
  if (out.length < 15) {
    try { out = dedupe([...out, ...await search('best of ' + q)]); } catch (e) { /* keep what we have */ }
  }
  return out;
}

const JUNK = /\b(evil eye|sped(?:\s*up)?|slowed|reverb|nightcore|trending version|8d(?: audio)?|8-?bit|bass(?: boosted)?|lo-?fi(?: version)?|remix version|cover|karaoke|instrumental|ringtone|mashup|dj remix|nursery|rhyme|piano version|originally perf\w+|christmas|jingle)\b/i;
export const cleanEnglish = list => (list || []).filter(t =>
  !JUNK.test(t.title || '') && !/hindi|punjabi/i.test(t.artist || ''));

/** Curated English hits — seed with known songs so results stay genuinely English. */
export async function englishList() {
  const qs = ['Shape of You', 'Levitating', 'Blinding Lights', 'Believer', 'english hits', 'hollywood songs'];
  const lists = await Promise.all(qs.map(q => search(q).catch(() => [])));
  return cleanEnglish(dedupe(lists.flat())).slice(0, 12);
}

/** Resolve a playable stream URL (+ quality label) for a track id. */
export async function stream(id) {
  const d = await getJSON('/api/stream?id=' + encodeURIComponent(id));
  if (!d.url) throw new Error('No stream URL');
  return { url: d.url, quality: d.quality || d.streamQuality || '' };
}
