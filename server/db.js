// Wavely backend — tiny JSON-file database with atomic writes.
// Zero dependencies, portable to any Node >= 18 host. Swap this module
// for SQLite/Postgres later without touching the API layer.
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export class JsonDb {
  constructor(file) {
    this.file = file;
    this.data = { users: [], playlists: [], liked: {} };
    if (existsSync(file)) {
      try {
        const parsed = JSON.parse(readFileSync(file, 'utf8'));
        this.data = {
          users: Array.isArray(parsed.users) ? parsed.users : [],
          playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
          liked: parsed.liked && typeof parsed.liked === 'object' ? parsed.liked : {},
        };
      } catch {
        // Corrupt file: keep a backup name in the log, start clean rather than crash.
        console.error(`[db] ${file} is not valid JSON — starting with an empty database`);
      }
    }
  }

  save() {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    renameSync(tmp, this.file); // atomic on the same filesystem
  }
}
