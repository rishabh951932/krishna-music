// Krishna Music — player engine (single <audio>, queue, shuffle, repeat off/all/one)
import { $, fmt, dispArtist, toast } from './utils.js?v=4';
import { stream } from './api.js?v=4';
import { store } from './store.js?v=4';

export const player = {
  queue: [],
  idx: -1,
  history: [],   // indices played before current (for prev, incl. shuffle)
  _back: false,
  shuffle: false,
  repeat: 'off', // 'off' | 'all' | 'one'
  quality: '',
  onTrack: null,   // (track) => void   — app re-renders highlights/queue
  onState: null,   // (playing) => void — app syncs play buttons
  get current() { return this.queue[this.idx] || null; },
  get audio() { return $('audio'); },

  setQueue(list, i) { this.queue = list || []; this.history = []; this.idx = -1; return this.play(i); },

  async play(i) {
    const t = this.queue[i];
    if (!t) return;
    if (!this._back && this.idx > -1 && this.idx !== i) this.history.push(this.idx);
    this._back = false;
    this.idx = i;
    try { this.audio.pause(); this.audio.currentTime = 0; } catch (e) { /* not started yet */ } // reset so prev() never reads the old track's elapsed time
    this.quality = '';
    paintNowPlaying(t);
    store.pushRecent(t);
    if (this.onTrack) this.onTrack(t);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.title, artist: dispArtist(t.artist), album: 'Krishna Music',
        artwork: [{ src: t.artworkURL, sizes: '500x500', type: 'image/jpeg' }]
      });
    }
    try {
      const s = await stream(t.id);
      if (this.current !== t) return; // user already skipped
      this.quality = s.quality;
      paintQuality(s.quality);
      this.audio.src = s.url;
      await this.audio.play();
    } catch (e) {
      if (this.current === t) toast('Stream failed — try another song');
    }
  },

  toggle() {
    if (!this.audio.src) {
      if (this.queue.length) this.play(this.idx < 0 ? 0 : this.idx);
      else toast('Pick a song first');
      return;
    }
    if (this.audio.paused) this.audio.play().catch(() => toast('Playback blocked — tap again'));
    else this.audio.pause();
  },

  next(manual = true) {
    if (!this.queue.length) return;
    if (this.shuffle && this.queue.length > 1) {
      let n; do { n = Math.floor(Math.random() * this.queue.length); } while (n === this.idx);
      this.play(n); return;
    }
    if (this.idx + 1 < this.queue.length) this.play(this.idx + 1);
    else if (manual || this.repeat === 'all') this.play(0);
  },

  prev() {
    if (this.audio.currentTime > 3) { this.audio.currentTime = 0; return; }
    // Previous = actually-played track (history), even with shuffle on.
    while (this.history.length) {
      const p = this.history.pop();
      if (p !== this.idx && this.queue[p]) { this._back = true; this.play(p); return; }
    }
    if (this.idx > 0) { this._back = true; this.play(this.idx - 1); }
    else this.audio.currentTime = 0;
  },

  toggleShuffle() {
    this.shuffle = !this.shuffle;
    toast('Shuffle ' + (this.shuffle ? 'on' : 'off'));
    return this.shuffle;
  },

  cycleRepeat() {
    this.repeat = this.repeat === 'off' ? 'all' : this.repeat === 'all' ? 'one' : 'off';
    toast(this.repeat === 'off' ? 'Repeat off' : this.repeat === 'all' ? 'Repeat all' : 'Repeat one');
    return this.repeat;
  },

  seekTo(pct) {
    if (this.audio.duration) this.audio.currentTime = pct / 100 * this.audio.duration;
  },
  seekBy(sec) {
    if (this.audio.duration) this.audio.currentTime = Math.min(this.audio.duration, Math.max(0, this.audio.currentTime + sec));
  }
};

function paintNowPlaying(t) {
  $('ntitle').textContent = t.title;
  $('nartist').textContent = dispArtist(t.artist);
  const img = $('nimg');
  img.src = t.artworkURL; img.style.display = 'block';
  $('ftitle').textContent = t.title;
  $('fartist').textContent = dispArtist(t.artist);
  $('fimg').src = t.artworkURL;
  // Album-art-driven glow: blurred artwork behind player + full screen
  $('playerGlow').style.backgroundImage = `url("${t.artworkURL}")`;
  $('fullBg').style.backgroundImage = `url("${t.artworkURL}")`;
  $('player').classList.add('has-track');
  // Reset seek/duration immediately — never show previous track's times.
  $('cur').textContent = '0:00'; $('fcur').textContent = '0:00';
  $('dur').textContent = fmt(t.duration); $('fdur').textContent = fmt(t.duration);
  for (const id of ['seek', 'fseek']) { const el = $(id); el.value = 0; el.style.setProperty('--fill', '0%'); }
  $('miniBar').style.width = '0%';
  $('ntitle').title = t.title; $('ftitle').title = t.title;
  paintQuality('');
  document.title = '▶ ' + t.title + ' · Krishna Music';
}
function paintQuality(q) {
  const show = !!q;
  $('qBadge').hidden = !show;
  $('fqBadge').hidden = !show;
  if (show) { $('qBadge').textContent = q; $('fqBadge').textContent = q + ' · High Quality'; }
}

/** Wire <audio> events to the seek bars / time labels / play state. */
export function initPlayerUI(syncPlayButtons) {
  const audio = player.audio;
  const paintRange = (el, pct) => { el.value = pct; el.style.setProperty('--fill', pct + '%'); };
  audio.addEventListener('timeupdate', () => {
    $('cur').textContent = fmt(audio.currentTime);
    $('fcur').textContent = fmt(audio.currentTime);
    if (audio.duration) {
      const p = audio.currentTime / audio.duration * 100;
      paintRange($('seek'), p); paintRange($('fseek'), p);
      $('miniBar').style.width = p + '%';
    }
  });
  audio.addEventListener('loadedmetadata', () => {
    $('dur').textContent = fmt(audio.duration);
    $('fdur').textContent = fmt(audio.duration);
  });
  audio.addEventListener('play', () => syncPlayButtons(true));
  audio.addEventListener('pause', () => syncPlayButtons(false));
  audio.addEventListener('ended', () => {
    if (player.repeat === 'one') { audio.currentTime = 0; audio.play(); }
    else player.next(false);
  });
  audio.addEventListener('error', () => { if (audio.src) toast('Playback error — skipping'); });
  $('seek').addEventListener('input', e => { paintRange(e.target, +e.target.value); player.seekTo(+e.target.value); });
  $('fseek').addEventListener('input', e => { paintRange(e.target, +e.target.value); player.seekTo(+e.target.value); });
  const vol = $('vol');
  vol.style.setProperty('--fill', '90%');
  vol.addEventListener('input', e => { audio.volume = +e.target.value; e.target.style.setProperty('--fill', e.target.value * 100 + '%'); });
  audio.volume = 0.9;
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => player.toggle());
    navigator.mediaSession.setActionHandler('pause', () => player.toggle());
    navigator.mediaSession.setActionHandler('nexttrack', () => player.next());
    navigator.mediaSession.setActionHandler('previoustrack', () => player.prev());
  }
}
