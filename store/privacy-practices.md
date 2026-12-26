# Chrome Web Store — Privacy practices worksheet

Use this when filling in **Privacy practices** in the Chrome Web Store Developer Dashboard.

## Single purpose

Nook replaces the browser's new-tab page with a local-first personal dashboard for focus, planning and quick access
to links — combining tasks, notes, timers, wallpapers and an optional site blocker in one new-tab surface.

## Permission justifications

| Permission | Justification |
| --- | --- |
| `storage` | Stores user settings, app state, snapshots and small local preferences in the browser profile. |
| `unlimitedStorage` | Nook stores tasks, notes, focus history, a SQLite database and locally saved wallpaper images (which users may upload or fetch from a URL); unlimitedStorage prevents eviction of user-created data under storage pressure. No data is stored remotely. |
| `alarms` | Schedules Pomodoro focus/break completion, blocker pause expiry and a heartbeat while tabs are closed. |
| `declarativeNetRequest`, `declarativeNetRequestWithHostAccess` | Powers the optional Focus Blocker: redirects only domains the user explicitly adds to Nook's calm pause page during focus sessions/schedules. Rules are user-created and stored locally. |
| `tabs` | Used only when the user clicks "Stash this window" (captures titles/URLs/favicons of tabs in the current window to a local stash) and by the launcher feature to open the grouped links the user configured. Nook does not read browsing history. |
| `tabGroups` | Used by the launcher feature to open user-configured link groups in new tabs/windows organized as the user requested. |
| `offscreen` | Runs the bundled SQLite WebAssembly worker required for the local OPFS database, and plays the locally synthesized completion chime. Offscreen document loads only extension-owned scripts; no remote content. |
| `notifications` | Optional desktop notification when a focus block or break completes (can be disabled in Timer settings). |
| `bookmarks` | Read-only bookmarks viewer inside Nook's Bookmarks dialog; Nook does not modify bookmarks. |
| `topSites` | Populates the optional "Frequently visited" home widget with Chrome's local top-sites list (top 5 sites). The list is read on-device only, never sent to the developer or any third party. The widget can be hidden in Settings → Appearance. |
| `favicon` | Displays each top site's favicon in the Frequently visited widget using Chrome's built-in `_favicon` endpoint (local browser favicon cache). Nook does not query third-party favicon services; missing icons fall back to a locally drawn monogram. |
| `geolocation` | Optional weather feature: used only after the user clicks "Use my current location" (or turns weather on with no city), to get the device's current latitude/longitude. Coordinates are stored locally and sent only to the weather provider the user selected (Open-Meteo or OpenWeatherMap) to fetch the forecast; the developer never receives location data. |
| Optional host permissions `*://*/*` | Requested at runtime only for a specific site when the user chooses it: adding a domain to the Focus Blocker, connecting a weather provider, saving a JSON metric feed endpoint, or fetching a photo from an image URL. No host access is requested at install. |

### Remote code

- **Are you using remote code?** No.
- All JavaScript, CSS, fonts, icons, audio synthesis code and the SQLite WASM binary (`sqlite3.wasm`) are bundled inside
  the extension package.
- `'wasm-unsafe-eval'` in the extension CSP is required only to instantiate the bundled SQLite WebAssembly database.
- Nook never loads or executes remote scripts, eval, or remote iframes. Optional network calls are data-only (`fetch`
  for weather JSON, metric JSON, or user-requested image bytes).

### Optional host permissions detail

Nook declares `optional_host_permissions: ["*://*/*"]` so it can ask for a single origin at runtime from a user click:
- Focus Blocker: `*://*.domain.tld/*` for a domain the user adds.
- Weather: Open-Meteo or OpenWeatherMap API origins after the user presses Connect.
- Metrics: the specific endpoint origin the user enters.
- Photo from URL: the specific image host origin the user enters.
- All requests are direct browser fetches with `credentials: 'omit'`; there is no developer server or proxy.

