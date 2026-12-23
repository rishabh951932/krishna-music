// Wavely backend — full-stack API + static frontend server.
// Zero npm dependencies: Node >= 18 built-ins only (node:http, node:crypto,
// node:fs, global fetch). Run:  node server/index.js   ->  http://localhost:3000
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JsonDb } from './db.js';
import { hashPassword, verifyPassword, signToken, verifyToken, newId } from './auth.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'); // repo root (frontend)
const PORT = Number(process.env.PORT || 3000);
const SAAVN_API = (process.env.SAAVN_API || 'https://saavn-extension.work06731.workers.dev').replace(/\/$/, '');
const DATA_FILE = process.env.DATA_FILE || join(dirname(fileURLToPath(import.meta.url)), 'data.json');
const JWT_SECRET = process.env.JWT_SECRET || 'wavely-dev-secret-change-me';
if (!process.env.JWT_SECRET) {
  console.warn('[wavely] WARNING: JWT_SECRET not set — using dev fallback. Set JWT_SECRET in production!');
}
const ALLOWED_ORIGINS = (process.env.CORS_ORIGIN ||
  'https://rishabh951932.github.io,http://localhost:3000,http://127.0.0.1:3000')
  .split(',').map(s => s.trim()).filter(Boolean);

const db = new JsonDb(DATA_FILE);
const startedAt = Date.now();

// ---------- helpers ----------
const str = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
const fail = (res, status, message) => sendJson(res, status, { error: message });

function cors(req, res) {
  const origin = req.headers.origin;
  const local = origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (origin && (ALLOWED_ORIGINS.includes(origin) || local)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
}

// Basic in-memory rate limit: general 600/15min/IP, auth 30/15min/IP.
const buckets = new Map();
function rateLimited(ip, kind) {
  const limit = kind === 'auth' ? 30 : 600;
  const windowMs = 15 * 60 * 1000;
  const key = `${kind}:${ip}`;
  const now = Date.now();
  const hits = (buckets.get(key) || []).filter(t => now - t < windowMs);
  hits.push(now);
  buckets.set(key, hits);
  return hits.length > limit;
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > 100 * 1024) { reject(new Error('Body too large')); req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolveBody({});
      try { resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function authUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const payload = verifyToken(token, JWT_SECRET);
  if (!payload) return null;
  return db.data.users.find(u => u.id === payload.sub) || null;
}
const publicUser = u => ({ id: u.id, name: u.name, email: u.email, createdAt: u.createdAt });

/** Keep only known track fields, with length caps. Returns null if invalid. */
function sanitizeTrack(t) {
  if (!t || typeof t !== 'object') return null;
  const track = {
    id: str(t.id, 100),
    title: str(t.title, 300),
    artist: str(t.artist, 300),
    duration: Number.isFinite(Number(t.duration)) ? Number(t.duration) : 0,
    artworkURL: str(t.artworkURL, 600),
    albumArtworkURL: str(t.albumArtworkURL, 600),
  };
  return track.id && track.title ? track : null;
}

// ---------- Saavn proxy (cache + timeout) ----------
const proxyCache = new Map(); // path -> { at, data }
async function saavn(path, ttlMs) {
  const hit = proxyCache.get(path);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(SAAVN_API + path, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`Saavn API ${r.status}`);
    const data = await r.json();
    proxyCache.set(path, { at: Date.now(), data });
    return data;
  } finally { clearTimeout(timer); }
}

// ---------- API routes ----------
async function api(req, res, url) {
  const path = url.pathname;
  const method = req.method;
  const ip = req.socket.remoteAddress || 'unknown';
  if (rateLimited(ip, path.startsWith('/api/auth/') ? 'auth' : 'general')) {
    return fail(res, 429, 'Too many requests — thoda ruk ke try karo');
  }
  let body = {};
  if (method === 'POST' || method === 'PUT') {
    try { body = await readBody(req); }
    catch (e) { return fail(res, 400, e.message); }
  }

  // Health + music proxy (public)
  if (method === 'GET' && path === '/api/health') {
    return sendJson(res, 200, {
      ok: true, service: 'wavely-api', version: '1.0.0',
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      users: db.data.users.length,
    });
  }
  if (method === 'GET' && path === '/api/search') {
    const q = str(url.searchParams.get('q') || '', 120);
    if (!q) return fail(res, 400, 'Query param q is required');
    try {
      const data = await saavn('/api/search?q=' + encodeURIComponent(q), 5 * 60 * 1000);
      const tracks = (data.tracks || []).map(sanitizeTrack).filter(Boolean);
      return sendJson(res, 200, { tracks });
    } catch { return fail(res, 502, 'Music service unavailable, try again'); }
  }
  if (method === 'GET' && path === '/api/stream') {
    const id = str(url.searchParams.get('id') || '', 100);
    if (!id) return fail(res, 400, 'Query param id is required');
    try {
      const data = await saavn('/api/stream?id=' + encodeURIComponent(id), 5 * 60 * 1000);
      return sendJson(res, 200, { url: data.url || '', quality: data.quality || '', format: data.format || '' });
    } catch { return fail(res, 502, 'Music service unavailable, try again'); }
  }

  // Auth
  if (method === 'POST' && path === '/api/auth/register') {
    const name = str(body.name, 60);
    const email = str(body.email, 120).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!name) return fail(res, 400, 'Name is required');
    if (!EMAIL_RE.test(email)) return fail(res, 400, 'Valid email is required');
    if (password.length < 6) return fail(res, 400, 'Password must be at least 6 characters');
    if (db.data.users.some(u => u.email === email)) return fail(res, 409, 'Email already registered — login karo');
    const user = { id: newId(), name, email, passwordHash: hashPassword(password), createdAt: new Date().toISOString() };
    db.data.users.push(user);
    db.save();
    return sendJson(res, 201, { token: signToken({ sub: user.id }, JWT_SECRET), user: publicUser(user) });
  }
  if (method === 'POST' && path === '/api/auth/login') {
    const email = str(body.email, 120).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const user = db.data.users.find(u => u.email === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return fail(res, 401, 'Email ya password galat hai');
    }
    return sendJson(res, 200, { token: signToken({ sub: user.id }, JWT_SECRET), user: publicUser(user) });
  }

  // Everything below needs a valid token.
  const user = authUser(req);
  if (!user) return fail(res, 401, 'Login required');

  if (method === 'GET' && path === '/api/me') {
    return sendJson(res, 200, { user: publicUser(user) });
  }

  // Liked songs
  if (path === '/api/liked' && method === 'GET') {
    return sendJson(res, 200, { tracks: db.data.liked[user.id] || [] });
  }
  if (path === '/api/liked' && method === 'POST') {
    const track = sanitizeTrack(body.track || body);
    if (!track) return fail(res, 400, 'Valid track {id,title,...} is required');
    const list = db.data.liked[user.id] ||= [];
    if (!list.some(t => t.id === track.id)) {
      list.unshift({ ...track, addedAt: new Date().toISOString() });
      db.save();
    }
    return sendJson(res, 201, { tracks: list });
  }
  const likedDel = path.match(/^\/api\/liked\/(.+)$/);
  if (likedDel && method === 'DELETE') {
    const trackId = decodeURIComponent(likedDel[1]);
    const list = db.data.liked[user.id] || [];
    db.data.liked[user.id] = list.filter(t => t.id !== trackId);
    db.save();
    return sendJson(res, 200, { tracks: db.data.liked[user.id] });
  }

  // Playlists
  const mine = () => db.data.playlists.filter(p => p.userId === user.id);
  if (path === '/api/playlists' && method === 'GET') {
    return sendJson(res, 200, { playlists: mine() });
  }
  if (path === '/api/playlists' && method === 'POST') {
    const name = str(body.name, 80);
    if (!name) return fail(res, 400, 'Playlist name is required');
    const now = new Date().toISOString();
    const playlist = {
      id: newId(), userId: user.id, name,
      description: str(body.description, 300), tracks: [],
      createdAt: now, updatedAt: now,
    };
    db.data.playlists.push(playlist);
    db.save();
    return sendJson(res, 201, { playlist });
  }
  const plMatch = path.match(/^\/api\/playlists\/([^/]+)(\/tracks(?:\/(.+))?)?$/);
  if (plMatch) {
    const playlist = mine().find(p => p.id === plMatch[1]);
    if (!playlist) return fail(res, 404, 'Playlist not found');
    const isTracks = Boolean(plMatch[2]);
    if (!isTracks && method === 'GET') return sendJson(res, 200, { playlist });
    if (!isTracks && method === 'PUT') {
      const name = str(body.name, 80);
      if (name) playlist.name = name;
      if (typeof body.description === 'string') playlist.description = str(body.description, 300);
      playlist.updatedAt = new Date().toISOString();
      db.save();
      return sendJson(res, 200, { playlist });
    }
    if (!isTracks && method === 'DELETE') {
      db.data.playlists = db.data.playlists.filter(p => p.id !== playlist.id);
      db.save();
      return sendJson(res, 200, { ok: true });
    }
    if (isTracks && method === 'POST' && !plMatch[3]) {
      const track = sanitizeTrack(body.track || body);
      if (!track) return fail(res, 400, 'Valid track {id,title,...} is required');
      if (!playlist.tracks.some(t => t.id === track.id)) {
        playlist.tracks.push({ ...track, addedAt: new Date().toISOString() });
        playlist.updatedAt = new Date().toISOString();
        db.save();
      }
      return sendJson(res, 201, { playlist });
    }
    if (isTracks && method === 'DELETE' && plMatch[3]) {
      const trackId = decodeURIComponent(plMatch[3]);
      playlist.tracks = playlist.tracks.filter(t => t.id !== trackId);
      playlist.updatedAt = new Date().toISOString();
      db.save();
      return sendJson(res, 200, { playlist });
    }
  }

  return fail(res, 404, 'API route not found');
}

