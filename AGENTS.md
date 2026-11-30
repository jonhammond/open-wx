# AGENTS.md

## Project

open-wx is a weather dashboard for any US location: live radar, current conditions, active alerts, and a 3-day forecast. Next.js App Router, no database, all data from free public APIs. Hosted on Vercel Hobby at `https://open-wx.jonhammond.org`.

[APP_PLAN.md](APP_PLAN.md) is the source of truth for decisions, architecture, and build order. Read the relevant section before changing behavior it covers.

## Boundaries

- US and territories only (NWS coverage). No second forecast provider.
- No accounts, database, server-side saved state, autocomplete, or push notifications.
- NWS, Nominatim, and the Census geocoder are called server-side only. The browser talks to this app, the basemap host, and the NOAA radar hosts.
- Nominatim policy: max 1 req/s (a per-instance serial queue in the adapter), results cached, identifying User-Agent, OSM attribution shown.
- Vercel Hobby is personal, non-commercial use only.

## Stack

| Layer | Package |
|---|---|
| Framework | `next` 16.4 (App Router, Turbopack, Cache Components) |
| UI runtime | `react` 19.3 |
| Styling | `tailwindcss` 4.3 |
| Validation | `zod` 4.6 |
| Map | `maplibre-gl` 6.20 (client-only) |
| Charts | `recharts` 3.11 |
| Icons | `lucide-react` 1.84 |
| Tests | `vitest` 5.1, `@playwright/test` 1.65, `msw` 3.0 |
| Runtime | Node 26 (`.nvmrc`, `engines`), npm |

Commands: `npm run lint`, `npm run typecheck`, `npm test` (Vitest, `lib/**/*.test.ts`), `npm run test:live` (opt-in; the same NWS functions against the real api.weather.gov), `npm run test:e2e` (Playwright; builds, then runs `next start` on port 3100 with `MOCK_UPSTREAM=1`), `npm run build`. CI (`.github/workflows/ci.yaml`) runs all of them on pull requests and on `main`.

Check Next 16.4 and MapLibre 6 APIs against current docs before writing code; do not rely on memory.

## Core

