# Nook public website

A static public-facing website for **Nook** — the landing page, feature documentation, getting-started guide, wallpaper directory and resource hub.

It is **not** the Nook browser extension. The extension source lives in the repository root and builds to `dist/` with Vite.

## Why this lives in `site/` instead of `public/`

The existing repository already uses `public/` as Vite’s static-assets directory for the extension (`manifest.json`, icons, starter wallpapers). Putting the showcase there would copy the whole website into the extension package and couple it to the app build.

To keep the website completely independent and avoid touching the Nook build, the showcase is a dedicated top-level folder:

```text
site/
├── index.html
├── assets/
│   ├── fonts/          # local DM Sans, Fraunces and JetBrains Mono variable fonts
│   ├── icons/          # Nook icons + locally cached source/resource favicons
│   ├── images/         # OG image, poster, generated source thumbnails
│   ├── screenshots/    # optimized WebP versions of Nook app screenshots
│   ├── video/          # install guide MP4
│   └── wallpapers/     # Nook starter previews + 4K high-quality landscape files
├── css/style.css
├── js/main.js          # theme, mobile nav, reveal, back-to-top
├── js/wallpapers.js    # wallpaper data + filtering + gallery lightbox
├── js/resources.js     # resource hub data + rendering
├── pages/
│   ├── cookies.html
│   ├── features.html
│   ├── guide.html
│   ├── privacy.html
│   ├── resources.html
│   ├── terms.html
│   └── wallpapers.html
├── robots.txt
├── sitemap.xml
└── README.md
```

## Pages

- **`index.html`** — brand intro, actual Nook dashboard screenshot, philosophy cards, feature showcase, how-it-works, wallpaper previews and closing CTA.
- **`pages/features.html`** — detailed feature docs grouped into Personalization, Productivity, Quick Access and Focus & Wellbeing, with benefits, usage steps and limitations.
- **`pages/wallpapers.html`** — 13 curated external wallpaper sites with search, category chips, pricing filter, alphabetical sort, clear-filters, masonry gallery + accessible lightbox, and wallpaper usage/resolution/licensing guidance.
- **`pages/guide.html`** — install video, how to load the extension, dashboard tour, tasks, timer, wallpaper customization, frequently visited sites and troubleshooting.
- **`pages/resources.html`** — official Nook links separated from third-party wallpaper, productivity, design and developer resources.
- **`pages/privacy.html`**, **`pages/terms.html`**, **`pages/cookies.html`** — Privacy Policy, Terms of Use and Cookie & Storage Policy, linked from every footer.

## Preview locally

The site uses relative paths only, so it works under a subdirectory such as GitHub Pages’ `/nook/` path. To simulate the deployment path locally:

```bash
# from the repository root
rm -rf /tmp/nook-site-server && mkdir -p /tmp/nook-site-server/nook
cp -R site/. /tmp/nook-site-server/nook/
python3 -m http.server 4173 --directory /tmp/nook-site-server
# open http://localhost:4173/nook/
```

Or serve the folder directly for a quick check:

```bash
python3 -m http.server 4173 --directory site
# http://localhost:4173/
```

No build step, backend, environment variables or secrets are required.

## Deployment (GitHub Pages)

Expected URL: **https://nook.parenthesis.in/** (GitHub Pages custom domain; Cloudflare Pages can serve the same `site/` folder).

A dedicated workflow is included at `.github/workflows/pages.yml`. It deploys the `site/` folder whenever `master` changes under `site/` (or manually via `workflow_dispatch`). It does not touch the existing CI or Release workflows.

One-time repository setting (needs repository admin):

1. Open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push/merge to `master` or run the **Deploy public website** workflow.

The workflow uses `actions/configure-pages`, `actions/upload-pages-artifact` and `actions/deploy-pages` — the existing Pages settings are not modified in code.

## Performance, SEO & hosting headers

- **Non-blocking CSS:** each page inlines a small critical baseline style and loads `css/style.css` via `rel="preload"` + `onload` (with a `<noscript>` fallback). All JavaScript is deferred.
- **Responsive images:** screenshots and landscape wallpapers have 480w/640w/1280w WebP variants and `srcset`/`sizes`; 4K originals are reserved for the copy-URL buttons.
- **Structured data:** every page includes JSON-LD (`WebSite`, `SoftwareApplication`, `WebPage`/`CollectionPage`/`HowTo`, `BreadcrumbList`, and `ItemList` where useful).
- **Canonical URL:** all canonical/Open Graph/sitemap URLs use `https://nook.parenthesis.in/`.
- **HSTS:** `site/_headers` sends `Strict-Transport-Security` plus nosniff/frame/referrer/permissions headers on hosts that support `_headers` (Cloudflare Pages). GitHub Pages ignores `_headers`; enable **Enforce HTTPS** in GitHub Pages settings or put Cloudflare in front of the domain to add HSTS at the edge.

