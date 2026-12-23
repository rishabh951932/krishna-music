<p align="center"><img src="./assets/logo.svg" alt="Wavely — feel every beat" width="360"></p>

**Wavely — feel every beat.** Premium music streaming web app (formerly Krishna Music).

**Music that hits different.** A premium, Spotify/Apple-Music-grade music streaming website — trending Hindi, romantic, Arijit Singh, Punjabi party bangers and English hits, streaming in up to **320kbps**.

🔗 **Live:** https://rishabh951932.github.io/krishna-music/

## Brand

- **Name:** Wavely · **Tagline:** feel every beat
- **Logo:** the "Pulse W" — five rounded equalizer pills whose tops and bottoms zig-zag into a **W** (sound wave + letterform), lime with an off-white centre pill
- **Colors:** Ink `#0a0a0a` · Lime `#c6f16d` · Off-white `#f4f6ee` · Muted `#9aa08f`
- **Type:** Sora (display/wordmark) + Inter (UI)
- **Assets:** `assets/logo.svg` (full lockup) · `assets/logo-mark.svg` (mark only) · `assets/favicon.svg` (app icon) · `assets/og-image.svg` (1200×630 share card)

## Features

- **Premium dark UI** — gradient-mesh backdrop, glassmorphism panels, album-art-driven glow in the player and full-screen Now Playing, smooth micro-animations, skeleton loaders
- **Home** — hero section, Daily Mix cards, quick-play cards, category chips, and horizontal rows: Trending Hindi, Romantic, Party/Bangers, Arijit Singh, Punjabi Hits, English Hits
- **Search** — debounced live search with duplicate-track removal (same song never shows twice)
- **Player** — play/pause, next/prev, seek bar with times, volume, shuffle, repeat (off / all / one), queue panel, like button, 320kbps quality badge, Media Session support (lock-screen controls), playback continues across views
- **Your library** — Liked Songs, Recently Played and **Your Playlists** (create, add/remove songs, delete), saved in `localStorage` and synced to the backend when logged in
- **Accounts (full-stack)** — register/login with the included Node backend; playlists + liked songs sync across devices. On the static GitHub Pages site everything still works locally — login activates once the backend is hosted (see Full-Stack below)
- **Fully responsive** — desktop sidebar layout; mobile bottom navigation + mini player that expands to a full-screen Now Playing
- **Keyboard shortcuts** — `Space` play/pause, `←`/`→` seek ±10s, `Shift+←/→` prev/next track, `/` focus search, `Esc` close panels
- **PWA-ready** — web app manifest, branded favicon/logo, Open Graph meta tags, custom 404 page
- Friendly error states with retry — never a blank page

## Tech Stack

- **Vanilla HTML / CSS / JavaScript** (ES modules) — no framework, no build step
- **API:** Krishna's own [Saavn Extension](https://github.com/work06731-prog/saavn-extension) Cloudflare Worker (`saavn-extension.work06731.workers.dev`) serving JioSaavn data — `GET /api/search?q=` and `GET /api/stream?id=`, up to 320kbps, no API key
- **Fonts:** Sora (display) + Inter (UI) via Google Fonts
- **Hosting:** GitHub Pages (all paths relative, works under the `/krishna-music/` subpath)

## Project Structure

```
krishna-music/
├── index.html                  # Semantic shell — links external CSS/JS
├── 404.html                    # Branded not-found page
├── manifest.webmanifest        # PWA manifest
├── README.md
└── assets/
    ├── favicon.svg             # Wavely app icon (Pulse W)
    ├── logo.svg                # Full logo lockup
    ├── logo-mark.svg           # Logo mark only
    ├── og-image.svg            # 1200×630 share card
    ├── css/
    │   └── style.css           # Design system, layout, player, responsive
    └── js/
        ├── app.js              # Routing, views, rendering
        ├── player.js           # Audio engine, queue, shuffle, repeat
        ├── api.js              # Saavn worker API calls + dedupe/cleaning
        ├── backend.js          # Full-stack client: auth, playlists, liked sync
        ├── store.js            # Liked / Recently Played (localStorage)
        └── utils.js            # Helpers + SVG icon set
```

## Full-Stack

Wavely is a full-stack app: this frontend + a zero-dependency Node.js
backend in [`server/`](server/) (accounts, playlists, liked-sync, Saavn
proxy cache) + a JSON database. Full architecture: [`docs/FULLSTACK.md`](docs/FULLSTACK.md).

```bash
node server/index.js     # from repo root — serves frontend + API
# open http://localhost:3000  (login/playlists fully working)
curl http://localhost:3000/api/health
```

**API:** `POST /api/auth/register` · `POST /api/auth/login` · `GET /api/me` ·
playlists CRUD under `/api/playlists` · liked under `/api/liked` ·
music proxy `GET /api/search` + `/api/stream`. Auth via
`Authorization: Bearer <token>`. Full table: [`server/README.md`](server/README.md).

**How the live site behaves:** GitHub Pages is static-only, so on the live
site music streams from the Saavn Worker and liked/playlists save in the
browser — everything works, login just isn't connected yet. The frontend
health-checks the backend on load and degrades gracefully when it's offline.

**Make login live (free):** deploy `server/` to a free Node host (Render /
Railway / Fly.io, start `node index.js`, set `JWT_SECRET` +
`CORS_ORIGIN=https://rishabh951932.github.io`), then point the frontend at it
by setting `localStorage.wavely_api_base = 'https://<your-backend-host>'`
(or bake the URL into `assets/js/backend.js`). Local playlists merge into
your account on first login — nothing is lost.

## Run Locally (frontend only)

ES modules need a local server (opening `index.html` as a file won't work):

```bash
git clone https://github.com/rishabh951932/krishna-music.git
cd krishna-music
python3 -m http.server 8000
# open http://localhost:8000
```

## Credits

- Music data & streaming via the **JioSaavn API** — original API work by [Sumit Kolhe](https://github.com/sumitkolhe/jiosaavn-api), served through Krishna's [saavn-extension](https://github.com/work06731-prog/saavn-extension) Cloudflare Worker
- Design & development: Wavely

## Disclaimer

Wavely is an **unofficial fan project** for personal/educational use. It is not affiliated with JioSaavn, Spotify, or Apple Music. All music, artwork, and trademarks belong to their respective owners.