- Location state is the `?q=` URL param plus an optional `?units=si` and an optional `?vs=` (a second location to compare). No client-side location state. `compareQueries` (`lib/location/compare.ts`) is the one place that reads `q` and `vs` from `searchParams`: the page and `generateMetadata` both call it, so they hand `resolveLocationOnce` the same strings and each place is looked up once per request. It drops a `vs` that is blank or equal to `q`.
- Compare (`/?q=A&vs=B`) renders `LocationDashboard` (`app/page.tsx`) once per column inside `.compare`, each column in its own `Suspense` and error boundary, with no radar panel. In a column, panel ids carry the column prefix (`a-now`, `b-now`), the column title is the `h2` and panel headings are `h3`, and the page has one visually hidden `h1`. Without `vs` the markup is the single view, unchanged. Recent locations are browser history, not location state: the last 5 resolved, in-coverage locations in `localStorage` (`open-wx:recent:v1`), written by `RecordRecent` from `Dashboard` and read by `RecentLocations` with `useSyncExternalStore` and an empty server snapshot (`components/recent-locations.client.tsx`; list rules in `lib/location/recent.ts`, which checks the stored text by hand). Every storage call is in try/catch, and the list never feeds the search field. Conversion to metric happens at render (`lib/units.ts`), never in the cached NWS functions.
- Data access lives in `lib/`. NWS functions use `'use cache: remote'` with `cacheLife` (the default `'use cache'` store is per-instance memory). The geocoder wraps fetch plus schema parse in `unstable_cache` (30 d) because remote entries are dropped on every deploy. Its key is a name, `GEOCODE_CACHE_VERSION`, and the query, not the code (`withGeocodeCache` passes a bound function), so no deploy empties it: raise `GEOCODE_CACHE_VERSION` (`lib/location/geocode.ts`) whenever a geocoder's output changes. A unit test fails when the recorded place format changes without it. Cache only successful upstream responses.
- Geocoding is `withRefinement(withGeocodeCache(withFallback(nominatim, census, isStreetAddress)), withGeocodeCache(quickCensus, "geocode-census"))` (`lib/location/geocode.ts`). Census (`lib/location/census.ts`) is tried only for text that starts with a house number. Fallback: Nominatim returns no match or throws; if Nominatim threw and Census finds nothing, the Nominatim error is rethrown, so an unconfirmed miss is never cached. Refinement: Nominatim returns an `approximate` place (in coverage, no house number); Census gets 3 s and no retry, its match replaces the place, and a miss or failure leaves the place standing. The refinement sits outside the Nominatim cache, so a Census failure is logged and not cached.
- Every upstream call goes through the client wrapper: User-Agent and `API-Key` headers, 8 s timeout, one retry on 5xx or timeout.
- Upstream responses are parsed with Zod schemas before use. Zod is server-only: a module a client component imports must not import it. In the browser it adds its runtime to the bundle and probes `Function("")`, which the CSP blocks and Chrome reports as a violation.
- Expected states (no match, outside coverage, no forecast, no radar) are returned as a discriminated union. Only unexpected failures throw.
- Times are formatted on the server in the location's `timeZone` from `/points`. One exception: the radar timestamp changes in the browser after load, so it is formatted there with the same explicit `timeZone`, never the browser's zone.
- A server component that reads the clock calls `await connection()` first: with `partialPrefetching`, a prerender pass resolves `searchParams` and cached data, and `Date.now()` reached there is an error.
- Env is validated in `lib/env.ts` and read through `getEnv()`; `instrumentation.ts` calls it at startup, so a missing value stops the server. `NWS_USER_AGENT` and `NWS_API_KEY` are required and server-only. Real values live in `.env.local` and Vercel project env.
- E2E upstream mocks are MSW handlers in `e2e/mocks/`, started inside the Next server by `instrumentation.ts` when `MOCK_UPSTREAM=1`. Unhandled requests fail (`onUnhandledFrame: 'error'`). MSW bypasses Next's `fetch` cache, so `fetch`-level caching cannot be asserted in E2E. A latitude picks a mock scenario (failing, slow, stale, marine, another zone); see the constants in `e2e/mocks/handlers.ts`.
- NWS data access is two layers: `fetch*(client, ...)` does the request and mapping and is what unit tests call; the exported `get*` wraps it in `'use cache: remote'`. Recorded upstream responses live in `e2e/mocks/fixtures/nws/`.
- An error thrown inside a `'use cache'` function reaches its caller as a generic `Error`; only `digest` survives. `NwsError` puts the HTTP status in its `digest`, and code outside the cache reads it with `httpStatusOf` (`lib/nws/client.ts`), never `instanceof` or `.status`.
- Radar is fetched by the browser, not the server: the MapLibre basemap (OpenFreeMap), MRMS WMS tiles and `GetCapabilities` (`opengeo.ncep.noaa.gov`), and the RIDGE loop GIF (`radar.weather.gov`). The map covers five MRMS mosaics (`conus`, `alaska`, `hawaii`, `carib`, `guam`), picked by bounding box in order, first match wins; a point outside all of them gets the loop. The `MOSAICS` list, URLs, and the map/loop/none choice are in `lib/radar/source.ts`; frame-time parsing, the label, and the loop's frame choice (`loopFrames`: at most 10 frames on a 6-minute grid) are in `lib/radar/frame-time.ts`; the loop's state is a reducer in `lib/radar/loop.ts`, and the map mounts only the newest frame until Play or the slider is used (one raster layer per frame, switched by `raster-opacity`), and drops back to the frame on screen when the map is moved while paused; corrections to the upstream basemap style (an icon the sprite names differently) are in `lib/radar/basemap.ts`, applied with MapLibre's `transformStyle`.
- E2E specs import `test` and `expect` from `e2e/test.ts`, not `@playwright/test`: it answers the basemap, WMS, and loop hosts with `page.route`, since MSW in the server never sees browser requests.
- Security headers, including the enforced Content-Security-Policy, are set in `next.config.ts` `headers()`. No nonce: it would rule out the prerendered shell. A new host the browser contacts needs a CSP entry there; the E2E fixture (`e2e/test.ts`) fails any spec whose page logs a CSP violation or fires a `securitypolicyviolation` event (a blocked `eval` inside try/catch fires the event and logs nothing).
- Link previews: `generateMetadata` in `app/page.tsx` and the `/og` route handler (`app/og/route.tsx`, `next/og`) both get the place from `sharePlace` (`lib/location/share.ts`). The page and its metadata share one lookup per request through `resolveLocationOnce` (React `cache()`, keyed on the first `q` string, never the array). Metadata for input that does not resolve, or whose lookup throws, is `{}`, so the layout's applies. `<meta name="description">` is the one tag not from the Metadata API: `app/layout.tsx` writes it by hand in `<head>`, because the page's metadata depends on `?q=` and Next streams all of it into `<body>` for browsers, where Lighthouse does not count a description. No `metadata` export or `generateMetadata` may set `description` (Next would emit a second tag); per-place text goes in `openGraph.description` and `twitter.description`. An E2E spec asserts one description tag, in the head, for a browser and a bot. Text drawn on the card goes through `cardText` first: `next/og` fetches Google Fonts for any character its bundled Geist Regular lacks, and that request must never leave the server. `/og` answers 200 with the generic card for input that does not resolve, and with `no-store` when the lookup threw.
- The per-IP rate limit is a Vercel Firewall rule, not code: path `/` or `/og` with `q` present, 20 requests per 60 s per IP across both, then 429. There is no `proxy.ts`. Links to `/?q=` set `prefetch={false}`, so they do not spend the limit or upstream calls.

