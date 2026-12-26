# Nook — a quiet corner for deep focus

Nook is a local-first, privacy-respecting new-tab dashboard for Chrome, Edge, Brave and Arc (Manifest V3).
Everything — tasks, notes, quotes, focus history, wallpapers, settings — lives on your device in a real SQLite
database persisted to OPFS. There is no account, no sync server and zero outbound network traffic by default.

## Install guide video

Watch the 51-second narrated walkthrough for installing Nook in Chrome, Edge, Brave or Arc:

https://github.com/user-attachments/assets/20cc0c1a-794f-4a81-9b91-e87ceed08d48

The video source file is also stored in [`store/nook-install-guide.mp4`](store/nook-install-guide.mp4).

## Public website

The public Nook website lives in [`site/`](site/) — completely separate from the extension build. It includes the product overview, feature documentation, getting-started guide, wallpaper directory and resource hub, and is plain HTML, CSS and vanilla JavaScript.

```bash
# preview the site locally
python3 -m http.server 4173 --directory site
# http://localhost:4173/
```

The site also includes public policy pages — [Privacy Policy](site/pages/privacy.html), [Terms of Use](site/pages/terms.html) and [Cookie & Storage Policy](site/pages/cookies.html) — linked from every footer. Deployment is handled by `.github/workflows/pages.yml` (GitHub Pages, source: GitHub Actions) or Cloudflare Pages. Canonical URL: **https://nook.parenthesis.in/**. See [`site/README.md`](site/README.md) for architecture, content updates and one-time Pages setup.

## Quick start

```bash
npm install
npm run build        # outputs the loadable extension in dist/
npm run typecheck    # strict TypeScript check
npm run dev          # optional browser preview at http://localhost:5173/newtab.html
npm run icons        # regenerate the PNG icons from public/logo.svg
```

Load it in Chrome / Edge / Brave / Arc:

1. Open `chrome://extensions` and switch on **Developer mode**.
2. Choose **Load unpacked** and select the `dist/` folder.
3. Open a new tab. Nook boots from a synchronous snapshot and hydrates from SQLite in the background.

`npm run dev` runs a web-preview fallback (direct SQLite worker, in-memory background emulation) so the UI and
`blocked.html` can be evaluated without installing the extension. Site blocking and host-permission-gated features
(weather, JSON metric feeds) only run for real in the extension.

## What’s inside

- **Focus suite** — clock, greeting, daily focus goal (manual or pulled from your top task), Pomodoro / Flowtime timer on
  `chrome.alarms`, full Focus Mode view, completion chime, focus stats with 12-month heatmap, streaks and best-hour grid.
- **Tasks** — multiple lists (with system Today / Inbox / Done), subtasks, priorities, due dates, recurrence, drag reorder.
- **Notes** — Markdown-lite editor with preview, checklists, pinning, full-text search (FTS5) and local revision history.
- **Ambience** — curated wallpapers plus your own uploads or **photos from a direct image URL** (fetched once on your
  click and saved to OPFS), rotation, adjustments, favorites, blur/dim/contrast/vignette; quotes & mantras library;
  synthesized Web Audio sound mixer (no audio files).
- **Workspace** — frequently visited pages widget (top 5 Chrome top sites with favicons, on-device only), countdowns, tab
  stash, tab launchers, dock / quick links, browser bookmarks viewer, metrics with history and optional JSON endpoint
  polling, optional weather (Open-Meteo or OpenWeatherMap) with one-click current-location detection.
- **Focus Blocker** — `declarativeNetRequest` redirects to a calm `blocked.html` pause page with a breathing guide and
  a five-minute pause. Host access is requested per site when you add a domain.
- **Balance Mode** — scheduled or manual quiet hours with a calm breathing screen and short overrides.
- **Customisation** — accent palettes, four font pairings, contrast boost, widget show/hide and drag-snap rails,
  ⌘/Ctrl+K command palette, ⌘/Ctrl+Shift+F Focus Mode.
- **Data portability** — JSON backup, raw SQLite export/import, CSV task import, quotes import, typed-confirmation
  factory reset, SQLite inspector, integrity check and storage stats.
- **Bug reports** — **Settings → About → Report a bug** builds a formatted diagnostic report with recent memory-only
  session logs, then opens a pre-addressed email draft to `parenthesis.in@gmail.com` (or lets you copy/download it).
  No task, note or password contents are included and Nook never sends anything automatically.
- **Encrypted Backup** — create a passphrase-protected vault (AES-256-GCM with a PBKDF2-SHA-256 derived key,
  600,000 rounds) and export/import a self-contained encrypted `.nookvault` file to move everything between devices
  without any account or network connection.

> **Deferred:** Google account login and Google Drive cloud sync are intentionally not enabled in this release. They
> will be added later — look for the `TODO(login + drive sync)` comments in `src/app/store/sync.ts`,
> `src/components/modals/SettingsModal.tsx` and `src/components/modals/settings/SyncTab.tsx`.

