// Wavely — app: routing, views, rendering
import { $, esc, fmt, dispArtist, dedupe, dedupeTitles, toast, ic, paintIcons } from './utils.js?v=8';
import { search, searchMulti, englishList, cleanEnglish, rankTracks } from './api.js?v=8';
import { store } from './store.js?v=8';
import { player, initPlayerUI } from './player.js?v=8';

let sections = [];       // track lists currently on screen (index = data-sec)
let view = 'home';
let homeCache = null;    // keep home instant on back-navigation

const MIXES = [
  ['Daily Mix 01', 'Trending + Bollywood', '#6d2b1f', 'trending bollywood hits'],
  ['Daily Mix 02', 'Romantic vibes', '#5b2333', 'romantic hindi songs'],
  ['Daily Mix 03', 'Punjabi energy', '#14532d', 'punjabi hits'],
  ['Chill Mix', 'Lo-fi and slow', '#23395d', 'lofi hindi'],
  ['Workout Mix', 'Full power', '#3f6212', 'workout hindi songs'],
  ['Bhakti Mix', 'Morning peace', '#713f12', 'bhajan']
];
const CATS = [['All', null], ['Trending', 'trending hindi hits'], ['Romantic', 'romantic hindi songs'],
  ['Punjabi', 'punjabi hits'], ['English', 'english hits'], ['Bhakti', 'bhajan'],
  ['Workout', 'workout hindi songs'], ['Lo-fi', 'lofi hindi'], ['Arijit', 'arijit singh'], ['Bollywood', 'bollywood hits']];
const HOME_ROWS = [
  ['Trending Hindi', 'trending hindi hits'],
  ['Romantic', 'romantic hindi songs'],
  ['Party / Bangers', 'punjabi party songs'],
  ['Arijit Singh', 'arijit singh'],
  ['Punjabi Hits', 'punjabi hits'],
  ['English Hits', 'english hits']
];

/* ---------- rendering helpers ---------- */
const cardHTML = (t, sec, i) => `
  <button class="card" data-sec="${sec}" data-i="${i}" data-id="${t.id}">
    <span class="art"><img loading="lazy" src="${esc(t.artworkURL)}" alt=""><span class="pbtn">${ic('play')}</span></span>
    <b>${esc(t.title)}</b><small>${esc(dispArtist(t.artist))}</small>
  </button>`;
const hrow = (list, sec) => `<div class="hrow">${list.map((t, i) => cardHTML(t, sec, i)).join('')}</div>`;
const grid = (list, sec) => `<div class="grid">${list.map((t, i) => cardHTML(t, sec, i)).join('')}</div>`;
const rowHTML = (t, sec, i) => `
  <div class="row" data-sec="${sec}" data-i="${i}" data-id="${t.id}" role="button" tabindex="0">
    <img loading="lazy" src="${esc(t.artworkURL)}" alt="">
    <div class="t"><b>${esc(t.title)}</b><small>${esc(dispArtist(t.artist))}</small></div>
    <button class="icon-btn heart ${store.isLiked(t) ? 'liked' : ''}" data-like="${t.id}" data-title="${esc(t.title)}" data-artist="${esc(t.artist)}" aria-pressed="${store.isLiked(t)}" title="Like" aria-label="Like ${esc(t.title)}">${ic(store.isLiked(t) ? 'heart' : 'heartOutline')}</button>
    <span class="d">${fmt(t.duration)}</span>
  </div>`;
const rows = (list, sec) => list.map((t, i) => rowHTML(t, sec, i)).join('');
const coverHTML = (list, icon, bg) => {
  const seen = new Set(), arts = [];
  for (const t of list || []) {
    const u = (t.artworkURL || '').split('?')[0];
    if (u && !seen.has(u)) { seen.add(u); arts.push(t.artworkURL); }
    if (arts.length === 4) break;
  }
  if (arts.length >= 4) return `<div class="bigthumb collage">${arts.map(u => `<img src="${esc(u)}" alt="">`).join('')}</div>`;
  if (arts.length) return `<div class="bigthumb"><img class="cover-img" src="${esc(arts[0])}" alt=""></div>`;
  return `<div class="bigthumb" style="background:${bg}">${ic(icon)}</div>`;
};
const pageHead = (icon, bg, kicker, title, sub, list) => `
  <div class="pagehead">${coverHTML(list, icon, bg)}
  <div><p class="kicker">${kicker}</p><h1>${esc(title)}</h1><p>${esc(sub)}</p></div></div>`;
