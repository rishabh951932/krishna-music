// Krishna Music — Saavn worker API (Krishna's own Cloudflare Worker, no API key)
// GET /api/search?q=  -> { tracks: [{ id, title, artist, duration, artworkURL, albumArtworkURL }] }
// GET /api/stream?id= -> { url, format, quality: "320kbps", ... }
import { dedupe } from './utils.js?v=4';

export const API = 'https://saavn-extension.work06731.workers.dev';

const TIMEOUT_MS = 6000;
const cache = new Map(); // path -> Promise (in-flight dedupe + result cache)

async function fetchJSON(path) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(API + path, { signal: ctrl.signal });
    if (!r.ok) throw new Error('API ' + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}

function getJSON(path) {
  if (!cache.has(path)) {
    const p = fetchJSON(path).catch(e => { cache.delete(path); throw e; });
    cache.set(path, p);
  }
  return cache.get(path);
}

export async function search(q) {
  const d = await getJSON('/api/search?q=' + encodeURIComponent(q));
  return dedupe(d.tracks || []);
}

const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Rank user-search results: artist match first, then title match, then rest.
 *  Also moves the matched artist to the end of the artist string so the
 *  displayed (last-two) artist credit actually shows who was searched for. */
export function rankTracks(list, q) {
  const phrase = norm(q), tokens = phrase.split(' ').filter(Boolean);
  const score = t => {
    const artist = norm(t.artist), title = norm(t.title);
    let s = 0;
    if (artist.includes(phrase)) s += 100;
    else if (tokens.every(w => artist.includes(w))) s += 80;
    else if (tokens.some(w => artist.includes(w))) s += 40;
    if (title.includes(phrase)) s += 60;
    else if (tokens.every(w => title.includes(w))) s += 30;
    return s;
  };
  return list.map((t, i) => {
    let artist = t.artist;
    const parts = (artist || '').split(',').map(x => x.trim()).filter(Boolean);
    const hit = parts.findIndex(a => tokens.some(w => norm(a).includes(w)));
    if (hit > -1 && parts.length > 2) { const [m] = parts.splice(hit, 1); parts.push(m); artist = parts.join(', '); }
    return { t: { ...t, artist }, i, s: score(t) };
  }).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.t);
}

/** User search: one fast query first; only widen (in parallel) if too few. */
export async function searchMulti(q) {
  let out = await search(q);
  if (out.length < 12) {
    const more = await Promise.all(['best of ' + q, q + ' songs'].map(v => search(v).catch(() => [])));
    out = dedupe([...out, ...more.flat()]);
  }
  return rankTracks(out, q);
}

const JUNK = /\b(evil eye|sped(?:\s*up)?|slowed|reverb|nightcore|trending version|8d(?: audio)?|8-?bit|bass(?: boosted)?|lo-?fi(?: version)?|remix version|cover|karaoke|instrumental|ringtone|mashup|dj remix|nursery|rhyme|piano version|originally perf\w+|christmas|jingle)\b/i;
export const cleanEnglish = list => (list || []).filter(t =>
  !JUNK.test(t.title || '') && !/hindi|punjabi/i.test(t.artist || ''));

/** Curated English hits — few parallel seed queries (cached), genuinely English. */
export async function englishList() {
  const qs = ['Shape of You', 'Blinding Lights', 'Levitating', 'Believer', 'Perfect Ed Sheeran', 'Senorita'];
  const lists = await Promise.all(qs.map(q => search(q).catch(() => [])));
  return cleanEnglish(dedupe(lists.flat())).slice(0, 12);
}

/** Resolve a playable stream URL (+ quality label) for a track id. */
export async function stream(id) {
  const d = await getJSON('/api/stream?id=' + encodeURIComponent(id));
  if (!d.url) throw new Error('No stream URL');
  return { url: d.url, quality: d.quality || d.streamQuality || '' };
}
