// Krishna Music — localStorage store (liked songs + recently played)
import { dedupe } from './utils.js?v=4';

const load = key => { try { return dedupe(JSON.parse(localStorage.getItem(key) || '[]')); } catch (e) { return []; } };
const save = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage full/blocked */ } };

export const store = {
  liked: load('km_liked'),
  recent: load('km_recent'),
  isLiked(id) { return this.liked.some(t => t.id === id); },
  /** Returns true if now liked, false if removed. */
  toggleLike(track) {
    if (this.isLiked(track.id)) {
      this.liked = this.liked.filter(t => t.id !== track.id);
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
