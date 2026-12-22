# TripKit

A trip companion that works offline: a countdown to departure, a packing and to-do list that follows the
vehicle and the kind of holiday, two lists of your own for what to buy and what to taste before coming home,
and a quiz and prediction game for the journey itself. Installed as a PWA
from GitHub Pages, on Android or iOS, and usable in a desktop browser; no backend.

The repository is still called `quiz-trip`; the app is served from its own subdomain, `https://trip.kitshelf.app`.

## Development

Requires Node 26 (see `.github/workflows/deploy.yml`).

```bash
npm install
npm run dev        # http://localhost:5173/
npm test           # unit tests (Vitest)
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ with the service worker at http://localhost:4173/
```

The service worker only runs in the production build, so test offline behaviour with `npm run build && npm run preview`.

The development server also shows every building block of the design on one page, at `http://localhost:5173/#/tasarim`;
production builds leave that page out.

## Design

The design is specified in `docs/design/tripkit-theme/THEME.md`, with screenshots and static HTML of the screens next to
it. The theme and the shared components live in [kitshelf-ui](https://github.com/TolgaSenerHollyPalm/kitshelf-ui),
which every KitShelf kit uses; `package.json` pins its tag. In the code:

- Colours, sizes and radii are tokens in `kitshelf-ui/styles/tokens.css`, with the dark theme redefining the same list.
  The dark list applies under `<html data-scheme="dark">`, not a media query: the Görünüm setting (Oto, light or dark,
  `kitshelf-ui/app/appearance.ts`) decides, and an inline script in `index.html` sets it before the first paint.
- Bricolage Grotesque (headings, large figures) and Figtree (everything else) come with kitshelf-ui, latin and
  latin-ext only; `vite.config.ts` adds `woff2` to the service worker's precache so the fonts also show offline.
- `src/ui/` keeps what only TripKit uses: the trip colours, the countdown, the game lists, the holiday and transport
  icons.
- A trip's colour comes from its holiday type in `src/ui/tripTheme.module.css` and appears only on the countdown card,
  the featured trip on the home screen and the holiday type chip.
- Text keeps a contrast of at least 4.5:1 and icons and field edges 3:1, in both themes.

## Destinations

`public/destinations.json` lists the countries and cities a trip can be created for; `src/trips/destinations.ts`
imports it as the copy built into the app, which a first, offline launch uses. Adding a city there is enough —
no code change — but the app only picks up the published file after a deploy.

Packs are pinned to a destination: `country` plus `cityId`, both in the pack and in `index.json`. A pack without a
`cityId` is for the whole country. A trip that names only a country gets every pack of that country; a trip that also
names a city gets that city's packs and the whole country's.

`CY` is listed as Kuzey Kıbrıs, but the code is the whole island's: adding the south means telling the two apart in the
name, in the packs without a city and in `isAbroad`, which hides travel English there.

## Question packs

Packs live in `public/packs/` and are listed in `public/packs/index.json`. The `eg-sharm-el-sheikh` pack is also built into the app, so a fresh install can play offline straight away.

`npm test` checks every pack against the schema and against `index.json` (question count, version, title…). The deploy workflow runs the tests first, so a broken pack is never published. Bump a pack's `version` (in the pack and in `index.json`) whenever its content changes.

To publish a new pack or an update: put the file in `public/packs/`, list it in `index.json` with its `country`
and `cityId` (none for a whole country), bump `version` if the pack already existed, and push to `main`. Once the deploy has finished,
players press **Paketleri getir ve güncelle** on the trip's own **Soru paketleri** screen; a trip only ever
downloads the packs of the place it goes to. Packs with a higher version replace the old copy, and a pack that
fails to download or validate keeps its old copy; trips are never touched.

GitHub Pages' CDN keeps serving the previous `index.json` and pack files for up to 10 minutes after a deploy (`cache-control: max-age=600`; it ignores query strings and `no-cache` request headers, so the app cannot bypass it). If the app says everything is up to date or that the server file is not updated yet, try again a few minutes later.

A pack can bring its own question categories, which is what a themed pack (a hotel, a series, a park) needs:
`"categories": [{ "id": "spongebob", "label": "SpongeBob" }, …]`. Every question's `category` must be one of the
pack's ids. A pack without a `categories` list uses the built-in six (`history`, `mythology`, `geography`, `food`,
`language`, `culture`).

Prediction templates are `number` or `choice`. A number template can have:

- `format: "duration"`: the value is a number of minutes, entered and shown as HH:MM.
- `params`: bounds that depend on the trip, entered in the app's trip settings, e.g.
  `"params": { "min": { "key": "minFloor", "label": "En alt kat" }, "max": { "key": "maxFloor", "label": "En üst kat" } }`.
  Templates that need the same value share the `key`.

## Backups

Everything stays on the device, so a backup is a file the user keeps: Ayarlar › Yedek saves the trips and the downloaded
question packs (`tripkit-yedek-YYYY-MM-DD.json`) through the phone's share sheet, or as a download where files cannot be
shared, and restores them from such a file. The format, the checks and the screens come from
[kitshelf-ui](https://github.com/TolgaSenerHollyPalm/kitshelf-ui)'s backup; `src/backup/tripkitBackup.ts` is TripKit's
adapter and `restoreBackup` in `src/storage/db.ts` writes a restore in one IndexedDB transaction.

- **Merge** adds the trips and packs the device lacks and keeps the newer copy of those it has: a trip by its `updatedAt`
  (stamped on every save; older records without one count as the oldest), a pack by its `version`.
- **Replace** empties both stores and writes the backup's trips and packs.
- Deletions do not travel: merging an older backup brings back a trip deleted since.
- A trip changed on two devices keeps the newer copy as a whole, with no merging of single items, and "newer" follows
  each device's own clock.
- A backup's `dataVersion` is the database version (4). Raising the database version needs the same migrations in
  `migrateTripkit`, or older backups stop opening.

## Deployment

Every push to `main` runs `.github/workflows/deploy.yml`, which tests, builds and publishes `dist/` to GitHub Pages at `https://trip.kitshelf.app`.

One-time setup: in the repository go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. On the GitHub Free plan Pages only works for public repositories.

The custom domain is set under **Settings → Pages → Custom domain**; its DNS is a `CNAME` from `trip` to `<user>.github.io` in Cloudflare, proxy status *DNS only*. No `CNAME` file is needed because the site is published by a GitHub Actions workflow. The Vite `base` in `vite.config.ts` is `/` because the app sits at the root of that domain; it has to go back to `/<repository>/` if the custom domain is ever removed.

## Icons

`public/favicon.svg` is the source for every app icon. After changing it, regenerate the PNGs (macOS only, uses the built-in `sips`):

```bash
npm run icons
```
