# Wavely — Full-Stack Architecture

Wavely is a full-stack music web app: a premium frontend, a Node.js
backend API, a database, and Krishna's own Saavn music API on
Cloudflare Workers.

## Architecture

```
┌─────────────────────────────  Browser  ─────────────────────────────┐
│  Frontend (HTML + CSS + JS modules)                                  │
│  index.html · assets/css/style.css · assets/js/{app,player,api,     │
│  store,utils}.js — search, player, queue, liked, playlists UI       │
└──────────────┬──────────────────────────────────┬───────────────────┘
               │  /api/*  (JSON, Bearer token)     │  music search/stream
               ▼                                   ▼
┌──────────────────────────────┐   ┌──────────────────────────────────┐
│  Backend — server/           │   │  Saavn API (Cloudflare Worker)   │
│  Node.js, zero dependencies  │   │  saavn-extension.work06731.      │
│  · Auth (scrypt + JWT)       │   │  workers.dev                     │
│  · Playlists CRUD            │   │  · /api/search?q=                │
│  · Liked songs sync          │   │  · /api/stream?id=  (320 kbps)   │
│  · Saavn proxy + cache       │   └──────────────────────────────────┘
│  · Serves the frontend too   │
└──────────────┬───────────────┘
               ▼
┌──────────────────────────────┐
│  Database — server/data.json │
│  users · playlists · liked   │
│  (atomic JSON writes; swap   │
│   db.js for SQLite/Postgres  │
│   when it grows)             │
└──────────────────────────────┘
```

## The three layers

| Layer | Tech | Where |
|---|---|---|
| Frontend | HTML, CSS design system, vanilla JS modules | `index.html`, `assets/` |
| Backend | Node.js ≥ 18, zero npm dependencies | `server/index.js`, `server/auth.js`, `server/db.js` |
| Database | JSON file with atomic writes (upgrade path: SQLite/Postgres) | `server/data.json` (git-ignored) |
| Music API | JioSaavn via Krishna's Cloudflare Worker | `saavn-extension.work06731.workers.dev` |

## How the live site works today

- **GitHub Pages** (https://rishabh951932.github.io/krishna-music/) serves
  the static frontend. GitHub Pages cannot run server code, so on the live
  site music comes straight from the Saavn Worker and liked/recent songs
  are stored in the browser (`localStorage`).
- **Locally / on a Node host**, `node server/index.js` serves the same
  frontend **plus** the backend API on one port — that's the full-stack
  mode with real accounts, server-saved playlists and liked sync.

## Run the full stack locally

```bash
node server/index.js          # from repo root
# open http://localhost:3000
curl http://localhost:3000/api/health
```

## Make login/playlists live (free)

1. Deploy the `server/` folder to a free Node host (Render, Railway or
   Fly.io): start command `node index.js`, root directory `server`.
2. Set environment variables on the host:
   - `JWT_SECRET` — long random string (required)
   - `CORS_ORIGIN=https://rishabh951932.github.io`
   - `PORT` — usually set by the host automatically
3. Point the frontend at the backend: set the API base URL in the
   frontend config to `https://<your-backend-host>` so `/api/auth/*`,
   `/api/playlists` and `/api/liked` calls go there. Music search/stream
   can keep using the Saavn Worker directly, or go through the backend
   proxy (`/api/search`, `/api/stream`) for caching.
4. Note on data: free hosts may reset the disk on redeploy, which would
   clear `data.json`. For permanent data, attach a persistent disk and set
   `DATA_FILE` to a path on it, or move `server/db.js` to a hosted
   database.

## API summary

Full table in [`server/README.md`](../server/README.md). Highlights:
`POST /api/auth/register`, `POST /api/auth/login`, `GET /api/me`,
playlists CRUD under `/api/playlists`, liked songs under `/api/liked`,
and the public music proxy `GET /api/search` + `GET /api/stream`.