## Data usage disclosures (Developer Dashboard checkboxes)

Nook does **not** collect or transmit user data to the developer or any analytics/advertising party.

- Personally identifiable information — **No**
- Health information — **No**
- Financial and payment information — **No**
- Authentication information — **No** (Nook has no accounts or sign-in in this release; no Google Drive/Firebase login is included)
- Personal communications — **No**
- Location — **No** (not collected by the developer. Optional weather can auto-detect the device's coordinates only after the user clicks "Use my current location" or enables weather; the coordinates stay on-device and are sent directly to the chosen weather provider to fetch the forecast)
- Web history — **No** (Nook does not read browsing history or transmit it; the `topSites` permission only reads Chrome's local top-sites list to render the on-device Frequently visited widget, which the user can hide; tab stash reads open tabs only when the user clicks Stash this window)
- User activity — **No**
- Website content — **No**

Additional data-handling statements:
- Data is stored locally only; removing the extension or using **Settings → Data & backups → Factory reset Nook** deletes it.
- No data is sold, used for advertising, or transferred to third parties except the direct user-initiated requests described above.
- No data is used for purposes unrelated to Nook's single purpose.
- No creditworthiness or lending purposes.

## Privacy policy

- Host `store/privacy-policy.md` at a public HTTPS URL (GitHub Pages, Notion, personal site, etc.) and paste that URL
  into **Privacy policy URL** in the Developer Dashboard. A public URL is required before submission.

## Test instructions for reviewers

1. Install Nook and open a new tab (`chrome://newtab`). The dashboard appears entirely offline; no network requests
   are needed to evaluate the core features.
2. **Tasks:** open the dock → Task board (list icon). Add a task ("Add task"), expand it to add a subtask, change
   priority/due date, drag rows to reorder, and check it off. Changes persist across new tabs.
3. **Notes:** dock → Notes. Click "New note", type Markdown (e.g. `# Heading`, `- [ ] item`, `**bold**`), switch to
   Preview; the revision history pane appears on the right.
4. **Focus timer & stats:** on the home page press "Start focus" on the Focus Timer card; pause/reset or use the dock's
   Focus Mode button. Stats modal shows local aggregates.
4b. **Frequently visited:** the home rail includes a Frequently visited widget showing up to 5 top sites from Chrome's
   local top-sites list with favicons loaded through Chrome's built-in `_favicon` endpoint (falling back to local
   monograms). It can be hidden or moved in Settings → Appearance.
5. **Wallpapers:** dock → Wallpapers. Select a bundled wallpaper or upload a JPG/PNG/WebP/AVIF file. "From URL" fetches
   a direct image URL after Chrome asks for permission to that specific site. All images are saved locally in OPFS.
6. **Focus Blocker (optional host permission):** Settings → Focus Blocker → enable, add `example.com`, choose
   "Always"; Chrome asks for access to that domain only. Visit `https://example.com` — Nook redirects to its calm
   `blocked.html` page, where blocking can be paused for 5 minutes.
7. **Encrypted Backup:** Settings → Encrypted Backup. Create a vault with a passphrase, download a `.nookvault` file,
   import it on a fresh profile with the same passphrase. Works offline.
8. **Data tools:** Settings → Data & backups. Export JSON/SQLite, import, factory reset (requires typing RESET).
9. **Report a bug:** Settings → About → Report a bug. Fill a description, inspect the preview, and test Download /
   Copy / Email report (opens a `mailto:` draft to parenthesis.in@gmail.com in the default mail app; nothing is sent
   automatically).
10. **Weather/metrics/photo URL (optional, network):** Settings → Weather → "Use my current location" asks for the
    weather host permission and the browser's location permission, then stores coordinates locally and fetches the
    forecast (or enter a city manually). Metrics and photo URLs likewise use their own per-site prompt.

No sign-in or test credentials are needed. All core features are local and work with the network disconnected.