// ---------- static frontend (repo root) ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};

async function serveStatic(req, res, url) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';
  // Never serve the backend, dotfiles, or old backup pages.
  if (pathname.startsWith('/server/') || pathname.includes('/.') ||
      /backup|sarvam/i.test(pathname)) {
    return fail(res, 404, 'Not found');
  }
  const filePath = resolve(join(ROOT, '.' + pathname));
  if (!filePath.startsWith(ROOT)) return fail(res, 403, 'Forbidden'); // traversal guard
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('not a file');
    const data = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': pathname.endsWith('.html') ? 'no-cache' : 'public, max-age=3600',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    const notFound = join(ROOT, '404.html');
    if (existsSync(notFound) && (req.headers.accept || '').includes('text/html')) {
      const data = await readFile(notFound);
      res.writeHead(404, { 'Content-Type': MIME['.html'] });
      return res.end(data);
    }
    return fail(res, 404, 'Not found');
  }
}

// ---------- server ----------
const server = createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method === 'GET' || req.method === 'HEAD') return await serveStatic(req, res, url);
    return fail(res, 405, 'Method not allowed');
  } catch (err) {
    console.error('[wavely]', err);
    if (!res.headersSent) return fail(res, 500, 'Server error');
    res.end();
  }
});

server.listen(PORT, () => {
  console.log(`[wavely] Full-stack server running: http://localhost:${PORT}`);
  console.log(`[wavely] API health: http://localhost:${PORT}/api/health`);
});
