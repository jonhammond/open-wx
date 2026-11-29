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
| NWS is moving to an API key. OpenAPI v3.12.2 lists a key header as a second scheme "being tested on certain endpoints"; docs say it will replace the User-Agent. Requests without a key still return 200 today. | Send both User-Agent and API key on every request from day one. |
| The key header is `API-Key` (the name the spec's `apiKeyAuth` scheme and the Swagger "Authorize" dialog use); the scheme's description text calls it `X-Api-Key`. No issuance process is documented, and the wording ("no limits imposed based on the X-Api-Key string") points to a self-chosen string. Tested 2026-11-29: an arbitrary string under either header name returns 200; a key with an empty User-Agent still returns 403. | Send `API-Key` with a self-generated value (section 6). The User-Agent remains the header NWS actually enforces. Header name is one constant; re-check in milestone 0. |
| `/points` 301-redirects coordinates with more than 4 decimals. | Round to 4 decimals before calling. |
| Forecast responses send `cache-control: max-age=3600`; NWS returns intermittent 5xx. | Cache server-side, retry once, isolate failures per panel. |

## 2. Decisions

All are my calls unless marked. Change any before the build starts.

| Area | Choice | Why |
|---|---|---|
| Forecast data | NWS API (yours) | Free, authoritative |
| NWS auth | User-Agent and API key, both required config, both sent on every request (yours) | Matches where NWS is heading; no rework when the key becomes mandatory |
| Coverage | US + territories only | NWS limit; no second forecast provider |
| Geocoder | Nominatim (OSM), server-side, cached | Keyless; handles city, ZIP, and street address in one endpoint |
| Radar | MapLibre map + NOAA MRMS WMS layer; RIDGE loop GIF fallback | Official NOAA source, CORS-enabled, interactive |
| Basemap | OpenFreeMap vector style | Keyless, no usage cap |
| Location state | Single `?q=` URL param | Shareable links, no client state |
| Per-panel isolation | `Suspense` + client error boundary per panel | Simpler than parallel routes for one page |
| Units | US customary only in MVP | Toggle is a stretch item |
| Hosting | Vercel Hobby, served at `https://open-wx.jonhammond.org` (yours) | $0, native Next.js 16 support, no adapter or storage to provision |
| Package manager | npm | Already installed (11.19) |

## 3. Approaches considered

**Radar**

| Option | Trade-off | Verdict |
|---|---|---|
| A. MapLibre + NOAA MRMS WMS (`opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows`) | Pan/zoom, EPSG:3857, CORS `*`, time dimension with ~2 min frames. Adds a WebGL map dependency. CONUS only. | **Chosen** |
| B. RIDGE loop GIF (`radar.weather.gov/ridge/standard/{radarStation}_loop.gif`) | Zero dependencies, animated, station ID comes from `/points`. Not interactive, ~770 KB. | Fallback: non-CONUS locations, no WebGL, map load failure |
| C. Iowa State IEM tile cache (XYZ tiles) | Simplest tile format. Third-party host, not NOAA. | Backup source if A is unavailable |
| D. RainViewer | Global. Not NWS data, tightened free tier. | Rejected |

**Geocoding**

| Option | Trade-off | Verdict |
|---|---|---|
| A. Nominatim | Keyless, all input types. Policy: max 1 req/s, identifying User-Agent, no autocomplete, must cache. | **Chosen** |
| B. US Census geocoder | Keyless, official. Street addresses only; fails on city or ZIP alone. | Stretch: fallback for addresses |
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
- Location header: resolved place name, plus "did you mean" links when the geocoder returns several matches
- Panels, each streaming independently with its own skeleton and error state:
  1. Active alerts banner
  2. Current conditions (nearest observation station)
  3. 3-day forecast cards (high/low, icon, short text, precip chance, wind)
  4. Hourly chart, next 72 h (temperature line, precip-probability bars)
  5. Radar map centered on the location, auto-refreshing every 2 min
- States: empty (example location links), no geocode match, outside NWS coverage, upstream error with retry
- Responsive layout, dark mode, deployed to a live URL

**Stretch**
- Radar animation loop (frames from the WMS time dimension)
- °F/°C toggle (`?units=`)
- Recent locations in `localStorage`
- Compare two locations side by side
- Census fallback geocoder; non-CONUS MRMS mosaics
- Per-location `generateMetadata` and OG image
- Best-effort per-IP rate limit in `proxy.ts`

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
| Icons | `lucide-react` (mapped from NWS icon codes) | latest |
| Unit tests | `vitest` | 5.1 |
| E2E | `@playwright/test`, `msw` for upstream mocks | 1.65 |
| Runtime | Node | 24 |

MapLibre 6 and Next 16.4 APIs must be checked against current docs (context7) during the build, not written from memory.

## 6. Architecture

**Request flow**

```
/?q=<text>
  page.tsx (static shell + search form)
    <Suspense> Dashboard(q)
        resolveLocation(q)        lat,lon regex match, else Nominatim
        getPoint(lat, lon)        NWS /points -> grid, station, timezone
        ├─ <Panel> Alerts         /alerts/active?point=
        ├─ <Panel> Current        /gridpoints/../stations -> /stations/{id}/observations/latest
        ├─ <Panel> Forecast3Day   /gridpoints/{wfo}/{x},{y}/forecast
        ├─ <Panel> HourlyChart    /gridpoints/{wfo}/{x},{y}/forecast/hourly
        └─ <Panel> Radar          client map; tiles go browser -> NOAA directly
```

`<Panel>` = `Suspense` (skeleton fallback) + error boundary (message and retry).

**Files**

```
app/
  layout.tsx, page.tsx, globals.css, not-found.tsx
components/
  search-form.tsx              client; GET form to /?q=, geolocation button
  panel.tsx                    Suspense + error boundary wrapper
  panels/alerts.tsx            server
  panels/current-conditions.tsx server
  panels/forecast-3day.tsx     server
  panels/hourly-chart.tsx      server wrapper + hourly-chart.client.tsx
  panels/radar.tsx             server wrapper (WMS vs GIF) + radar-map.client.tsx
lib/
  location/parse.ts            lat,lon detection, normalization, rounding
  location/geocode.ts          Geocoder interface + Nominatim adapter
  nws/client.ts                fetch wrapper: User-Agent + API key headers, Accept, one retry, typed errors
  env.ts                       Zod-validated server env; throws at startup if a required var is missing
  nws/schemas.ts               Zod schemas
  nws/{points,forecast,observations,alerts}.ts
  forecast/group-days.ts       12 h periods -> 3 day cards
  units.ts                     SI -> US conversion for observations
e2e/                           Playwright specs + MSW fixtures
```

**Caching** (`cacheComponents: true`; `'use cache'` + `cacheLife` in `lib/` data functions)

| Data | Lifetime | Key |
|---|---|---|
| Geocode result | 30 d | normalized query string |
| `/points` | 1 d | rounded lat,lon |
| Forecast, hourly | 30 min | grid ID + x,y |
| Latest observation | 5 min | station ID |
| Alerts | 60 s | rounded lat,lon |
| Radar tiles | browser cache, 120 s upstream | n/a |

Confirm at build time whether the default `'use cache'` store persists across serverless invocations on Vercel or needs the remote variant.

**Config**

| Env var | Purpose | Suggested value |
|---|---|---|
| `NWS_USER_AGENT` | Required. Identifying User-Agent for NWS and Nominatim. Server-only. | `(open-wx.jonhammond.org, <contact-email>)` |
| `NWS_API_KEY` | Required. Sent as the `API-Key` header on every NWS request. Server-only; treated as a secret (never logged, never sent to the client or to Nominatim). | `open-wx-` + 32 random hex chars, generated once with `openssl rand -hex 16` |
| `MOCK_UPSTREAM` | `1` starts MSW in `instrumentation.ts` for E2E runs | unset outside E2E |

Notes on the suggested values:

- **User-Agent:** follows the NWS documented form `(myweatherapp.com, contact@myweatherapp.com)`: app identifier, then a contact address. `<contact-email>` is a placeholder: the real address is kept out of git and must never appear in committed files (`.env.example`, README, tests, fixtures, CI config). It must be a mailbox that is actually read, since NWS uses it to report problems.
- **API key:** NWS issues no keys today, so the value is self-chosen. A random token is preferred over a readable name: it is unique to this app, and nobody else can reuse it if NWS later attaches identity or limits to the key. Use the same value in every environment so NWS sees one consistent client. Swap in an NWS-issued key if issuance starts.
- Real values go in `.env.local` and Vercel project env only. `.env.example` carries the variable names with empty values.

Commit `.env.example` only. Startup fails fast if `NWS_USER_AGENT` or `NWS_API_KEY` is missing. Both are set in Vercel project env for preview and production.

**Deployment**

- Vercel Hobby project connected to the Git repo: pushes to `main` deploy production, pull requests get preview URLs.
- Custom domain: add `open-wx.jonhammond.org` under the Vercel project's Domains, then create a `CNAME` record for `open-wx` at the jonhammond.org DNS provider with the target Vercel displays. If DNS is on Cloudflare, set the record to DNS-only (not proxied) so Vercel can issue the TLS certificate.
- `metadataBase` and canonical URLs use `https://open-wx.jonhammond.org`.
- Cost guardrails: Hobby pauses on overage instead of billing; server-side caching keeps function CPU low; icons are local (`lucide-react`), so the image-optimization quota is unused.

## 7. Logic worth specifying

- **Query parsing:** `^\s*-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?\s*$` with range checks means coordinates; everything else goes to the geocoder. Cap input at 200 chars.
- **Geocode ranking:** one unrestricted Nominatim call (`limit=5`), US and territory hits sorted first. Top hit is used; the rest become "did you mean" links.
- **3-day grouping:** walk the 12 h periods; each `isDaytime: true` period starts a new card and the following night period joins it. A leading night period ("Tonight") becomes a night-only first card. Take the first 3 cards.
- **Current conditions:** stations arrive nearest-first; use the first whose latest observation has a non-null temperature (try up to 3), else fall back to hourly period 0 and label it "forecast".
- **Radar source:** inside the CONUS bounding box, use the WMS layer; otherwise render the RIDGE GIF for `radarStation`.
- **Error mapping:** `/points` 404 -> outside coverage; geocoder empty -> no match; NWS 5xx after one retry -> panel error with retry; missing forecast URL (marine point) -> "no forecast for this point".

## 8. Build sequence

| # | Milestone | Done when |
|---|---|---|
| 0 | Scaffold with `create-next-app` in a temp dir, move into repo, merge `.gitignore` / `AGENTS.md`; ESLint, Vitest, Playwright, CI workflow. Re-check NWS key issuance and header name; put the real User-Agent in `.env.local` and Vercel env; generate the API key value; add `env.ts` and `.env.example` | `npm run lint && npm test && npm run build` pass in CI; a live NWS call with both headers returns 200 |
| 1 | `lib/location` (parse + geocode) | Unit tests cover each input type |
| 2 | `lib/nws` client, schemas, endpoint functions; recorded fixtures | Schemas parse live and fixture responses |
| 3 | Page shell, search form, URL state, empty / no-match / out-of-coverage states | `/?q=` round-trips for every input type |
| 4 | Alerts, current conditions, 3-day, hourly panels with skeletons and error boundaries | Panels stream independently under throttling |
| 5 | Radar map + GIF fallback + auto-refresh | Radar renders for a CONUS and a non-CONUS location |
| 6 | Responsive, dark mode, accessibility pass, metadata | Lighthouse 95+ |
| 7 | E2E against MSW fixtures, README (screenshot, decisions and trade-offs, Lighthouse), deploy to Vercel, attach custom domain | `https://open-wx.jonhammond.org` serves the app over TLS; URL at top of README |

Estimate: 2 days for milestones 0-7.

## 9. Testing

- **Unit (Vitest):** `parse.ts`, `group-days.ts` (day-start and night-start cases), `units.ts`, Zod schemas against fixtures, geocode ranking.
- **E2E (Playwright):** upstream mocked with MSW on the server (`MOCK_UPSTREAM=1`), since server-side fetches are invisible to `page.route`. Specs: search by city, ZIP, coordinates; non-US query shows coverage state; one panel failing leaves the others rendered.
- **Manual:** live run with `City, ST`, ZIP, address, `lat,lon`, a non-US city, an Alaska or Hawaii location; network throttled to confirm streaming.
- **CI:** GitHub Actions running lint, typecheck, unit, E2E, build.

## 10. Risks

| Risk | Mitigation |
|---|---|
| Nominatim 1 req/s policy on a public URL | 30 d cache, input cap, `Geocoder` interface allows swapping to a keyed provider; rate limit as stretch |
| NWS starts issuing keys or changes the header name | Re-checked in milestone 0; header name is one constant; replacing the self-generated value with an issued key is an env change only |
| Vercel Hobby quota exhausted (shared with the existing project) or terms change | Caching keeps usage far below quota at demo traffic; overage pauses rather than bills; Cloudflare Workers Paid ($5/month) is the fallback |
| NWS intermittent 5xx and stale grids | One retry, per-panel error boundary, hourly fallback for current conditions |
| MRMS WMS outage or URL change | RIDGE GIF fallback; IEM tiles as backup source |
| MapLibre bundle weight vs Lighthouse target | Dynamic import, load map after the forecast panels |
| `'use cache'` behavior differs from expectation on serverless | Verify against Next 16.4 docs at milestone 2 |

## 11. Resume line

"Built a streaming weather dashboard on Next.js 16 Server Components with per-panel Suspense boundaries and tiered server-side caching over the NWS API, plus a live NOAA radar map, with no database."