const bigPlay = sec => `<button class="bigplay" data-playall="${sec}" title="Play all" aria-label="Play all">${ic('play')}</button>`;
const songCount = n => n + (n === 1 ? ' song' : ' songs');
const skelCards = n => `<div class="grid" style="margin-top:28px">${'<div class="skel card-skel"></div>'.repeat(n)}</div>`;
const skelRows = n => `<div style="margin-top:20px">${'<div class="skel row-skel"></div>'.repeat(n)}</div>`;
const errorHTML = retry => `
  <div class="msg"><b style="color:#fff">Music load nahi ho paya.</b><br>Network ya server slow hai — ek baar phir try karo.
  <br><button class="btn-grad retry" data-retry="${retry}">Retry</button></div>`;

function setContent(html) {
  $('content').innerHTML = html;
  $('content').classList.remove('fade-in'); void $('content').offsetWidth;
  $('content').classList.add('fade-in');
  markPlaying(); syncRowHearts();
}
function markPlaying() {
  const cur = player.current;
  document.querySelectorAll('[data-id]').forEach(el =>
    el.classList.toggle('playing', !!cur && el.dataset.id === cur.id));
}
function syncRowHearts() {
  document.querySelectorAll('[data-like]').forEach(b => {
    const on = store.isLiked(b.dataset.like, b.dataset.title, b.dataset.artist);
    b.innerHTML = ic(on ? 'heart' : 'heartOutline');
    b.classList.toggle('liked', on);
    b.setAttribute('aria-pressed', on);
  });
}
function syncCounts() { $('likedCount').textContent = store.liked.length; }
function setNav(name) {
  view = name;
  document.querySelectorAll('#side .nav, #mobilenav button').forEach(b =>
    b.classList.toggle('on', b.dataset.nav === name));
}
function showHomeHead(v) { $('homehead').style.display = v ? '' : 'none'; }

