# Wavely Backend 🎧

Zero-dependency Node.js backend that turns Wavely into a full-stack app:
user accounts, personal playlists, liked songs synced to the server, and a
cached proxy to Krishna's Saavn music API. It also serves the frontend, so
one command runs the whole site.

**No `npm install` needed** — only Node.js ≥ 18 built-ins
(`node:http`, `node:crypto`, `node:fs`, global `fetch`).

## Run locally

```bash
# from the repo root
node server/index.js
# → http://localhost:3000        (full site)
# → http://localhost:3000/api/health
```

With a real secret (recommended even locally):

```bash
JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))") node server/index.js
```

Dev mode with auto-restart on file changes: `cd server && npm run dev`
(uses Node's built-in `--watch`).

## API

All responses are JSON. Errors look like `{ "error": "message" }`.
Authenticated routes need header `Authorization: Bearer <token>`.

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/api/health` | – | Service status, uptime, user count |
| GET | `/api/search?q=arijit` | – | Search songs (Saavn proxy, 5-min cache) |
| GET | `/api/stream?id=<trackId>` | – | Stream URL + quality (320 kbps) |
| POST | `/api/auth/register` | – | `{name, email, password}` → `{token, user}` |
| POST | `/api/auth/login` | – | `{email, password}` → `{token, user}` |
| GET | `/api/me` | ✔ | Current user |
| GET | `/api/playlists` | ✔ | My playlists |
| POST | `/api/playlists` | ✔ | `{name, description?}` → create |
| GET | `/api/playlists/:id` | ✔ | One playlist |
| PUT | `/api/playlists/:id` | ✔ | Rename / update description |
| DELETE | `/api/playlists/:id` | ✔ | Delete playlist |
| POST | `/api/playlists/:id/tracks` | ✔ | `{track:{id,title,artist,...}}` → add song |
| DELETE | `/api/playlists/:id/tracks/:trackId` | ✔ | Remove song |
| GET | `/api/liked` | ✔ | My liked songs |
| POST | `/api/liked` | ✔ | `{track:{...}}` → like a song |
| DELETE | `/api/liked/:trackId` | ✔ | Unlike |

Security built in: scrypt password hashing (never plain text), HMAC-signed
tokens (30-day expiry), input validation + length caps, 100 KB body limit,
per-IP rate limiting, CORS allow-list, static-file traversal protection
(the `server/` folder itself is never served).

## Environment variables

See [`.env.example`](.env.example): `PORT`, `JWT_SECRET` (required in
production), `SAAVN_API`, `CORS_ORIGIN`, `DATA_FILE`.

## Data

Users/playlists/liked live in `server/data.json` (git-ignored, atomic
writes). Perfect for a personal/small deployment; swap `server/db.js`
for SQLite/Postgres when it grows — the API layer won't change.

## Deploy free

The live frontend is on GitHub Pages (static only — no server code can run
there). To make login/playlists live, deploy this `server/` folder to any
free Node host and point the frontend at it:

- **Render** (free web service): root directory `server`, start command
  `node index.js`, set `JWT_SECRET`. Note: free disk resets on redeploy,
  so `data.json` is not permanent there unless you attach a disk.
- **Railway / Fly.io**: similar — `node index.js`, set `JWT_SECRET` + `PORT`.
- **Cloudflare Workers**: this server uses `node:http`, so it does not run
  on Workers as-is; Krishna's Saavn API already runs there separately.

After deploying, set the frontend's API base to your backend URL
(see `docs/FULLSTACK.md` in the repo root).