## Encrypted Backup

Nook can seal all of its tables into a portable, passphrase-protected file. Nothing is uploaded anywhere and no
network connection is used.

1. Open **Settings → Encrypted Backup** and create a vault with a passphrase (at least 8 characters) and an optional
   reminder.
2. Press **Download .nookvault** to export the encrypted file, or use the standard JSON / SQLite backups under
   **Settings → Data & backups**.
3. On another device, open **Settings → Encrypted Backup → Import .nookvault file…**, choose the file and enter its
   passphrase. Importing replaces the data and vault key on that device.
4. The derived key is held only in `chrome.storage.session` for the current browser session; **Lock now** clears it and
   **Use a different vault…** forgets the local vault binding without touching your local data.

How it works:

- **`src/shared/vault.ts`** — PBKDF2-SHA-256 key derivation (600,000 rounds, random 128-bit salt), AES-GCM vault
  envelope with authenticated header data, key-check verifier, passphrase validation and canonical content hashing.
- **`src/app/store/sync.ts`** — vault lifecycle (create / unlock / lock / forget / import / export), session key
  management and the cloud sync engine. The dormant Google Drive actions are isolated in `src/app/store/syncDrive.ts`
  for when login and Drive sync return; startup auto-sync and seamless watchers are disabled.
- **`src/app/drive.ts` / `src/app/googleAuth.ts`** — Drive v3 and OAuth helpers reserved for the future cloud sync
  milestone; they are not wired to any UI and no Google/Drive permissions are requested.
- **Not included in backups:** custom wallpaper image files (stored locally in OPFS) stay on the device that uploaded
  them; wallpaper metadata does sync.

## Architecture

```
newtab.html ── React UI ──► service worker (background.js) ──► offscreen document ──► SQLite worker
   │                              │                                │
   ├─ localStorage snapshot       ├─ alarms (timer, heartbeat)     ├─ OPFS VFS (nook.sqlite3)
   ├─ BroadcastChannel sync       ├─ declarativeNetRequest rules   └─ /assets/wallpapers in OPFS
   └─ Web Locks (nook-db)         ├─ optional metric polling
                                  └─ notifications / chime relay
```

- **`src/worker/`** — versioned schema (`PRAGMA user_version`), migrations, FTS5 indexes, OPFS → SAH pool → in-memory
  fallbacks, export/import/reset and aggregate queries (`focusStats`, `searchLocal`).
- **`src/background.ts`** — single owner of timers, DNR rules, metric polling and offscreen lifecycle; forwards
  `db-rpc` requests with Web Locks.
- **`src/app/`** — Zustand store slices (`store/`), platform/RPC helpers, asset resolver, ambient audio engine, weather
  client, encrypted vault backup and the web-preview background emulation.
- **`src/shared/`** — types, defaults, pure timer engine (`timer.ts`), date helpers, Markdown renderer, importers,
  weather mapping and vault crypto (`vault.ts`).
- **`src/components/`** — home widgets, overlays (Focus Mode, Balance, command palette), dock, and 12 modals including
  the nine-tab Settings dialog.
- **`src/styles/`** — design tokens (`base.css`), home and overlays (`home.css`, `home-extra.css`), modal interiors
  (`modals.css`, `modals-extra.css`), settings (`settings.css`) and the blocked page (`blocked.css`).

Cold start renders immediately from the `localStorage` snapshot (`nook:snapshot`) and then hydrates from SQLite; writes
broadcast a revision so other tabs refresh. Production bundle is ~5.4 MB including fonts and the SQLite WASM runtime.

## Permissions

| Permission | Why |
| --- | --- |
| `storage`, `unlimitedStorage` | settings, timer state, snapshots, local assets |
| `alarms` | Pomodoro timing, pause expiry and heartbeat while tabs are closed |
| `declarativeNetRequest`, `declarativeNetRequestWithHostAccess` | Focus Blocker redirect rules |
| `tabs`, `tabGroups` | tab stash capture and launcher windows |
| `offscreen` | owns the SQLite OPFS worker and plays the completion chime |
| `notifications` | optional desktop alerts when a focus block completes |
| `bookmarks` | read-only bookmarks viewer |
| `topSites` | reads Chrome’s local top-sites list for the Frequently visited widget; never leaves the device |
| `favicon` | loads Chrome’s built-in local favicons (`_favicon`) for those top sites; no third-party favicon requests |
| `geolocation` | optional weather: detects coordinates only after you press “Use my current location” or enable weather with no city; sent only to your chosen weather provider |
| optional `*://*/*` | requested only for blocked sites, weather providers, metric endpoints or a photo URL you explicitly fetch |

CSP: `script-src 'self' 'wasm-unsafe-eval'; object-src 'self';` with COOP `same-origin` and COEP `require-corp` for
OPFS / WASM isolation. No analytics, no remote fonts, no telemetry.