/* ---------- views ---------- */
async function home() {
  setNav('home'); showHomeHead(true);
  document.querySelectorAll('.chip').forEach((c, i) => c.classList.toggle('on', i === 0));
  if (homeCache) { sections = homeCache.sections; setContent(homeCache.html); renderQuick(); return; }
  setContent(skelCards(10));
  try {
    const loaded = await Promise.all(HOME_ROWS.map(async ([name, q]) => {
      try {
        let list = name === 'English Hits' ? await englishList() : await search(q);
        if (list.length < 6 && name !== 'English Hits') list = dedupe([...list, ...await searchMulti(q).catch(() => [])]);
        return [name, dedupeTitles(name === 'English Hits' ? list : rankTracks(dedupe(list), q)).slice(0, 12)];
      } catch (e) { return [name, []]; } // one slow row never blocks home
    }));
    const ok = loaded.filter(([, l]) => l.length);
    if (!ok.length) throw new Error('empty');
    // Jump back in: recent first, then a mix of rows — no repeats with the first rows
    const excl = new Set([...(ok[0]?.[1] || []), ...(ok[1]?.[1] || [])].map(t => t.id));
    const srcs = [store.recent, ok[1]?.[1] || [], ok[3]?.[1] || [], ok[2]?.[1] || []];
    const mixed = [];
    for (let i = 0; i < 12; i++) for (const s of srcs) if (s[i]) mixed.push(s[i]);
    const jump = dedupeTitles(dedupe(mixed)).filter(t => store.recent.some(r => r.id === t.id) || !excl.has(t.id)).slice(0, 12);
    sections = [jump, ...ok.map(x => x[1])];
    // Daily Mix covers: real artwork from the loaded rows (distinct per mix)
    const mixArt = [], usedArt = new Set();
    const artPool = ok.flatMap(([, l]) => l);
    for (let i = 0; i < MIXES.length; i++) {
      const withArt = artPool.filter(x => x.artworkURL);
      const t = withArt.find((x, j) => j >= i * 3 && !usedArt.has(x.artworkURL.split('?')[0]))
        || withArt.find(x => !usedArt.has(x.artworkURL.split('?')[0]))
        || withArt[(i * 5 + 2) % Math.max(withArt.length, 1)]; // reuse rotated art, never flat
      if (t) usedArt.add(t.artworkURL.split('?')[0]);
      mixArt.push(t ? t.artworkURL : '');
    }
    let html = `<h2 class="sec">Daily Mix<small>Made for Krishna</small></h2><div class="hrow">` +
      MIXES.map((m, i) => `<button class="mix" style="background:${m[2]}" data-query="${esc(m[3])}" data-name="${esc(m[0])}">
        ${mixArt[i] ? `<img class="mix-art" loading="lazy" src="${esc(mixArt[i])}" alt="">` : ''}
        <span class="mp">${ic('play')}</span><b>${m[0]}</b><small>${m[1]}</small></button>`).join('') + '</div>';
    if (jump.length) html += `<h2 class="sec">Jump back in</h2>` + hrow(jump, 0);
    ok.forEach(([name, list], i) => { html += `<h2 class="sec">${name}</h2>` + hrow(list, i + 1); });
    homeCache = { sections, html };
    setContent(html);
    renderQuick();
    paintHeroArt(ok.flatMap(([, l]) => l));
  } catch (e) {
    setContent(errorHTML('home'));
    toast('Could not load music — check connection');
  }
}
function paintHeroArt(list) {
  const seenArt = new Set(), arts = [];
  for (const t of dedupe(list)) { // distinct covers only — never same art 3x
    const key = (t.artworkURL || '').split('?')[0];
    if (!key || seenArt.has(key)) continue;
    seenArt.add(key); arts.push(t);
    if (arts.length === 3) break;
  }
  if (arts.length) $('heroArt').innerHTML = arts.map(t => `<img src="${esc(t.artworkURL)}" alt="">`).join('');
}
function renderQuick() {
  const src = dedupe([...store.recent, ...sections.flat()]).slice(0, 6);
  $('quick').innerHTML = src.map(t =>
    `<button class="qcard" data-quick="${t.id}"><img src="${esc(t.artworkURL)}" alt=""><span class="qtext"><b>${esc(t.title)}</b><small>${esc(dispArtist(t.artist))}</small></span><span class="qplay">${ic('play')}</span></button>`).join('');
}

async function category(q, name) {
  setNav('home'); showHomeHead(false); $('main').scrollTop = 0;
  setContent(`<h2 class="sec">${esc(name)}</h2>` + skelRows(8));
  try {
    let list = /english/i.test(q) ? await englishList() : await search(q);
    if (list.length < 8 && !/english/i.test(q)) list = dedupe([...list, ...await searchMulti(q).catch(() => [])]);
    if (!/english/i.test(q)) list = rankTracks(list, q);
    if (!list.length) throw new Error('empty');
    sections = [list];
    setContent(pageHead('music', '#26262e', 'Playlist', name, songCount(list.length) + ' · Updated daily', list)
      + bigPlay(0) + rows(list, 0));
  } catch (e) { setContent(errorHTML('cat:' + q + '|' + name)); }
}

async function bangers() {
  setNav('bangers'); showHomeHead(false); $('main').scrollTop = 0;
  setContent(pageHead('fire', '#6d2b1f', 'Playlist', 'Only Bangers', 'Loading the hottest tracks…') + skelRows(8));
  try {
    const [a, b] = await Promise.all([search('punjabi party songs'), search('bollywood party hits').catch(() => [])]);
    const list = dedupe([...a, ...b]);
    if (!list.length) throw new Error('empty');
    sections = [list];
    setContent(pageHead('fire', '#6d2b1f', 'Playlist', 'Only Bangers', 'Endless hits · ' + songCount(list.length), list)
      + bigPlay(0) + rows(list, 0));
  } catch (e) { setContent(errorHTML('bangers')); }
}

