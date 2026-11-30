# open-wx: App Plan

Weather dashboard for any US location: live radar, current conditions, active alerts, and a 3-day forecast. Next.js App Router, no database, all data from free public APIs.

Endpoints and versions below were probed live on 2026-11-29.

## 1. Findings that shape the design

| Finding | Consequence |
|---|---|
| NWS covers the US and territories only. `/points` returns 404 elsewhere. | "Country" input cannot produce a forecast outside the US. Non-US queries geocode, then show an "outside NWS coverage" state. |
| `api.weather.gov` has no geocoding. It accepts only `lat,lon`. | A second service is needed to turn city / ZIP / address into coordinates. |
| `api.weather.gov` serves no radar imagery (only `radarStation` metadata). | Radar comes from a separate NOAA service (MRMS WMS or RIDGE images). |
| NWS requires an identifying `User-Agent` (empty UA returns 403); browsers cannot set it. | All NWS calls run server-side. Fits Server Components. |
| NWS is moving to an API key. OpenAPI v3.12.2 lists a key header as a second scheme "being tested on certain endpoints"; docs say it will replace the User-Agent. Requests without a key still return 200 today. | Send both User-Agent and API key on every request from day one. If NWS begins validating keys, a self-chosen value may be rejected while keyless requests still pass, so a 401/403 triggers one retry without the key. |
| The key header is `API-Key` (the name the spec's `apiKeyAuth` scheme and the Swagger "Authorize" dialog use); the scheme's description text calls it `X-Api-Key`. No issuance process is documented, and the wording ("no limits imposed based on the X-Api-Key string") points to a self-chosen string. Tested 2026-11-29: an arbitrary string under either header name returns 200; a key with an empty User-Agent still returns 403. | Send `API-Key` with a self-generated value (section 6). The User-Agent remains the header NWS actually enforces. Header name is one constant; re-check in milestone 0. |
| `/points` 301-redirects coordinates with more than 4 decimals. | Round to 4 decimals before calling. |
| Forecast responses send `cache-control: max-age=3600`; NWS returns intermittent 5xx. | Cache server-side, retry once, isolate failures per panel. |
| Unrestricted Nominatim search for a bare ZIP (`q=75001`, tested 2026-11-29) returned the US hit first of five (others: UY, FR, EE, PL). Ranking is not guaranteed. | Route ZIP-shaped input to a structured `postalcode=` query restricted to US and territory country codes. |
| Per-layer WMS `GetCapabilities` for `conus_bref_qcd` (re-probed 2026-11-29) is 8 KB (2 KB gzipped), CORS `*`, `max-age=8`. Its `time` dimension lists the last 60 frames (about 2 h) at irregular spacing of roughly 2 min; the `default` attribute is the newest frame's capture time. A tile requested without `TIME` is the newest frame as a bare image, with no capture time the map can read. | The browser reads the newest frame time from `GetCapabilities`, requests tiles with that explicit `TIME`, and shows it as the radar timestamp. No cache-busting parameter, no server hop. |
| Next.js replaces server-thrown error messages with a generic message and digest in production. | Expected states (no match, outside coverage, no forecast, no radar) are returned as values, never thrown. |
| Vercel functions run in UTC; the viewer's browser has its own zone. | All times are formatted on the server in the location's `timeZone` from `/points`. One exception: the radar timestamp changes in the browser after load, so it is formatted there with the same explicit `timeZone`. |

## 2. Decisions

All are my calls unless marked. Change any before the build starts.

| Area | Choice | Why |
|---|---|---|
| Forecast data | NWS API (yours) | Free, authoritative |
| NWS auth | User-Agent and API key, both required config, both sent on every request (yours). On 401/403, one retry without the key, logged (mine) | Matches where NWS is heading; no rework when the key becomes mandatory. The fallback keeps a rejected self-chosen key from taking the app down |
| Coverage | US + territories only | NWS limit; no second forecast provider |
| Geocoder | Nominatim (OSM), server-side, cached; the U.S. Census geocoder as a fallback for street addresses (milestone 9) | Keyless; Nominatim handles city, ZIP, and street address in one endpoint. Census resolves US addresses OSM does not have |
| Radar | MapLibre map + NOAA MRMS WMS layer; RIDGE loop GIF fallback | Official NOAA source, CORS-enabled, interactive |
| Radar timestamp | Capture time of the frame on screen, read in the browser from WMS `GetCapabilities`; tiles pinned to that `TIME` | A "refreshed at" time would overstate freshness whenever MRMS lags. Pinning `TIME` keeps every tile on one frame and makes the label exact |
| Radar loop | Paused on the newest frame until Play is pressed; then at most 10 frames from the last hour, picked on a fixed 6-minute grid, one raster layer each, switched by opacity (milestone 10) | Nothing extra is requested from NOAA's free server unless the viewer asks for the loop. On the grid, a new frame replaces one tile set, not all ten |
| Basemap | OpenFreeMap vector style | Keyless, no usage cap |
| Location state | Single `?q=` URL param; since milestone 13 an optional second location in `?vs=` | Shareable links, no client state |
| Compare | `/?q=A&vs=B` renders the panels twice, one column per location, without the radar: one column on a phone, two from 1040 px, with the rows of the two columns aligned by CSS subgrid. Entered from a "Compare with" field in the location header, left by a "Remove" link in each column. A blank `vs`, or one equal to `q`, is ignored (milestone 13) | Still one shareable URL and no client state. Each column has its own `Suspense` and error boundary, so a no-match, a point outside coverage, or a failure in one column leaves the other standing. The radar is left out because two maps would double the tile load on NOAA's free server and neither fits a half-width column. A compare request resolves two places, which the Nominatim queue spaces 1 s apart when neither is cached; the per-IP limit counts it as one request |
| Recent locations | The last 5 resolved, in-coverage locations in `localStorage` (key `open-wx:recent:v1`), listed below the example links on the empty and no-match states under the name the location header showed, with a Clear button. A repeat visit, or another query that geocodes to the same name, replaces the older entry (milestone 12) | Browser history, not location state: the URL alone decides what is shown, and nothing is saved on the server. The list is read after hydration with an empty server snapshot, so the prerendered shell is unchanged. No datalist on the search field: autocomplete is a non-goal |
| Per-panel isolation | `Suspense` + client error boundary per panel | Simpler than parallel routes for one page |
| Expected states | No match, outside coverage, no forecast, and no radar are returned as a discriminated union and rendered on the server; only unexpected failures throw | Production redacts thrown server error messages, so a client boundary cannot tell them apart |
| Times | Formatted on the server in the location's `timeZone`; the radar timestamp is formatted in the browser with the same explicit `timeZone` | Server is UTC and the viewer may be elsewhere. The radar frame changes after load, so the server cannot format it |
| 3-day cards | A leading "Tonight" card is extra; three full days always follow | Evening loads would otherwise show about 2.5 days |
| Cache store | Chosen in milestone 0: `'use cache: remote'` for NWS data; `unstable_cache` around the geocoder's fetch and schema parse | The default `'use cache'` store is per-instance memory. `'use cache: remote'` is shared across instances, but its keys include the deployment ID, so every deploy starts empty. That is fine for lifetimes of a day or less and not for the 30 d geocode cache. The Next docs name `unstable_cache` as the store for non-`fetch` results that must persist across deploys; wrapping fetch plus parse means only a validated result is stored |
| Abuse control | `robots.ts` disallows `/?q=`; per-IP rate limit in MVP. Milestone 0 confirmed a Vercel WAF rate-limit rule is available on Hobby (1 rule per project, fixed window of 10 s to 10 min, keyed by IP or JA4, 1M allowed requests included); milestone 3 chose that rule over `proxy.ts`, whose in-memory counter is per instance: path `/` with `q` present, 20 requests per 60 s per IP, then 429. Milestone 11 added a second condition group to the same rule, path `/og` with `q` present, so the page and the card share one count per IP. The rule lives in the project's Firewall config, since `vercel.json` accepts only `deny` and `challenge` actions | Every unique query costs one Nominatim call and about six NWS calls under this app's User-Agent; `/og?q=` can reach the same geocoder and renders an image |
| Link previews | Per-location `<title>` and Open Graph / Twitter tags from `generateMetadata` (the plain description tag is one generic, hand-written tag in the layout; see section 7); the image is `/og?q=`, a 1200×630 card with the place name, drawn by `next/og` in its bundled font (milestone 11). Neither the description nor the card carries a live number | A pasted link says which place it is. The apps that fetch a preview cache it, so a temperature would be stale when it is read |
| Typeface | Avenir (yours), from the system font stack with no webfont (mine) | Avenir ships with macOS and iOS. It is a commercial typeface, so serving it as a webfont needs a paid license. Other platforms get the fallback sans |
| Units | US customary by default; metric with `?units=si` | The choice lives in the URL only. Conversion happens at render, so each location keeps one cache entry |
| Hosting | Vercel Hobby, served at `https://open-wx.jonhammond.org` (yours) | $0, native Next.js 16 support, no adapter or storage to provision |
| Package manager | npm | Already installed (11.19) |

## 3. Approaches considered

**Radar**

| Option | Trade-off | Verdict |
|---|---|---|
| A. MapLibre + NOAA MRMS WMS (`opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows`) | Pan/zoom, EPSG:3857, CORS `*`, time dimension with ~2 min frames (the loop plays them since milestone 10). Adds a WebGL map dependency. The same host serves `alaska`, `hawaii`, `carib`, and `guam` mosaics at `/geoserver/{id}/{id}_bref_qcd/ows`, used since milestone 9. | **Chosen** |
| B. RIDGE loop GIF (`radar.weather.gov/ridge/standard/{radarStation}_loop.gif`) | Zero dependencies, animated, station ID comes from `/points`. Not interactive, ~770 KB. | Fallback: locations outside every mosaic, no WebGL, map load failure |
| C. Iowa State IEM tile cache (XYZ tiles) | Simplest tile format. Third-party host, not NOAA. | Backup source if A is unavailable |
| D. RainViewer | Global. Not NWS data, tightened free tier. | Rejected |

**Geocoding**

| Option | Trade-off | Verdict |
|---|---|---|
| A. Nominatim | Keyless, all input types. Policy: max 1 req/s, identifying User-Agent, no autocomplete, must cache, OSM attribution required. | **Chosen** |
| B. US Census geocoder | Keyless, official. Street addresses only; fails on city or ZIP alone. | Fallback for street addresses (milestone 9), only for input that starts with a house number: tried when Nominatim finds nothing, fails, or returns a US or territory place with no house number (usually the street alone) |
| C. Mapbox / Geoapify | Best quality, autocomplete. Needs an API key and secret management. | Swap-in later via the adapter interface |

**Hosting** (limits checked 2026-11-29)

| Option | Trade-off | Verdict |
|---|---|---|
| A. Vercel Hobby | $0. 1M function invocations, 1M CDN requests, 4 CPU-hours per month; overage pauses the feature, no bill. Native `'use cache'`. Personal, non-commercial use only. | **Chosen** |
| B. Cloudflare Workers Free | $0. 100,000 requests/day, but 10 ms CPU per request and a 3 MiB Worker cap, both likely exceeded by a five-panel SSR page. Needs `@opennextjs/cloudflare`, whose `'use cache'` support is experimental, plus R2 + D1 bindings for caching. | Rejected |
| C. Cloudflare Workers Paid | $5/month removes the CPU and size caps. Same adapter and storage setup. | Fallback if Vercel Hobby stops fitting |

## 4. Scope

**MVP**
- Search box accepting: `City, ST`, ZIP, street address, `lat,lon`; "Use my location" button (browser geolocation fills `lat,lon`)
- Location header: resolved place name (from the geocoder, or from `/points` `relativeLocation` for `lat,lon` and geolocation input), plus "did you mean" links when the geocoder returns several matches
- Panels, each streaming independently with its own skeleton and error state:
  1. Active alerts banner
  2. Current conditions (nearest station with a fresh observation; shows station name and observation time)
  3. 3-day forecast cards (high/low, icon, short text, precip chance, wind), plus a leading "Tonight" card when the first period is a night
  4. Hourly chart, next 72 h (temperature line, precip-probability bars)
  5. Radar map centered on the location, labeled with the capture time of the frame shown, advancing as NOAA publishes frames (about every 2 min); since milestone 10, a Play control and a frame slider loop the last hour
- States: empty (example location links; since milestone 12, the recent locations below them), no geocode match, outside NWS coverage, no forecast for this point, no radar for this point, upstream error with retry
- Footer: OpenStreetMap, OpenFreeMap / OpenMapTiles, and NOAA / NWS attribution; "not an official NWS product" disclaimer
- `robots.ts` disallowing `/?q=`; per-IP rate limit; security headers
- Responsive layout, dark mode, deployed to a live URL
- Since milestone 13: two locations side by side at `/?q=A&vs=B`, every panel but the radar

The stretch list is empty: milestones 8 to 13 built each item on it.

**Non-goals:** accounts, database, saved server-side state, non-US forecasts, autocomplete, push notifications.

## 5. Stack

| Layer | Package | Version |
|---|---|---|
| Framework | `next` (App Router, Turbopack, Cache Components) | 16.4 |
| UI runtime | `react` | 19.3 |
| Styling | `tailwindcss` | 4.3 |
| Validation | `zod` (upstream response schemas) | 4.6 |
| Map | `maplibre-gl` (client-only, `next/dynamic`, `ssr: false`) | 6.20 |
| Charts | `recharts` | 3.11 |
| Icons | `lucide-react` (mapped from NWS icon codes, `shortForecast` keywords as fallback) | 1.84 |
| Unit tests | `vitest` | 5.1 |
| E2E | `@playwright/test` | 1.65 |
| Upstream mocks | `msw` (`msw/node`, inside the Next server process) | 3.0 |
| Runtime | Node | 26 |

MapLibre 6 and Next 16.4 APIs must be checked against current docs (context7) during the build, not written from memory.

## 6. Architecture

**Request flow**

```
/?q=<text>
  page.tsx (static shell + search form)
    <Suspense> Dashboard(q)
        resolveLocation(q)        lat,lon regex match, else Nominatim, then Census for a street address
        getPoint(lat, lon)        NWS /points -> grid, timeZone, radarStation, relativeLocation
        ├─ <Panel> Alerts         /alerts/active?point=
        ├─ <Panel> Current        /gridpoints/../stations -> /stations/{id}/observations/latest
        ├─ <Panel> Forecast3Day   /gridpoints/{wfo}/{x},{y}/forecast
        ├─ <Panel> HourlyChart    /gridpoints/{wfo}/{x},{y}/forecast/hourly
        └─ <Panel> Radar          client map; tiles and frame-time lookup go browser -> NOAA directly
```

`<Panel>` = `Suspense` (skeleton fallback) + error boundary (message and retry). The boundary comes from `catchError` (`next/error`, stable since 16.3) and the button calls its `retry()`, which re-fetches the children; `reset()` alone re-renders the same failed payload. Boundaries that depend on `?q=` are keyed by the query (`components/query-boundary.tsx`): the built-in boundary resets on a pathname change only, and an unkeyed `Suspense` keeps the previous result on screen during a client navigation.

A server component that reads the clock (the header's zone abbreviation, observation freshness) calls `await connection()` first. With `partialPrefetching`, Next runs a prerender pass in which `searchParams` and cached data resolve, and `Date.now()` reached in that pass is an error (found in milestone 4).

`resolveLocation` and `getPoint` return a discriminated union (`ok` / `no-match` / `outside-coverage`) and `Dashboard` renders the matching state. Panels do the same for `no-forecast` and `no-radar`. Only unexpected upstream failures throw into the error boundary.

**Files**

```
app/
  layout.tsx                   header (brand + search form) and footer around every page
  page.tsx, globals.css, not-found.tsx, error.tsx, global-error.tsx, robots.ts
  og/route.tsx                 the link-preview card: ImageResponse, place name or the generic card
components/
  search-form.tsx              client; GET form to /?q=, geolocation button
  panel.tsx                    Suspense + per-panel error boundary wrapper, skeleton frame
  condition-icon.tsx           lucide icon for a condition kind, day or night
  error-boundary.tsx           client; catchError boundary + the message with its retry button
  query-boundary.tsx           client; Suspense + error boundary keyed by ?q=
  states.tsx                   empty, no-match, outside-coverage, example links
  location-header.tsx          place name, coordinates, "did you mean" links, skeleton
  footer.tsx                   data attribution + disclaimer
  panels/alerts.tsx            server
  panels/current-conditions.tsx server
  panels/forecast-3day.tsx     server
  panels/hourly-chart.tsx      server wrapper + hourly-chart.client.tsx
  panels/radar.tsx             server; picks the map, the station loop, or the no-radar note
  panels/radar-map.client.tsx  client; frame-time polling, label, loop controls, legend, fallback to the station loop
  panels/radar-canvas.client.tsx client, `next/dynamic` with `ssr: false`; the MapLibre map, one raster layer per mounted frame
  panels/radar-loop.tsx        the RIDGE GIF with its text alternative
lib/
  location/parse.ts            lat,lon detection, normalization, rounding
  location/geocode.ts          Geocoder interface + Nominatim adapter (1 req/s queue) + withFallback + unstable_cache wrapper
  location/census.ts           Census geocoder adapter: street addresses only, title-cases the matched address
  location/fetch-json.ts       geocoder fetch: 8 s timeout, one retry on 5xx/timeout, GeocodeError
  location/resolve.ts          resolveLocation: parse, then geocode unless the input is lat,lon; resolveLocationOnce shares it per request
  location/display.ts          header text, ?q= values and links, geolocation rounding
  location/share.ts            link previews: the place a URL names, its metadata, text the card font can draw
  nws/client.ts                fetch wrapper: User-Agent + API key headers, Accept, 8 s timeout, one retry on 5xx/timeout, keyless retry on 401/403, typed errors
  env.ts                       Zod-validated server env; throws at startup if a required var is missing
  nws/schemas.ts               Zod schemas
  nws/lifetime.ts              cacheLife profile for a lifetime in seconds
  nws/{points,forecast,observations,alerts}.ts
  forecast/group-days.ts       12 h periods -> 3 day cards
  forecast/hourly.ts           hourly periods -> chart points with labels in the location's zone; summary sentence
  forecast/icon.ts             condition kind from `shortForecast` wording, icon code as fallback
  conditions/current.ts        observation freshness, station selection, feels-like
  alerts/display.ts            alert tone, kind, order, end time, paragraphs
  radar/frame-time.ts          newest frame time and the frame list from WMS GetCapabilities XML (pure string parsing, no DOM); frame state, label, and the loop's frame choice
  radar/loop.ts                the loop's state as a reducer: paused, loading, playing, the frame on screen
  radar/source.ts              map vs loop vs none for a point; WMS tile, GetCapabilities, and loop URLs
  units.ts                     SI -> US conversion for observations
  time.ts                      formatting in the location's timeZone (isomorphic; the radar label calls it in the browser)
next.config.ts                 cacheComponents, security headers
e2e/                           Playwright specs + MSW fixtures
```

**Caching** (`cacheComponents: true`; `'use cache: remote'` + `cacheLife` in `lib/` data functions; the geocoder uses `unstable_cache` instead)

| Data | Lifetime | Key |
|---|---|---|
| Geocode result | 30 d (`unstable_cache`) | normalized query string |
| `/points` | 1 d | rounded lat,lon |
| Station list for a grid | 1 d | grid ID + x,y |
| Forecast, hourly | 30 min | grid ID + x,y |
| Latest observation | 5 min | station ID |
| Alerts | 60 s | rounded lat,lon |
| Radar tiles | browser cache | frame `TIME` in the tile URL |
| Radar frame time (`GetCapabilities`) | not cached by the app; the browser re-fetches every 60 s (upstream `max-age=8`) | n/a |

Cache rules:

- **Store:** confirmed in milestone 0 against the Next 16.4 docs. The default `'use cache'` store is per-instance memory, which does not persist across serverless invocations, so NWS data functions use `'use cache: remote'` (on Vercel, the Runtime Cache). Remote entries are keyed by deployment and do not carry over to a new deploy.
- **Geocoder store:** the 30 d geocode cache is the main Nominatim-policy mitigation and must outlive deploys, so the Nominatim adapter wraps its fetch and Zod parse in `unstable_cache(fn, ['geocode'], { revalidate: 2592000 })`, keyed by the normalized query. The function throws on a non-200 response, a timeout, or a body that fails the schema, so only a validated result (including a genuine empty one) is stored. The plain `fetch` cache also persists across deploys but stores any `200` body before it is validated, and `revalidateTag` cannot evict from a render, so a malformed `200` would be kept for 30 d. `unstable_cache` is a legacy API that the 16.4 docs keep for exactly this case; move to `'use cache: remote'` once its entries persist across deployments. Milestone 1 tests that a throwing call stores nothing; persistence across a deploy was checked on a preview at milestone 0. The `unstable_cache` key is the wrapped callback's source text (`cb.toString()`), the key parts, and the arguments. Minified source text depends on the variable names around it, so until the milestone 9 fix a deploy could start the geocode cache empty: adding a second cache changed the text from `(a,b)=>h.geocode({kind:a,value:b})` to `(b,c)=>a.geocode({kind:b,value:c})`. Since that fix `withGeocodeCache` passes a bound function, whose text is always `function () { [native code] }`, so the key is a name (`geocode` for Nominatim with its fallback, `geocode-census` for the Census refinement), `GEOCODE_CACHE_VERSION`, and the query, and it survives every deploy; a unit test pins the exact key. The cost: the key no longer changes with the code, so a change to what a geocoder returns (a name format, the ranking, the rounding) reaches already-searched addresses only when `GEOCODE_CACHE_VERSION` in `lib/location/geocode.ts` is raised, which abandons every old entry. A second unit test runs fixed Nominatim and Census responses through the adapters and compares the places with a recorded value that includes the version, so a format change fails until the version is raised; it cannot see a change that does not show in those fixed inputs. The fix itself changed the key once, so that deploy started with an empty cache.
- **No negative caching of failures:** only successful upstream responses are cached. A geocoder 429/5xx or timeout throws and is never stored as "no match" (the geocoder function throws inside `unstable_cache`, and a `'use cache'` function that throws stores nothing; milestones 1 and 2 test both). A genuine empty result is cached.
- **Lifetime mapping:** each lifetime in the table is the `cacheLife` `expire`, with `revalidate` at half of it (`lib/nws/lifetime.ts`), so an entry refreshes in the background from the halfway point and is never served past its lifetime. Each cached function wraps a `fetch*` function that takes the client as an argument; unit tests call the `fetch*` function, since the `'use cache'` directive only takes effect under the Next compiler.
- **Payload size:** the station list is requested with `?limit=3` (the panel tries at most 3 stations) and the hourly forecast is cut to 72 periods before it is cached.
- **Radar refresh:** the client fetches `GetCapabilities` every 60 s while the tab is visible, and once more when the tab becomes visible again. When the `time` dimension's `default` changes, the tile URL's `TIME` is set to the new value, which makes MapLibre load that frame. An unchanged frame causes no tile requests. If the lookup fails, the layer falls back to no `TIME` plus a timestamp parameter every 2 min, since MapLibre keeps tiles for an unchanged URL.

**Config**

| Env var | Purpose | Suggested value |
|---|---|---|
| `NWS_USER_AGENT` | Required. Identifying User-Agent for NWS, Nominatim, and the Census geocoder. Server-only. | `(open-wx.jonhammond.org, <contact-email>)` |
| `NWS_API_KEY` | Required. Sent as the `API-Key` header on every NWS request. Server-only; treated as a secret (never logged, never sent to the client or to Nominatim). | `open-wx-` + 32 random hex chars, generated once with `openssl rand -hex 16` |
| `MOCK_UPSTREAM` | `1` starts MSW in `instrumentation.ts` for E2E runs | unset outside E2E |

Notes on the suggested values:

- **User-Agent:** follows the NWS documented form `(myweatherapp.com, contact@myweatherapp.com)`: app identifier, then a contact address. `<contact-email>` is a placeholder: the real address is kept out of git and must never appear in committed files (`.env.example`, README, tests, fixtures, CI config). It must be a mailbox that is actually read, since NWS uses it to report problems.
- **API key:** NWS issues no keys today, so the value is self-chosen. A random token is preferred over a readable name: it is unique to this app, and nobody else can reuse it if NWS later attaches identity or limits to the key. Use the same value in every environment so NWS sees one consistent client. Swap in an NWS-issued key if issuance starts.
- Real values go in `.env.local` and Vercel project env only. `.env.example` carries the variable names with empty values.

Commit `.env.example` only. Startup fails fast if `NWS_USER_AGENT` or `NWS_API_KEY` is missing. Both are set in Vercel project env for preview and production. CI and E2E runs use dummy values for both.

**Security headers** (`next.config.ts`)

- `Content-Security-Policy`, enforced (decided in milestone 6): `default-src 'self'`; `script-src 'self' 'unsafe-inline'` (plus `'unsafe-eval'` in development only); `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: blob: https://radar.weather.gov`; `connect-src 'self' https://tiles.openfreemap.org https://opengeo.ncep.noaa.gov`; `worker-src 'self'`; `font-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`.
  - No nonce: the Next 16.4 CSP guide says a nonce needs per-request rendering and is incompatible with Partial Prerendering, and it needs a `proxy.ts`. `experimental.sri` with `script-src 'self'` was tried and blocks Next's inline streaming scripts, which are generated per response. `'unsafe-inline'` is accepted because the page holds no session, cookie, or user content and injects no HTML.
  - MapLibre fetches the style, vector tiles, glyphs, sprites, WMS tiles, and `GetCapabilities`, so those hosts are in `connect-src`, not `img-src`. Its worker is a same-origin file (`setWorkerUrl`), so `worker-src` needs no `blob:`. The station loop is an `<img>`.
  - A new host the browser contacts needs an entry here. The E2E fixture (`e2e/test.ts`) fails any spec whose page logs a CSP violation.
  - Not yet checked on a Vercel deployment. The preview toolbar loads from `vercel.live`, which this policy does not allow, so expect its violations on preview URLs only.
- `Permissions-Policy: geolocation=(self)`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.

**Deployment**

- Vercel Hobby project connected to the Git repo: pushes to `main` deploy production, pull requests get preview URLs.
- Custom domain: add `open-wx.jonhammond.org` under the Vercel project's Domains, then create a `CNAME` record for `open-wx` at the jonhammond.org DNS provider with the target Vercel displays. If DNS is on Cloudflare, set the record to DNS-only (not proxied) so Vercel can issue the TLS certificate.
- `metadataBase` and canonical URLs use `https://open-wx.jonhammond.org`.
- Cost guardrails: Hobby pauses on overage instead of billing; server-side caching keeps function CPU low; icons are local (`lucide-react`), so the image-optimization quota is unused.

## 7. Logic worth specifying

- **Query parsing:** `^\s*-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?\s*$` with range checks means coordinates; everything else goes to the geocoder, including an out-of-range pair. Input over 200 chars (after trimming) returns no-match without a geocoder call. Coordinates are rounded to 4 decimals, the precision `/points` accepts. Free text is NFKC-normalized, whitespace-collapsed, and lowercased, since it is the geocode cache key.
- **ZIP input:** `^\d{5}(-\d{4})?$` uses Nominatim's structured `postalcode=` query with `countrycodes=us,pr,gu,vi,as,mp` instead of free-form search.
- **Census fallback:** runs only for text that starts with a house number. Nominatim finds nothing: the Census result is used, and a Census failure throws, so the miss is not cached. Nominatim fails: a Census match is used, otherwise the Nominatim error is rethrown. Nominatim's top hit is in the US or a territory but has no `house_number`: a Census match replaces it (and its "did you mean" links); if Census misses or fails, the Nominatim place stands. This refinement is optional, so its Census call gets 3 s and no retry (Census answered in about 0.35 s when measured), and it runs outside the Nominatim cache with its own 30 d cache (`geocode-census`): a Census match or miss is stored, a Census failure is logged with `console.warn` and not stored, so the next request asks again. A top hit outside coverage is never sent to Census, so a foreign address cannot be matched to a US one.
- **House number in names:** Nominatim writes a house-level hit with the number as its own part ("731, Lexington Avenue, ..."). The adapter joins the hit's `house_number` to the part after it ("731 Lexington Avenue, ..."), so the heading, which is the name up to its first comma, is not the bare number. A part is joined only when it equals `house_number`, since a leading ZIP looks the same.
- **Geocode ranking:** one unrestricted Nominatim call (`limit=5`), US and territory hits (`us`, `pr`, `gu`, `vi`, `as`, `mp`) sorted first, upstream order kept within each group. Hits repeating an earlier display name are dropped (Nominatim returns one place as node, way, and relation). `accept-language=en` keeps display names in English. Top hit is used; the rest become "did you mean" links. Each link carries the hit's coordinates as `?q=`, so following it makes no geocoder call and cannot resolve to a different place.
- **Place name:** geocoded queries use the geocoder's display name, split at its first comma into the heading and a detail line. `lat,lon` and geolocation input skip the geocoder, so the header uses `/points` `relativeLocation` (city, state).
- **Geolocation:** round to 3 decimals (about 100 m) before writing `?q=`, since the value lands in the URL, browser history, and logs. The button is disabled until hydration, since a click before then would be dropped.
- **3-day grouping:** walk the 12 h periods; each `isDaytime: true` period starts a new card and the following night period joins it. A leading night period ("Tonight", "Overnight") becomes an extra night-only card. Output is that card if present, then the first 3 day cards.
- **Current conditions:** stations arrive nearest-first; use the first whose latest observation has a non-null temperature and a timestamp under 90 min old (try up to 3), else fall back to hourly period 0 and label it "forecast". Show the station name and observation time. A station whose request ends in an HTTP error after the client's retry is skipped like a stale one (NWS fails per station); a timeout or network failure still throws to the panel's error boundary.
- **Errors across `'use cache'`:** an error thrown inside a cached function reaches its caller as a generic `Error` in production; the class, `status`, and message are gone and only `digest` survives (found in milestone 5). `NwsError` therefore sets `digest` to `nws-http-<status>-<n>` for HTTP failures, and callers outside the cache read the status with `httpStatusOf` (`lib/nws/client.ts`). This relies on Next using a digest it is given; the station-down E2E spec fails if that changes.
- **Radar source:** inside a mosaic's bounding box, use that mosaic's WMS layer. The boxes (west, south, east, north) are checked in order and the first match wins, so CONUS takes the overlaps: conus `-130,20,-60,55`; alaska `-176,50,-126,72`; hawaii `-164,15,-151,26`; carib `-90,10,-60,25`; guam `140,9,150,18`. Outside every box (American Samoa, the western Aleutians), render the RIDGE GIF for `radarStation`. If `radarStation` is null, show "no radar for this point".
- **Radar timestamp (WMS only):** the label shows the capture time of the frame on screen, for example "Radar at 6:10 PM EST". The source is the `default` attribute of the `time` dimension in `GetCapabilities`, fetched from the tile host (already in `connect-src`, so no new CSP entry) with an 8 s timeout and no retry, since the next poll follows within 60 s. The value is formatted in the browser with `Intl.DateTimeFormat` and the `/points` `timeZone` passed as a prop. A newest frame more than 15 min old adds "delayed" to the label. If the lookup fails or the value does not parse, the label reads "Latest radar" with no time and the map still renders; this never reaches the error boundary. The RIDGE GIF fallback gets no app label, since the image prints its own frame time in UTC and local time (confirmed in milestone 5).
- **Radar loop (WMS only, milestone 10):** the same `GetCapabilities` response also lists every frame time; no extra lookup is made. The loop is offered when that list parses (UTC instants, strictly ascending) and ends at the `default` frame; otherwise there are no controls and the map behaves as before. Frames: the newest, plus the last frame in each of the nine 6-minute clock buckets before the newest's bucket (`loopFrames`), so at most 10 frames and under 60 minutes. A sliding choice would replace all ten tile sets every time NOAA publishes a frame; on the grid only the newest changes, and one more every 6 minutes. Until Play or the slider is used, only the newest frame is mounted, so an untouched map requests what it did before the loop existed. Play mounts one raster source and layer per frame at opacity 0 (MapLibre still loads tiles for a layer at opacity 0, and skips drawing it), shows "Loading frames" until the map is idle or 8 s pass, then steps every 500 ms with a 1.5 s hold on the newest frame. Frames switch by `raster-opacity` with `raster-fade-duration` 0. A frame list from the 60 s poll is taken up when the loop wraps, or at once while paused. Pause keeps the frame on screen and the layers mounted; the slider pauses and shows the chosen frame. Moving the map while paused drops every layer but the one on screen, so a pan or zoom requests one tile set, not ten; Play or the slider mounts the loop again for the new view. A hidden tab or a map scrolled out of view stops the loop and drops back to the newest frame alone. The label and the slider's `aria-valuetext` show the capture time of the frame on screen; the pulse dot shows only on a newest frame that is not delayed. State transitions live in a reducer (`lib/radar/loop.ts`) with unit tests.
- **Link previews (milestone 11):** `generateMetadata` and the page share one location lookup per request (`resolveLocationOnce`, React `cache()`, keyed on the first `q` string). The title is `<place> weather | open-wx`, where the place is the heading and its detail line without the trailing ", United States" the geocoder writes; coordinate input takes the `/points` city and state. Empty input, no match, outside coverage, and a lookup that throws all return `{}`: the layout's metadata applies, and the error still renders in the page's boundary. `og:url` is the location's own URL, since a crawler that follows `og:url` would otherwise read the start page's tags. Next streams metadata into `<body>` for browsers and holds the response until metadata resolves for HTML-limited bots (`facebookexternalhit` and others on its list), so those get the tags in `<head>`. `/og` is a route handler returning an `ImageResponse` with no font file. `next/og` bundles one font, Geist Regular, and fetches Google Fonts or an emoji CDN for any character that font lacks, so text on the card is first cut down to the characters Geist has (`cardText`), and no such request leaves the server. An ʻokina, which Geist lacks, becomes a left single quote, its usual substitute; the page and `<title>` keep the name as the geocoder wrote it. The character list was read from the font file in next 16.4: check it again when `next` is upgraded. Input that does not resolve gets the generic card with status 200. A place card and the generic card for a no-match are served with `s-maxage=86400`; when the lookup threw, the generic card is `no-store`, so a transient failure is not cached. `robots.ts` still disallows `/?q=`, so a crawler that honors robots.txt (X's Twitterbot does) never reads the per-location tags; apps that fetch for a user (iMessage, Slack, Discord) do. The description tag is the exception to the Metadata API: `app/layout.tsx` writes one generic `<meta name="description">` by hand in `<head>`, and no metadata sets `description`. The reason is that metadata which depends on `?q=` is streamed into `<body>` for browsers (only HTML-limited bots get it in `<head>`), and Lighthouse counts a description in `<head>` only; a static tag is in the prerendered shell for every client. The per-place sentence stays in `og:description` and `twitter:description`, which link previews read. Next does not merge a hand-written tag with its own, so a `description` added to any metadata would produce a second tag; an E2E spec asserts exactly one.
- **Radar map:** MapLibre 6 ships its worker as a separate module, set with `setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url))`. The basemap is OpenFreeMap `positron`, or `dark` under a dark color scheme. The radar layer sits under the basemap's labels, is limited to the mosaic's extent (the same box that selected it), and is added once the first frame lookup settles, so tiles are requested once. Zoom is cooperative (ctrl or two fingers), rotation and pitch are off. If the map cannot be drawn (no WebGL, or the basemap style fails before first load) the panel shows the station loop, or a note when the point has no station.
- **Icons:** match keywords in `shortForecast` first; if nothing matches, parse the condition code from the period `icon` URL when the field is present. Checked at milestone 2: OpenAPI 3.12.2 marks `icon` deprecated on 12 h periods, hourly periods, and observations, so `shortForecast` (and `textDescription` for observations) is the primary source and the schemas accept a missing `icon`.
- **Deprecated forecast fields:** the same spec deprecates the integer form of period `temperature`, `temperatureUnit`, and the string form of `windSpeed` in favor of quantitative values (`unitCode` + `value`). The schemas accept both forms. Temperature is normalized to a quantity at parse time; `windSpeed` stays a string or a quantity for the panel to format.
- **Time zones:** day labels, hourly axis ticks, alert onset and expiry, and observation time are formatted with `Intl.DateTimeFormat` in the `/points` `timeZone`. The chart receives pre-formatted labels, so the browser's zone is never used. The radar timestamp is the one value formatted in the browser, and it passes the same `timeZone` explicitly.
- **Typography:** `font-family: Avenir, "Avenir Next", "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif`, set in `globals.css`. The large current temperature puts `"Avenir Next Condensed"` and `"Arial Narrow"` ahead of that stack. No font files are shipped and no font host is contacted, so there is no `next/font` setup and no `font-src` CSP entry. Avenir maps weights 600 to 800 to its Heavy face; use 500 for medium emphasis and 600 or above for bold. Layout must hold in the fallback fonts, so check it once on a non-Apple device or with Avenir removed from the stack.
- **Timeouts and retries:** every upstream fetch uses `AbortSignal.timeout(8000)`. One retry on 5xx or timeout only; Nominatim requests from one instance run one at a time, each starting at least 1 s after the previous one, retry included (Nominatim's 1 req/s limit). The Census refinement call is the exception to 8 s and one retry: 3 s, no retry. 4xx is not retried, except NWS 401/403, which retries once without `API-Key` and logs a warning that omits the key value.
- **State mapping:** returned as values: `/points` 404 -> outside coverage; geocoder empty -> no match; missing forecast URL (marine point) -> "no forecast for this point"; null `radarStation` outside every mosaic -> no radar; a station's observation request ending in an HTTP error -> next station, then the forecast. Thrown: NWS 5xx or timeout after one retry, geocoder 429/5xx or timeout -> error boundary with retry.

## 8. Build sequence

| # | Milestone | Done when |
|---|---|---|
| 0 | Scaffold with `create-next-app` in a temp dir, move into repo, merge `.gitignore` / `AGENTS.md`; ESLint, Vitest, Playwright, CI workflow. Re-check NWS key issuance and header name; put the real User-Agent in `.env.local` and Vercel env; generate the API key value; add `env.ts` and `.env.example`. Fill in the empty `AGENTS.md` sections. Choose the cache store. Prove MSW intercepts server-side `fetch` under Turbopack. Check whether a Vercel Firewall rate-limit rule is available on Hobby | `npm run lint && npm test && npm run build` pass in CI; a live NWS call with both headers returns 200; a cached value survives a cold start on a preview deploy; an MSW-mocked fetch is served under `next start` |
| 1 | `lib/location` (parse + geocode) | Unit tests cover each input type |
| 2 | `lib/nws` client (timeout, retry, keyless fallback), schemas, endpoint functions; recorded fixtures | Schemas parse live and fixture responses; client tests cover timeout, 5xx retry, and 401/403 fallback |
| 3 | Page shell, search form, URL state, footer, `robots.ts`, rate limit, empty / no-match / out-of-coverage states | `/?q=` round-trips for every input type; excess requests from one IP are rejected |
| 4 | Alerts, current conditions, 3-day, hourly panels with skeletons and error boundaries | Panels stream independently under throttling; times match the location's zone for a location outside the viewer's zone |
| 5 | Radar map + GIF fallback + frame-time lookup and refresh | Radar renders for a CONUS and a non-CONUS location; the label matches the `TIME` in the tile requests and advances when NOAA publishes a frame; with `GetCapabilities` blocked, the map still renders with the "Latest radar" label |
| 6 | Responsive, dark mode, metadata, security headers, accessibility pass (data-table alternative for the chart, alert severity not conveyed by color alone, text alternative for the radar) | Lighthouse 95+ in all four categories on a `/?q=` result page, not counting the SEO `is-crawlable` audit: `robots.ts` disallows `/?q=` on purpose (section 2, abuse control), so that audit fails there and SEO reads 66 (measured in milestone 6); no CSP violations in the console |
| 7 | E2E against MSW fixtures, README (screenshot, decisions and trade-offs, Lighthouse), deploy to Vercel, attach custom domain | `https://open-wx.jonhammond.org` serves the app over TLS; URL at top of README |
| 8 | Units toggle: `?units=si` shows °C, km/h, km and hPa; a `°F` / `°C` control in the location header; search and example links keep the choice | `/?q=Denver, CO&units=si` renders metric values and labels; a search from a metric page stays metric; with no `units` param the output is unchanged |
| 9 | Census fallback geocoder for street addresses; MRMS map for the Alaska, Hawaii, Caribbean, and Guam mosaics; 1 req/s queue on Nominatim | A street address Nominatim misses, or answers with the street alone, resolves through Census; a Honolulu location draws the map with `hawaii_bref_qcd` tiles; a point outside every mosaic still gets the station loop |
| 10 | Radar loop: Play / Pause and a frame slider over at most 10 frames from the last hour | Play steps through the frames with the label following; Pause and the slider hold a frame; an untouched map requests only the newest frame; a hidden tab or an off-screen map stops the loop |
| 11 | Per-location metadata (`generateMetadata`) and the `/og` image route | A result URL fetched as `facebookexternalhit` has the place in `<title>` and `og:image` in `<head>`; `/og?q=` returns a 1200×630 PNG naming the place, and the generic card for input that does not resolve |
| 12 | Recent locations: the last 5 resolved locations in `localStorage`, listed on the empty and no-match states, with a Clear button | A visited location is listed on the next visit to `/`, newest first, at most 5, with no duplicate for a repeat visit; Clear empties the list; with storage blocked the page renders as before, with no list and no error |
| 13 | Compare: `/?q=A&vs=B` shows both locations in two columns without the radar; a "Compare with" field in the location header and a "Remove" link per column | Both columns render their panels, side by side from 1040 px and stacked below it; a no-match or a failure in one column leaves the other intact; no radar request is made; Remove lands on the other location alone; the units toggle keeps both locations; the title reads "A vs B weather" |

Estimate: 2 to 3 days for milestones 0-7; milestones 8 to 13 are a day or less each.

## 9. Testing

- **Unit (Vitest):** `parse.ts`, `location/recent.ts` (order, case-insensitive dedupe, cap, parsing of stored text), `group-days.ts` (day-start and night-start cases), `units.ts`, Zod schemas against fixtures, geocode ranking, `time.ts`, observation freshness selection, NWS client timeout / retry / keyless fallback, `frame-time.ts` against recorded `GetCapabilities` fixtures (valid, `time` dimension missing, malformed) including the frame list and the loop's frame choice, `radar/loop.ts` (every transition of the loop reducer), `radar/source.ts` (map, loop, none; tile URLs).
- **E2E (Playwright):** upstream mocked with MSW on the server (`MOCK_UPSTREAM=1`), since server-side fetches are invisible to `page.route`. Specs: search by city, ZIP, coordinates; non-US query shows coverage state; one panel failing leaves the others rendered; recent locations (listed after a visit, newest first and capped at 5, no duplicate for a repeat visit, shown on the no-match state, Clear, `?units=si` kept on the links, and storage blocked); compare (both columns, one column failing or not matching, no radar, side by side and stacked, Remove, the units toggle, the "Compare with" field, the title).
  - MSW runs inside the Next server process, so specs cannot swap handlers per test. Failure cases are fixture locations hard-wired to fail (for example, one coordinate whose forecast returns 500). A latitude picks the scenario (`e2e/mocks/handlers.ts`): active alerts, marine point, Honolulu zone, hourly forecast failing twice, hourly forecast delayed 3 s, stale stations, nearest station answering 500, no radar station. Each coordinate pair in a scenario gets its own grid cell, so a retried spec uses a new longitude for a cold cache.
  - The recorded observation is re-stamped to 10 minutes old on each mocked request, since the panel only shows a reading under 90 minutes old. Forecast fixtures keep their recorded times, so specs assert exact labels per zone.
  - `'use cache'` holds mocked responses across specs, so each spec uses its own coordinates.
  - MSW replaces global `fetch` above the layer where Next applies its `fetch` cache, so mocked responses are never `fetch`-cached (found in milestone 0). Function-level caches (`'use cache'`, `unstable_cache`) are unaffected, so the geocoder cache is active in E2E runs; only `fetch`-level caching cannot be asserted there.
  - `onUnhandledFrame: 'error'` (the MSW 3 name for `onUnhandledRequest`), so a run never reaches live NWS, Nominatim, or Census. The non-US spec uses a query with no US match.
  - Radar requests start in the browser, so the basemap style, `GetCapabilities`, tiles, and the loop GIF are mocked with `page.route`, not MSW. The routes live in `e2e/test.ts`, and every spec imports `test` from it, so no spec reaches those hosts. Specs (`e2e/radar.spec.ts`, browser clock set with `page.clock`): the label shows the fixture frame time in the location's zone and the tile requests carry that `TIME`; a newer frame at the next 60 s check moves the label and the tiles, and an unchanged one requests nothing; a frame over 15 min old reads "delayed"; a failing `GetCapabilities` yields the "Latest radar" label with the map still rendered; a color scheme change keeps the layer; Play requests tiles for the ten loop frames and moves the slider, Pause holds the frame, the slider shows a chosen frame with its time in the label, a zoom while paused requests tiles for the frame on screen only, and scrolling the map away stops the loop; a Hawaii point requests `hawaii_bref_qcd` tiles; no WebGL and a point outside every mosaic show the station loop; a point outside every mosaic with no station shows the note.
  - The same fixture collects console messages and fails a spec whose page logs a Content-Security-Policy violation, so every spec checks the header. It also relays `securitypolicyviolation` events to the console: a blocked `eval` inside try/catch fires the event and logs nothing, which is how Zod in the browser bundle (through `lib/location/recent.ts`, milestone 12) went unnoticed until a Lighthouse run. That module now checks stored text by hand and Zod stays on the server. `e2e/shell.spec.ts` covers the security headers on `/`, `/?q=`, and `/robots.txt`; the canonical URL, `color-scheme`, and `theme-color` tags; the skip link; and no sideways scrolling at 320, 390, and 768 px. It also covers the two layout rules behind the Lighthouse score: `<main>` is at least one screen tall, so the footer starts below the first screen and streamed content cannot shift it in view (the footer shift measured 0.167 CLS in milestone 6), and layout shift stays under 0.1 on a 412 px phone while a slow panel streams in; and the map chunk loads only after a scroll brings the radar near.
- **Live (opt-in):** `npm run test:live` runs `lib/nws/live.test.ts` against the real api.weather.gov (land, non-CONUS, marine, and non-US points; both forecasts; stations and observations; alerts). It reads `NWS_USER_AGENT` and `NWS_API_KEY` from the environment or `.env.local` and is skipped in `npm test` and CI.
- **Recorded fixtures:** `e2e/mocks/fixtures/nws/` holds live responses recorded 2026-11-29, used by the schema and endpoint unit tests and by the MSW handlers.
- **Manual:** live run with `City, ST`, ZIP, address, `lat,lon`, a non-US city, an Alaska or Hawaii location; network throttled to confirm streaming.
- **CI:** GitHub Actions running lint, typecheck, unit, E2E, build.

## 10. Risks

| Risk | Mitigation |
|---|---|
| Nominatim 1 req/s policy on a public URL | 30 d persistent cache, input cap, per-IP rate limit, `robots.ts`; `Geocoder` interface allows swapping to a keyed provider |
| Crawlers or scripts enumerating `?q=` | `robots.ts` disallows `/?q=`, per-IP rate limit, 200-char input cap |
| NWS starts issuing or validating keys, or changes the header name | Re-checked in milestone 0; header name is one constant; keyless retry on 401/403 keeps the app up; replacing the self-generated value with an issued key is an env change only |
| Runtime Cache allowance on Hobby (1M reads and 200K writes per month, shared by all projects on the account; 2 MB per item) is exceeded | The cache pauses for the rest of the period instead of billing, and every request then goes upstream. Alerts (60 s) and observations (5 min) are the main writers; lengthen those lifetimes if usage approaches the allowance |
| Vercel Hobby quota exhausted (shared with the existing project) or terms change | Caching keeps usage far below quota at demo traffic; overage pauses rather than bills; Cloudflare Workers Paid ($5/month) is the fallback |
| NWS intermittent 5xx and stale grids | One retry, per-panel error boundary, hourly fallback for current conditions |
| MRMS WMS outage or URL change | RIDGE GIF fallback; IEM tiles as backup source |
| `GetCapabilities` format changes, or MRMS stops publishing new frames | A parse failure degrades to the unpinned layer and a "Latest radar" label; a newest frame older than 15 min is labeled "delayed" |
| MapLibre bundle weight vs Lighthouse target | Dynamic import, requested only once the map's box is within 200 px of the viewport (`radar-map.client.tsx`); on a phone the radar is below the first screen, so the page loads without the 291 KB chunk |
| `'use cache'` default store does not persist on serverless | Verified in milestone 0; NWS data uses `'use cache: remote'` |
| `'use cache: remote'` entries are dropped on every deploy | Accepted for NWS data (lifetimes of 1 d or less). The geocoder uses `unstable_cache`, which persists across deploys |
| CSP breaks MapLibre or Next streaming | Every E2E spec fails on a CSP violation logged by its page (`e2e/test.ts`); checked against the live hosts in milestone 6 |
| MSW does not intercept Next's server-side `fetch` under Turbopack | Proven in milestone 0; fallback is a local stub HTTP server with upstream base URLs overridden by env |

## 11. Resume line

"Built a streaming weather dashboard on Next.js 16 Server Components with per-panel Suspense boundaries and tiered server-side caching over the NWS API, plus a live NOAA radar map, with no database."
