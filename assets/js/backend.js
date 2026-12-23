// Wavely — full-stack backend client (accounts, playlists, liked sync).
// Graceful degradation: the live site is static GitHub Pages, so when no
// backend is reachable everything keeps working locally (localStorage
// liked/playlists + Saavn worker direct). Nothing here may break playback.
import { dedupe } from './utils.js?v=9';
import { store, sameSong } from './store.js?v=9';

/** Backend base resolution:
 *  1. localStorage wavely_api_base override (set after deploying backend)
 *  2. localhost / 127.0.0.1 -> same origin (node server/index.js serves both)
 *  3. otherwise '' = no backend (GitHub Pages static mode) */
export function apiBase() {
  try {
    const override = (localStorage.getItem('wavely_api_base') || '').trim().replace(/\/$/, '');
    if (override) return override;
  } catch (e) { /* storage blocked */ }
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return location.origin;
  return '';
}

const lsGet = (k, fb) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fb; } catch (e) { return fb; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full/blocked */ } };

export const backend = {
  base: apiBase(),
  online: false,          // health check result
  checked: false,
  token: null,
  user: null,
  playlists: [],          // unified list (server when online+logged in, else local)
  onChange: null,         // app callback: re-render account/playlists UI
};
try {
  backend.token = localStorage.getItem('wavely_token') || null;
  backend.user = lsGet('wavely_user', null);
} catch (e) { /* storage blocked */ }
backend.playlists = lsGet('wavely_playlists', []);
const saveLocalPlaylists = () => lsSet('wavely_playlists', backend.playlists);
const emit = () => { try { backend.onChange && backend.onChange(); } catch (e) { /* UI only */ } };
export const loggedIn = () => !!(backend.token && backend.user);
export const syncing = () => backend.online && loggedIn();

async function api(path, { method = 'GET', body, timeout = 6000 } = {}) {
  if (!backend.base) throw new Error('Backend not connected');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(backend.base + path, {
      method, signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...(backend.token ? { Authorization: 'Bearer ' + backend.token } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || ('Server error ' + r.status));
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Backend slow hai — phir try karo');
    throw e;
  } finally { clearTimeout(timer); }
}

/** Health-check on load (short timeout). Never throws. */
export async function checkBackend() {
  if (!backend.base) { backend.online = false; backend.checked = true; emit(); return false; }
  try {
    const d = await api('/api/health', { timeout: 2500 });
    backend.online = !!(d && (d.ok || d.status === 'ok' || d.service));
  } catch (e) { backend.online = false; }
  backend.checked = true;
  if (syncing()) { await pullAll().catch(() => {}); }
  emit();
  return backend.online;
}

function setSession(token, user) {
  backend.token = token; backend.user = user;
  try {
    token ? localStorage.setItem('wavely_token', token) : localStorage.removeItem('wavely_token');
  } catch (e) { /* ignore */ }
  lsSet('wavely_user', user);
}

export async function register(name, email, password) {
  const d = await api('/api/auth/register', { method: 'POST', body: { name, email, password } });
  setSession(d.token, d.user);
  await afterLogin();
  return d.user;
}
export async function login(email, password) {
  const d = await api('/api/auth/login', { method: 'POST', body: { email, password } });
  setSession(d.token, d.user);
  await afterLogin();
  return d.user;
}
export function logout() {
  setSession(null, null);
  backend.playlists = lsGet('wavely_playlists', []); // back to local playlists
  emit();
}

/** On login: merge local playlists up (no dup by name), pull server
 *  playlists + liked (union merge). Best-effort — login already succeeded. */
async function afterLogin() {
  backend.online = true;
  try {
    const { playlists: serverList } = await api('/api/playlists');
    const serverNames = new Set(serverList.map(p => p.name.toLowerCase()));
    for (const local of lsGet('wavely_playlists', [])) {
      if (serverNames.has((local.name || '').toLowerCase())) continue;
      const { playlist } = await api('/api/playlists', { method: 'POST', body: { name: local.name, description: local.description || '' } });
      for (const t of local.tracks || []) {
        await api(`/api/playlists/${playlist.id}/tracks`, { method: 'POST', body: { track: t } }).catch(() => {});
      }
    }
  } catch (e) { /* merge is best-effort */ }
  await pullAll().catch(() => {});
  emit();
}

async function pullAll() {
  const [{ playlists }, { tracks }] = await Promise.all([api('/api/playlists'), api('/api/liked')]);
  backend.playlists = playlists || [];
  saveLocalPlaylists(); // mirror for offline viewing
  // Liked: union merge (server + local), local copy stays the UI source
  const merged = dedupe([...(tracks || []), ...store.liked]);
  const newOnes = merged.filter(t => !store.liked.some(x => sameSong(x, t)));
  store.liked = merged;
  try { localStorage.setItem('km_liked', JSON.stringify(store.liked)); } catch (e) { /* ignore */ }
  // Push local-only likes up so the server catches up
  for (const t of store.liked) {
    if (!(tracks || []).some(x => sameSong(x, t))) {
      api('/api/liked', { method: 'POST', body: { track: t } }).catch(() => {});
    }
  }
  return newOnes.length;
}

/** Push a like/unlike to the server (fire-and-forget, local already saved). */
export function pushLiked(track, nowLiked) {
  if (!syncing() || !track) return;
  if (nowLiked) api('/api/liked', { method: 'POST', body: { track } }).catch(() => {});
  else api('/api/liked/' + encodeURIComponent(track.id), { method: 'DELETE' }).catch(() => {});
}

/* ---------- playlists (unified local/server) ---------- */
const localId = () => 'local-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export async function createPlaylist(name) {
  name = (name || '').trim();
  if (!name) throw new Error('Playlist ka naam likho');
  if (syncing()) {
    const { playlist } = await api('/api/playlists', { method: 'POST', body: { name } });
    backend.playlists = [playlist, ...backend.playlists];
  } else {
    backend.playlists = [{ id: localId(), name, description: '', tracks: [], createdAt: new Date().toISOString() }, ...backend.playlists];
  }
  saveLocalPlaylists(); emit();
  return backend.playlists[0];
}

export async function deletePlaylist(id) {
  if (syncing() && !String(id).startsWith('local-')) {
    await api('/api/playlists/' + encodeURIComponent(id), { method: 'DELETE' });
  }
  backend.playlists = backend.playlists.filter(p => p.id !== id);
  saveLocalPlaylists(); emit();
}

export async function addToPlaylist(id, track) {
  const pl = backend.playlists.find(p => p.id === id);
  if (!pl || !track) return false;
  if ((pl.tracks || []).some(t => sameSong(t, track))) return false; // already there
  if (syncing() && !String(id).startsWith('local-')) {
    const { playlist } = await api(`/api/playlists/${encodeURIComponent(id)}/tracks`, { method: 'POST', body: { track } });
    Object.assign(pl, playlist);
  } else {
    pl.tracks = [...(pl.tracks || []), track];
  }
  saveLocalPlaylists(); emit();
  return true;
}

export async function removeFromPlaylist(id, trackId) {
  const pl = backend.playlists.find(p => p.id === id);
  if (!pl) return;
  if (syncing() && !String(id).startsWith('local-')) {
    const { playlist } = await api(`/api/playlists/${encodeURIComponent(id)}/tracks/${encodeURIComponent(trackId)}`, { method: 'DELETE' });
    Object.assign(pl, playlist);
  } else {
    pl.tracks = (pl.tracks || []).filter(t => t.id !== trackId);
  }
  saveLocalPlaylists(); emit();
}