function likedView() {
  setNav('liked'); showHomeHead(false); $('main').scrollTop = 0;
  sections = [store.liked];
  setContent(pageHead('heart', '#5b2333', 'Playlist', 'Liked Songs', 'Krishna · ' + songCount(store.liked.length), store.liked)
    + (store.liked.length ? bigPlay(0) + rows(store.liked, 0)
      : `<div class="msg"><b style="color:#fff">Abhi koi liked song nahi hai.</b><br>Kisi bhi song par heart tap karo, woh yahan aa jayega.<br><button class="btn-grad retry" data-nav="home">Explore Music</button></div>`));
}
function recentView() {
  setNav('recent'); showHomeHead(false); $('main').scrollTop = 0;
  sections = [store.recent];
  setContent(pageHead('clock', '#164e4a', 'History', 'Recently Played', songCount(store.recent.length), store.recent)
    + (store.recent.length ? bigPlay(0) + rows(store.recent, 0)
      : `<div class="msg"><b style="color:#fff">Abhi kuch play nahi kiya.</b><br>Jo songs sunoge, woh yahan dikhenge.<br><button class="btn-grad retry" data-nav="home">Play Something</button></div>`));
}

const BROWSE = [
  ['Trending Hindi', 'trending hindi hits', '#6d2b1f'], ['Romantic', 'romantic hindi songs', '#5b2333'],
  ['Punjabi Hits', 'punjabi hits', '#14532d'], ['Party / Bangers', 'bollywood party hits', '#713f12'],
  ['Arijit Singh', 'arijit singh', '#23395d'], ['English Hits', 'english hits', '#3b2d5c'],
  ['90s Classics', '90s bollywood hits', '#4a3721'], ['Bhakti', 'bhajan', '#5c3d11'],
  ['Workout', 'workout hindi songs', '#3f6212'], ['Lo-fi', 'lofi hindi', '#164e4a']
];
function searchView() {
  setNav('search'); showHomeHead(false); $('main').scrollTop = 0;
  sections = [];
  setContent(`<h2 class="sec">Search</h2>
    <p class="search-hint">Song ya artist ka naam upar search karo, ya mood chuno:</p>
    <div class="browse-grid">${BROWSE.map(([n, q, bg]) =>
      `<button class="browse-tile" style="background:${bg}" data-query="${esc(q)}" data-name="${esc(n)}"><b>${esc(n)}</b></button>`).join('')}</div>`);
}

let searchTimer, searchSeq = 0;
function onSearch(q) {
  clearTimeout(searchTimer);
  if (!q) { searchSeq++; searchView(); return; } // cleared query -> Search browse/moods, not Home
  searchTimer = setTimeout(async () => {
    const seq = ++searchSeq;
    setNav('search'); showHomeHead(false); $('main').scrollTop = 0;
    setContent(`<h2 class="sec">Results for “${esc(q)}”</h2>` + skelRows(7));
    try {
      let list = await searchMulti(q);
      if (/english/i.test(q)) list = cleanEnglish(list);
      if (seq !== searchSeq) return; // a newer search superseded this one
      sections = [list];
      setContent(`<h2 class="sec">Results for “${esc(q)}”<small>${songCount(list.length)}</small></h2>`
        + (list.length ? rows(list, 0) : `<div class="msg">“${esc(q)}” ke liye kuch nahi mila. Spelling check karke phir try karo.</div>`));
    } catch (e) {
      if (seq === searchSeq) setContent(errorHTML('search:' + q));
    }
  }, 380);
}

