# Deploying Nook to the Chrome Web Store

This folder contains everything needed for the store submission. The packaged upload is created by `npm run package`
(not committed to git; it lands in `release/`).

## 0. One-time prerequisites

1. Register a Chrome Web Store developer account at https://chrome.google.com/webstore/devconsole (one-time $5 fee,
   Google account + identity verification).
2. Host the privacy policy publicly. The public website includes it at
   `https://parenthesis-in.github.io/nook/pages/privacy.html` once GitHub Pages is enabled from the `site/` folder
   (source files: `site/pages/privacy.html`, `store/privacy-policy.md`). If Pages is not enabled yet, publish
   `store/privacy-policy.md` as a public Gist/Notion page and use that URL until the site is live.
3. Decide the listing visibility:
   - **Unlisted** = only people with the link can install (good for first testing).
   - **Public** = searchable in the Chrome Web Store.
   - **Private** = only your trusted testers / Workspace domain.

## 1. Build and package

```bash
npm install
npm run typecheck
npm run package
```

`npm run package` runs the production build, validates the version in `package.json` against
`public/manifest.json`, checks required files exist, and produces:

```
release/nook-1.2.7.zip
```

The ZIP has `manifest.json` at its root (required by the Web Store) and contains no dev dependencies or source maps.
It also prints the SHA-256 for your records. If you change the version, bump it in both `package.json` and
`public/manifest.json` (and `src/shared/defaults.ts` + `src/components/modals/settings/AboutTab.tsx`) first.

Quick manual sanity check before uploading (optional):

```bash
unzip -l release/nook-1.2.7.zip | head -20
```

## 2. Upload the new item

1. Open https://chrome.google.com/webstore/devconsole → **Add new item** (or click your existing item).
2. Upload `release/nook-1.2.7.zip`.
3. In the item's **Build** tab, check that the version shows `1.2.7` and that there are no manifest warnings.

## 3. Fill in the Store listing tab

Copy/paste from `store/listing.md`:

- Item name: `Nook — A quiet corner for deep focus`
- Short description: copy from listing.md (≤132 chars)
- Detailed description: copy from listing.md
- Category: **Productivity** · Language: **English**
- Upload screenshots from `store/screenshots/` in order `01` → `05` (1280×800 PNG).
- Upload `store/promo-440x280.png` as the small promo tile.
- Icon: `dist/icons/icon128.png` is inside the package; the dashboard picks it up automatically.

## 4. Fill in the Privacy practices tab

Use `store/privacy-practices.md`:

- Single purpose statement
- Permission justifications (each row in the table)
- Remote code: **No**
- Data usage checkboxes: **No** for all categories
- Privacy policy URL: the public URL you hosted in step 0
- Test instructions for reviewers: copy the section from `store/privacy-practices.md`

## 5. Distribution tab

- Visibility: Public / Unlisted / Private
- Pricing: Free
- Regions: all (or select markets)
- Submit for review.

## 6. Review & after publishing

- First reviews can take from a few hours to several days. Watch the developer email for questions; reply from the
  Developer Dashboard.
- If review rejects something, fix it, bump the version, run `npm run package`, and upload a new ZIP in the same item.
- To publish an update later:
  1. Bump version in `package.json` + `public/manifest.json` (+ `APP_VERSION` in `src/shared/defaults.ts` and
     `AboutTab.tsx`).
  2. `npm run package` → upload `release/nook-<version>.zip` to the existing item.
  3. Submit the update for review.

## Store submission checklist

- [ ] Developer account registered and verified
- [ ] Privacy policy hosted at a public HTTPS URL
- [ ] `npm run typecheck` passes
- [ ] `npm run package` created `release/nook-1.2.7.zip`
- [ ] ZIP uploaded and manifest version verified in Developer Dashboard
- [ ] Store listing copy + 5 screenshots + promo tile uploaded
- [ ] Privacy practices fields / permission justifications / remote code = No filled in
- [ ] Reviewer test instructions added
- [ ] Distribution visibility chosen
- [ ] Submitted for review