## Google Analytics (optional)

`site/js/analytics.js` loads Google Analytics 4 only when a valid Measurement ID is set:

```js
const GA_MEASUREMENT_ID = 'G-XXXXXXXXXX'; // replace with your GA4 Measurement ID
```

While the placeholder is present, no Google Analytics script or request is loaded. Once configured, outbound/CTA events are sent as `nook_release_click`, `nook_github_click`, `nook_cta_click`, and `nook_contact_click`; mark any of these as conversions in GA4 if you want conversion reporting. The Privacy Policy and Cookie & Storage Policy already describe the optional GA4 cookies and data processing.

For GitHub Pages deployments, the workflow reads the `GA_MEASUREMENT_ID` repository or `github-pages` environment secret and injects it into `site/js/analytics.js` in the build artifact before upload. For Cloudflare Pages, add `GA_MEASUREMENT_ID` as a Cloudflare environment variable and run the same injection step in the build command (or set the ID directly in `site/js/analytics.js`).

## Updating content

### Wallpaper sources and gallery

Edit `js/wallpapers.js`:

- `sources` — website name, URL, description, categories, verified pricing label/group, platforms, featured flag, thumbnail and favicon paths.
- `previews` — gallery title, category, source name/link, thumbnail, preview image, `high` (highest-quality image used by the Copy URL buttons) and alt text.
- `categories` — filter chips.

Filtering, rendering, sorting and the lightbox are generic and driven by this data file. Use local, appropriately licensed preview images; do not copy third-party wallpapers into the repository without permission.

### Resources

Edit `js/resources.js` — add or adjust items in the `groups` array. Official Nook links are static in `pages/resources.html` and the shared footer so they remain clearly separate from third-party services.

### Header, footer and metadata

The generated pages are static HTML. For a one-off page edit, edit the HTML files directly. If regenerating from a template, keep relative links (`../` on subpages, `./` on the homepage) and `data-root` in sync.

## Assets and credits

- **Nook app screenshots** (WebP, 640w/1280w) — from the project’s own `store/screenshots/` captures of the real extension.
- **Nook starter wallpapers** — the six bundled landscape scenes from `public/wallpapers/` (already part of the Nook project). Optimized 640w/1280w previews live in `assets/wallpapers/`; 3840×2160 (4K) landscape versions live in `assets/wallpapers/high/` for the highest-quality copy URL buttons.
- **Source thumbnails** — original abstract vector covers generated for the directory cards; no third-party wallpapers are bundled.
- **Source/resource favicons** — small site icons cached locally for card identification; all trademarks belong to their respective owners.
- **Install guide video** — copy of `store/nook-install-guide.mp4` with poster image; created for Nook.
- **Fonts** — locally bundled variable fonts from the existing project’s `@fontsource-variable` packages (DM Sans, Fraunces, JetBrains Mono).

Nook does not host or redistribute wallpapers from external websites. Each external site and creator keeps its own license and terms.

## Quality checks performed

- All internal links resolve under the `/nook/` subdirectory base path.
- External directory and resource URLs checked against their live destinations (ESA link updated to the verified `/ESA_Multimedia/Images` gallery; Bing redirects to Microsoft’s official Bing Wallpaper site).
- Keywords, category filters, pricing filter, alphabetical sort and clear-all tested.
- Lightbox keyboard controls (Escape, ArrowLeft/ArrowRight), focus return and backdrop close tested.
- Highest-quality Copy URL buttons tested on homepage tiles, gallery cards and lightbox.
- Dark/light theme toggle persists in localStorage.
- Mobile navigation, responsive layouts, reduced motion, focus states and skip link checked.
- Image loading, console errors, existing Nook build/typecheck/tests verified unaffected.

## Remaining manual configuration

- Enable **GitHub Pages → Source: GitHub Actions** once in repository settings (requires admin).
- If a custom domain or different repository name is used, update the canonical/Open Graph URLs and `sitemap.xml` from `https://nook.parenthesis.in/` to the new base URL.