/* ---------- player UI sync ---------- */
function syncPlayButtons(playing) {
  $('pp').innerHTML = ic(playing ? 'pause' : 'play');
  $('fpp').innerHTML = ic(playing ? 'pause' : 'play');
  $('eq').classList.toggle('on', playing);
}
function syncHearts() {
  const cur = player.current, on = !!cur && store.isLiked(cur);
  for (const id of ['nheart', 'fheart']) {
    $(id).innerHTML = ic(on ? 'heart' : 'heartOutline');
    $(id).classList.toggle('liked', on);
  }
}
function syncShuffleRepeat() {
  for (const id of ['shuffle', 'fshuffle']) {
    const b = $(id);
    b.innerHTML = ic('shuffle');
    b.classList.toggle('on', player.shuffle);
    b.setAttribute('aria-pressed', String(player.shuffle));
    b.title = player.shuffle ? 'Shuffle on' : 'Shuffle off';
    b.setAttribute('aria-label', b.title);
  }
  for (const id of ['repeat', 'frepeat']) {
    const b = $(id);
    b.innerHTML = ic('repeat') + (player.repeat === 'one' ? '<span class="badge1" aria-hidden="true">1</span>' : '');
    b.classList.toggle('on', player.repeat !== 'off');
    b.classList.toggle('one', player.repeat === 'one');
    b.setAttribute('aria-pressed', String(player.repeat !== 'off'));
    b.title = player.repeat === 'off' ? 'Repeat off' : player.repeat === 'all' ? 'Repeat all' : 'Repeat one';
    b.setAttribute('aria-label', b.title);
  }
}
function renderQueue() {
  $('qlist').innerHTML = player.queue.length
    ? player.queue.map((t, i) => `<div class="row ${i === player.idx ? 'playing' : ''}" data-queue="${i}" role="button" tabindex="0">
        <img src="${esc(t.artworkURL)}" alt=""><div class="t"><b>${esc(t.title)}</b><small>${esc(dispArtist(t.artist))}</small></div>
        <button class="icon-btn heart ${store.isLiked(t) ? 'liked' : ''}" data-like="${t.id}" data-title="${esc(t.title)}" data-artist="${esc(t.artist)}" aria-pressed="${store.isLiked(t)}" title="Like" aria-label="Like ${esc(t.title)}">${ic(store.isLiked(t) ? 'heart' : 'heartOutline')}</button>
        <span class="d">${fmt(t.duration)}</span></div>`).join('')
    : '<p class="msg">Queue is empty. Play a song and the rest of its list lands here.</p>';
}
function toggleQueue(force) {
  const open = force !== undefined ? force : !$('queue').classList.contains('open');
  $('queue').classList.toggle('open', open);
  $('scrim').classList.toggle('open', open);
  if (open) renderQueue();
}
function likeTrack(t) {
  if (!t) return;
  const nowLiked = store.toggleLike(t);
  toast(nowLiked ? 'Added to Liked Songs' : 'Removed from Liked Songs');
  syncCounts(); syncHearts();
  syncRowHearts();
  if (view === 'liked') likedView();
}