## Design

- Each panel is a `Suspense` boundary with a skeleton plus an error boundary with retry. One panel failing must not affect the others. Error boundaries come from `catchError` (`next/error`) and retry with `retry()`. Anything that depends on `?q=` sits in a boundary keyed by the query (`components/query-boundary.tsx`).
- US customary units by default, metric with `?units=si`. Responsive layout. Dark mode.
- Layout shift: `<main>` is at least one screen tall (`globals.css`), so the footer in the prerendered shell starts below the first screen and streamed panels cannot push it in view. Skeletons reserve their panel's space. MapLibre loads only when the radar's box nears the viewport.
- Typeface: Avenir from the system font stack (`Avenir, "Avenir Next", "Segoe UI", system-ui, sans-serif`), with `"Avenir Next Condensed"` first for the large temperature. No webfont files, `next/font`, or font requests.
- Accessibility: data-table alternative for the chart, alert severity not conveyed by color alone, text alternative for the radar, a skip link to `#main` (every `<main>` carries that id).
- Footer carries OpenStreetMap, U.S. Census Bureau Geocoder, OpenFreeMap / OpenMapTiles, and NOAA / NWS attribution and the "not an official NWS product" disclaimer.
- Target: Lighthouse 95+ in all four categories on a `/?q=` result page, not counting the SEO `is-crawlable` audit, which fails there because `robots.ts` disallows `/?q=` on purpose.

## **Always:**

- Run linting and tests before committing
- List only human authors in git commits

## ⚠️ **Ask First:**

- Before adding a dependency or upstream service that is not in `APP_PLAN.md`
- Before changing Vercel project settings, environment variables, or DNS

## ❌ **Never:**

- Force push to main
- Commit secrets or .env files to the repository
- Put the contact email or the API key value in any committed file (`.env.example`, README, tests, fixtures, CI config)

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
