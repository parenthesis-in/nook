# Nook Privacy Policy

**Effective date:** 24 December 2026
**Contact:** parenthesis.in@gmail.com

Nook ("the extension") is a local-first new-tab dashboard for Chrome, Edge, Brave and Arc. This policy explains what
data Nook handles and how.

## Short version

- Nook has **no user accounts, no analytics, no telemetry, no advertising and no developer-operated server**.
- Your tasks, notes, quotes, focus history, settings, wallpapers and other Nook data are stored **only on your device**
  inside your browser profile (SQLite/OPFS and localStorage).
- Nook does not sell, rent or share your data with anyone.
- Nook makes **no network requests by default**. Optional network requests happen only when you explicitly use a
  feature that requires them (listed below).

## Data stored on your device

Nook stores the following locally in your browser profile: tasks and lists, notes and their revisions, quotes and
mantras you add, countdowns, focus sessions and statistics, settings, saved wallpapers (including images you upload or
fetch from a URL), quick links, tab stashes, launchers, metrics you configure, and locally cached weather data. This data
is not transmitted to the developer.

You can erase this data at any time from **Settings → Data & backups → Factory reset Nook**, or by removing the
extension from your browser. Removing the extension deletes its local browser storage.

## Optional network requests

Nook only contacts third parties when you choose to use a feature that needs it:

| Feature | When it contacts the network | What is sent | Destination |
| --- | --- | --- | --- |
| Weather (off by default) | Only after you enter a city and press **Connect & fetch**, press **Use my current location**, or press **Refresh now** | City name (for geocoding) or coordinates (entered or detected by the browser), and weather API parameters; an API key you supply if using OpenWeatherMap | Open-Meteo (`api.open-meteo.com`, `geocoding-api.open-meteo.com`) or OpenWeatherMap (`api.openweathermap.org`) |
| JSON metric feeds (opt-in) | Only after you add an endpoint and press **Save / Poll now**, or enable polling | A plain HTTP GET without cookies or credentials | The endpoint URL you enter |
| Photo from URL | Only when you paste an image URL and press **Fetch & add**, after granting site access | A GET request for the image | The image host you enter |
| Search / opening links | Only when you submit a search or click a link | Your search query or the URL you open | The search engine or website you chose |
| Bug report email | Only when you press **Email report** | Opens a draft in your default email app addressed to parenthesis.in@gmail.com containing the form content, diagnostics and recent logs you choose to include | Your own email provider (nothing is sent automatically by Nook) |

Optional host access (`*://*/*`) is requested one site at a time at runtime for blocked sites, weather providers,
metric endpoints and photo URLs. Nook does not read those sites except to provide the feature you requested.

## Bug reports

The **Report a bug** dialog builds a report locally. It includes your description, steps, app/diagnostics information
and recent in-memory session logs if you leave that checkbox enabled. Logs are held only in memory and are sanitized
for tokens/keys. Nook does not include task, note or password contents in the report and does not send it
automatically — you review and send it from your own email app.

## Permissions

- **storage / unlimitedStorage** — save your local Nook data and locally stored wallpaper images.
- **alarms** — schedule Pomodoro timing, pause expiry and background heartbeat while tabs are closed.
- **declarativeNetRequest / declarativeNetRequestWithHostAccess** — apply the Focus Blocker rules for domains you
  explicitly add and grant access to.
- **tabs / tabGroups** — tab stash captures the tabs in your current window when you click **Stash this window**;
  launchers open the links you grouped.
- **offscreen** — run the local SQLite WebAssembly worker and play the locally synthesized completion chime.
- **notifications** — optional desktop notifications when a focus block completes.
- **bookmarks** — read-only bookmarks viewer in Nook's Bookmarks dialog.
- **topSites** — reads Chrome's local top-sites list (top 5 sites) to display the optional Frequently visited widget on
  the new-tab page. This data stays on your device, is never sent to the developer or any third party, and the widget can
  be hidden in Settings → Appearance.
- **favicon** — loads favicons for those top sites from Chrome's built-in local `_favicon` endpoint. Nook does not
  request favicons from third-party services; if an icon is unavailable, a locally drawn monogram is shown.
- **geolocation** — optional weather only: when you press "Use my current location" (or turn weather on with no city),
  Nook asks the browser for your current latitude and longitude. Coordinates are stored locally and sent only to the
  weather provider you chose (Open-Meteo or OpenWeatherMap) to fetch the forecast. The developer never receives location
  data, and you can always enter a city manually instead.
- **optional host permissions** — requested only for the specific site you choose for blocker, weather, metric or
  photo-URL features.

## Children's privacy

Nook is a general productivity tool and is not directed at children. Nook does not knowingly collect personal
information from anyone.

## Changes

If this policy changes, the updated policy will be published at the URL used in the Chrome Web Store listing with a
new effective date.

## Contact

Questions about this policy: **parenthesis.in@gmail.com**