/* ---------- events ---------- */
function navigate(name) {
  if (name === 'home') { $('search').value = ''; home(); }
  else if (name === 'search') { const q = $('search').value.trim(); if (q) onSearch(q); else searchView(); $('search').focus(); }
  else if (name === 'bangers') bangers();
  else if (name === 'liked') likedView();
  else if (name === 'recent') recentView();
}
document.addEventListener('click', e => {
  const likeBtn = e.target.closest('[data-like]');
  if (likeBtn) {
    e.stopPropagation();
    const row = likeBtn.closest('[data-sec]');
    if (row) likeTrack(sections[+row.dataset.sec][+row.dataset.i]);
    else likeTrack(player.queue.find(t => t.id === likeBtn.dataset.like)); // queue rows
    return;
  }
  const nav = e.target.closest('[data-nav]');
  if (nav) { e.preventDefault(); navigate(nav.dataset.nav); return; }
  const retry = e.target.closest('[data-retry]');
  if (retry) {
    const r = retry.dataset.retry;
    if (r === 'home') { homeCache = null; home(); }
    else if (r === 'bangers') bangers();
    else if (r.startsWith('cat:')) { const [q, n] = r.slice(4).split('|'); category(q, n); }
    else if (r.startsWith('search:')) onSearch(r.slice(7));
    return;
  }
  const mix = e.target.closest('[data-query]');
  if (mix) { category(mix.dataset.query, mix.dataset.name); return; }
  const chip = e.target.closest('[data-chip]');
  if (chip) {
    document.querySelectorAll('.chip').forEach(c => c.classList.remove('on'));
    chip.classList.add('on');
    const [, q] = CATS[+chip.dataset.chip];
    if (!q) home(); else category(q, CATS[+chip.dataset.chip][0]);
    return;
  }
  const playAll = e.target.closest('[data-playall]');
  if (playAll) { player.setQueue(sections[+playAll.dataset.playall], 0); return; }
  const quick = e.target.closest('[data-quick]');
  if (quick) {
    for (const s of sections) {
      const i = s.findIndex(t => t.id === quick.dataset.quick);
      if (i > -1) { player.setQueue(s, i); return; }
    }
    return;
  }
  const qRow = e.target.closest('[data-queue]');
  if (qRow) { player.play(+qRow.dataset.queue); return; }
  const item = e.target.closest('[data-sec][data-i]');
  if (item) player.setQueue(sections[+item.dataset.sec], +item.dataset.i);
});
document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA/.test(e.target.tagName);
  if (e.key === '/' && !typing) { e.preventDefault(); navigate('search'); return; }
  if (typing) return;
  if (e.code === 'Space') { e.preventDefault(); player.toggle(); }
  else if (e.key === 'ArrowRight' && e.shiftKey) player.next();
  else if (e.key === 'ArrowLeft' && e.shiftKey) player.prev();
  else if (e.key === 'ArrowRight') player.seekBy(10);
  else if (e.key === 'ArrowLeft') player.seekBy(-10);
  else if (e.key === 'Escape') { $('full').classList.remove('open'); toggleQueue(false); }
  else if (e.key === 'Enter' && e.target.classList?.contains('row')) e.target.click();
});

$('search').addEventListener('input', e => onSearch(e.target.value.trim()));
$('backBtn').addEventListener('click', () => navigate('home'));
$('heroPlay').addEventListener('click', () => {
  if (sections[1]?.length) player.setQueue(sections[1], 0);
  else category('trending hindi hits', 'Trending');
});
$('pp').addEventListener('click', () => player.toggle());
$('fpp').addEventListener('click', () => player.toggle());
$('nextBtn').addEventListener('click', () => player.next());
$('fnext').addEventListener('click', () => player.next());
$('prevBtn').addEventListener('click', () => player.prev());
$('fprev').addEventListener('click', () => player.prev());
$('shuffle').addEventListener('click', () => { player.toggleShuffle(); syncShuffleRepeat(); });
$('fshuffle').addEventListener('click', () => { player.toggleShuffle(); syncShuffleRepeat(); });
$('repeat').addEventListener('click', () => { player.cycleRepeat(); syncShuffleRepeat(); });
$('frepeat').addEventListener('click', () => { player.cycleRepeat(); syncShuffleRepeat(); });
$('nheart').addEventListener('click', e => { e.stopPropagation(); likeTrack(player.current); });
$('fheart').addEventListener('click', () => likeTrack(player.current));
$('now').addEventListener('click', () => { if (player.current) $('full').classList.add('open'); });
$('fullClose').addEventListener('click', () => $('full').classList.remove('open'));
$('queueBtn').addEventListener('click', () => toggleQueue());
$('queueClose').addEventListener('click', () => toggleQueue(false));
$('scrim').addEventListener('click', () => toggleQueue(false));

player.onTrack = () => { markPlaying(); syncHearts(); renderQueue(); };
initPlayerUI(syncPlayButtons);

/* ---------- boot ---------- */
paintIcons();
const hour = new Date().getHours();
$('greet').textContent = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
$('chips').innerHTML = CATS.map((c, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-chip="${i}">${c[0]}</button>`).join('');
syncPlayButtons(false);
syncShuffleRepeat();
syncHearts();
syncCounts();
home();
