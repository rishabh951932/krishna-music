// Wavely — shared utilities & SVG icons
export const $ = id => document.getElementById(id);
export const esc = s => (s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const fmt = s => (!s || isNaN(s)) ? '0:00' : Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
// Artist strings from the API list lyricists/composers first — show the last two (usually singers).
export const dispArtist = s => {
  const a = (s || '').split(/,|&/).map(x => x.trim()).filter(Boolean);
  return a.slice(-2).join(', ') || s || 'Unknown artist';
};
const norm = s => (s || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const SUFFIX = /\s+(trending version|lo\s?fi( version)?|slowed(\s*(and|\+)?\s*reverb)?|sped\s?up|reverb|nightcore|remix( version)?|reprise|version|cv|cover|unplugged|acoustic|instrumental|karaoke|8d( audio)?|bass boosted|dj remix|mashup|official|audio|video|lyrical|full song|hd|4k)$/;
const normTitle = s => {
  let t = norm((s || '').replace(/["\u201c\u201d'\u2018\u2019]/g, '')
    .replace(/\s*[-\u2013\u2014|:]\s*(from|feat\.?|ft\.?|featuring)\b.*$/i, '')
    .replace(/\b(from|feat\.?|ft\.?|featuring)\b.*$/i, ''));
  while (SUFFIX.test(t)) t = t.replace(SUFFIX, '').trim(); // "Vaaroon Trending Version" -> "vaaroon"
  return t;
};
// Artist identity keys: full name + first token of each credited name
// ("Arijit Singh" and "Arijit" match; "Kishore Kumar" vs "Sonu Kumar" don't).
const artistKeys = s => {
  const keys = new Set();
  for (const a of (s || '').split(/,|&|\band\b|\bfeat\.?\b|\bft\.?\b/i)) {
    const n = norm(a); if (!n) continue;
    keys.add(n); keys.add(n.split(' ')[0]);
  }
  return keys;
};
/** Remove duplicate tracks: same id, or same normalized title by a shared
 *  artist (near-duplicates like "Senorita" / "Senorita_CV" collapse, while
 *  same-title songs by different artists are kept). First occurrence wins. */
export function dedupe(list) {
  const seenIds = new Set(), seen = [], out = [];
  for (const t of list || []) {
    if (!t || !t.id || seenIds.has(t.id)) continue;
    const title = normTitle(t.title), keys = artistKeys(t.artist);
    const dup = title && seen.some(x => x.title === title &&
      (!x.keys.size || !keys.size || [...keys].some(k => x.keys.has(k))));
    if (dup) continue;
    seenIds.add(t.id); seen.push({ title, keys }); out.push(t);
  }
  return out;
}
/** One track per normalized title (first wins) — for rows where the same
 *  song by many cover artists would otherwise fill the whole row. */
export function dedupeTitles(list) {
  const seen = new Set(), out = [];
  for (const t of list || []) {
    if (!t || !t.id) continue;
    const k = normTitle(t.title) || t.id;
    if (seen.has(k)) continue;
    seen.add(k); out.push(t);
  }
  return out;
}
let toastTimer;
export function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
export const P = {
  home: 'M12 3l9 8h-3v9a1 1 0 0 1-1 1h-4v-6h-2v6H7a1 1 0 0 1-1-1v-9H3z',
  search: 'M10 2a8 8 0 1 0 4.9 14.3l5 5 1.4-1.4-5-5A8 8 0 0 0 10 2zm0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12z',
  heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  heartOutline: 'M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zM12 18.6C7.2 14.3 4 11.4 4 8.5 4 6.5 5.5 5 7.5 5c1.3 0 2.6.7 3.3 1.8l1.2 1.7 1.2-1.7C13.9 5.7 15.2 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.9-3.2 5.8-8 10.1z',
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  next: 'M6 6l8.5 6L6 18V6zm9.5 0H18v12h-2.5z',
  prev: 'M18 6l-8.5 6L18 18V6zM6 6h2.5v12H6z',
  // Stroke icons (arrays) — hand-drawn clean geometry, round caps.
  // Shuffle: two crossing arrows with a gap at the cross so it stays
  // legible at 20px. Repeat: two loop arrows, symmetric.
  shuffle: [
    'M3 6h3.2c3.9 0 5.9 12 9.8 12H20',
    'M16.6 14.6 20 18l-3.4 3.4',
    'M3 18h3.2c1.9 0 3.3-2.8 4.8-5.9',
    'M13.4 8.9c.8-1.6 1.6-2.9 2.6-2.9h4',
    'M16.6 2.6 20 6l-3.4 3.4'
  ],
  repeat: [
    'M4 12.5V9a3 3 0 0 1 3-3h11',
    'M14.8 2.8 18 6l-3.2 3.2',
    'M20 11.5V15a3 3 0 0 1-3 3H6',
    'M9.2 14.8 6 18l3.2 3.2'
  ],
  queue: 'M3 6h13v2H3zm0 5h13v2H3zm0 5h9v2H3zm14-3l6 4-6 4z',
  volume: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z',
  music: 'M12 3v10.6A4 4 0 1 0 14 17V7h6V3z',
  fire: 'M13.5.7s.7 2.6.7 4.8c0 2-1.3 3.4-3 3.4S8.5 7.5 8.5 5.5l.1-.9C5.4 6.8 3 10.1 3 14a9 9 0 0 0 18 0C21 8.5 17 4.5 13.5.7z',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 10.6l4.2 2.5-.8 1.3L11 13.5V7h2z',
  chevL: 'M15.4 7.4L14 6l-6 6 6 6 1.4-1.4L10.8 12z',
  chevD: 'M7.4 8.6L12 13.2l4.6-4.6L18 10l-6 6-6-6z',
  close: 'M19 6.4L17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
  user: 'M12 12a5 5 0 1 0-5-5 5 5 0 0 0 5 5zm0 2c-4.4 0-8 2.2-8 5v1h16v-1c0-2.8-3.6-5-8-5z',
  trash: 'M6 7h12l-1 13a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 7zm3-3h6l1 2h4v2H4V6h4l1-2z',
  list: 'M4 6h2v2H4zm4 0h12v2H8zM4 11h2v2H4zm4 0h12v2H8zM4 16h2v2H4zm4 0h12v2H8z',
  logout: 'M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5v-2H5V5h5V3zm11 9l-5-5v3H9v4h7v3l5-5z'
};
export const ic = n => Array.isArray(P[n])
  ? `<svg class="ic ic-stroke" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[n].map(d => `<path d="${d}"/>`).join('')}</svg>`
  : `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;
export function paintIcons(root = document) {
  root.querySelectorAll('[data-ic]').forEach(el => { el.innerHTML = ic(el.dataset.ic); });
}
