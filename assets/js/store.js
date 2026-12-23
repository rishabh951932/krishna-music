// Krishna Music — localStorage store (liked songs + recently played)
import { dedupe } from './utils.js?v=5';

const load = key => { try { return dedupe(JSON.parse(localStorage.getItem(key) || '[]')); } catch (e) { return []; } };
const save = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage full/blocked */ } };

const norm = s => (s || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const artistTokens = s => new Set(norm(s).split(' ').filter(w => w.length > 2));
/** Same song? Exact id, or same normalized title with a shared artist token.
 *  The same song surfaces under different ids in search vs playlist vs
 *  player; id-only matching left its heart unfilled in other views. */
export function sameSong(a, b) {
  if (!a || !b) return false;
  if (a.id && b.id && String(a.id) === String(b.id)) return true;
  const ta = norm(a.title), tb = norm(b.title);
  if (!ta || ta !== tb) return false;
  const ka = artistTokens(a.artist), kb = artistTokens(b.artist);
  if (!ka.size || !kb.size) return true;
  return [...ka].some(w => kb.has(w));
}

export const store = {
  liked: load('km_liked'),
  recent: load('km_recent'),
  /** Accepts a track object, or (id, title, artist) from a row's dataset. */
  isLiked(idOrTrack, title, artist) {
    const t = (idOrTrack && typeof idOrTrack === 'object')
      ? idOrTrack : { id: idOrTrack, title, artist };
    return this.liked.some(x => sameSong(x, t));
  },
  /** Returns true if now liked, false if removed. */
  toggleLike(track) {
    if (this.isLiked(track)) {
      this.liked = this.liked.filter(t => !sameSong(t, track));
      save('km_liked', this.liked);
      return false;
    }
    this.liked = dedupe([track, ...this.liked]);
    save('km_liked', this.liked);
    return true;
  },
  pushRecent(track) {
    this.recent = dedupe([track, ...this.recent]).slice(0, 30);
    save('km_recent', this.recent);
  }
};
