# open-wx

**<https://open-wx.jonhammond.org>**

Weather dashboard for any US location: live radar, current conditions, active alerts, a 3-day forecast, and a 72-hour hourly chart. Next.js 16 Server Components, no database, all data from free public APIs.

![open-wx showing Buffalo, NY: current conditions, the 3-day forecast, and the radar map](docs/screenshot.png)

## What it does

- Takes a city, ZIP code, street address, `lat,lon` pair, or the browser's location. The location lives in one URL parameter (`?q=`), so every result is a shareable link.
- Renders five panels that load and fail independently: alerts, current conditions, 3-day forecast, hourly chart, and radar.
- Plays the last hour of radar as a loop on request, with a slider to pick a frame. Until then the map shows the newest frame only.
- Names the place in the page title and in the link preview: a result URL pasted into a chat app shows a card with the location, drawn on request by `/og`.
- Lists the last five locations you looked up on the start page. The list is kept in the browser's `localStorage`, never on the server, and a Clear button empties it.
- Compares two locations: "Compare with" on a result adds a second place (`/?q=A&vs=B`), and the panels render in two columns with matching rows, stacked on a phone. The radar is left out of this view. A column that fails or finds no match leaves the other one standing.
- Shows every time in the location's time zone, not the viewer's or the server's.
- Covers the US and its territories, which is the extent of National Weather Service data. A query elsewhere gets an "outside coverage" state, not an error.

## How it works

| Data | Source | Called from |
|---|---|---|
| Forecast, observations, alerts | NWS API (`api.weather.gov`) | Server |
| Geocoding | Nominatim (OpenStreetMap) | Server |
| Geocoding, street addresses Nominatim misses or places only by street | U.S. Census Bureau Geocoder | Server |
| Radar: lower 48, Alaska, Hawaii, Caribbean, Guam | NOAA MRMS WMS tiles on a MapLibre map | Browser |
| Radar, elsewhere or without WebGL | NWS RIDGE station loop (GIF) | Browser |
| Basemap | OpenFreeMap vector style | Browser |

Each panel is a Server Component inside its own `Suspense` boundary and error boundary. The page shell is prerendered; panels stream in as their upstream calls resolve, and a failed panel shows a retry without affecting the others.

Every upstream call goes through one client wrapper: identifying headers, an 8 s timeout, one retry on a 5xx or timeout, and a Zod schema parse before the data is used.

Caching is per data type, on the server, and only for successful responses:

| Data | Lifetime |
|---|---|
| Geocode result | 30 days |
| NWS grid point, station list | 1 day |
| Forecast, hourly forecast | 30 minutes |
| Latest observation | 5 minutes |
| Alerts | 60 seconds |

## Decisions and trade-offs

**NWS as the only forecast source.** It is free and authoritative, but US-only and it has no geocoder and no radar imagery. That is why the app needs Nominatim and a separate NOAA radar service, and why there is no worldwide coverage.

**Radar in the browser, everything else on the server.** NWS requires an identifying `User-Agent`, which a browser cannot set, so those calls have to run server-side. The radar hosts allow cross-origin requests, so the browser fetches tiles directly and the server never proxies imagery. The cost is a WebGL map dependency (a 291 KB chunk), which loads only when the radar's box nears the viewport.

**The radar label is the frame's capture time, not a refresh time.** The browser reads the newest frame time from the WMS `GetCapabilities` document and pins every tile request to it. A "refreshed at" label would overstate freshness whenever the radar feed lags. A frame more than 15 minutes old is labeled as delayed, and if the frame time cannot be read the map still draws with a plain "Latest radar" label.

**The radar loop loads nothing until it is asked for.** NOAA's tile server is free and shared, so the map mounts only the newest frame. Play adds at most ten frames from the last hour, each a raster layer at opacity 0 that MapLibre preloads, and the loop switches frames by opacity. The frames sit on a fixed 6-minute grid: a new frame from NOAA then replaces one tile set where a sliding window would replace all ten. The cost is uneven spacing between the last two frames. A pan or zoom while paused drops the hidden frames, so it costs one tile set, and the loop stops when the tab is hidden or the map scrolls out of view.

**Two cache stores.** NWS data uses Next's `'use cache: remote'`, which is shared across function instances but emptied on every deploy. That is fine for lifetimes of a day or less. The 30-day geocode cache uses `unstable_cache`, which survives deploys, because it is what keeps the app inside Nominatim's 1 request per second policy.

**Expected states are values, not exceptions.** Next.js redacts server error messages in production, so a client error boundary cannot tell "no match" from "upstream is down". No match, outside coverage, no forecast, and no radar are returned as a discriminated union and rendered on the server. Only unexpected failures throw.

**Rate limiting at the firewall, not in code.** Each new query costs one Nominatim call and several NWS calls under this app's identity. A Vercel Firewall rule allows 20 `/?q=` and `/og?q=` requests per minute per IP, counted together. An in-process counter would be per function instance and easy to bypass. `robots.txt` also disallows `/?q=`.

**A link preview that names the place and nothing else.** Chat apps keep a preview for days, so the card and the description carry no temperature. The card is drawn by `next/og` with its one bundled font. That library downloads a font from Google for any character the bundled one lacks, so the card's text is first cut down to the characters the font has, and the server contacts no host beyond the ones in the table above. `robots.txt` keeps crawlers off `/?q=`, so the per-location tags reach only apps that fetch a link on a user's behalf.

**Compare is the same page rendered twice.** `/?q=A&vs=B` is still one shareable URL with no client state. Each column has its own `Suspense` and error boundary, like the panels inside it, so one place failing does not take the other down. The radar is left out: two maps would double the tile load on NOAA's shared server, and neither fits half a screen. CSS subgrid lines the rows up across the columns, so a location with three alerts does not push its forecast out of line with its neighbor's.

**A content security policy without a nonce.** A nonce would force every page to render per request and rule out the prerendered shell. The policy lists the hosts the browser may contact instead, and the E2E suite fails any spec whose page logs a CSP violation.

**System fonts only.** The design uses Avenir, which ships with macOS and iOS and would need a paid license to serve as a webfont. Other platforms get the fallback sans, and the page makes no font requests.

**Not built:** accounts, locations saved on the server, autocomplete (Nominatim's policy forbids it), and push notifications.

## Lighthouse

Mobile run against the production deployment, `/?q=Buffalo, NY`, Lighthouse 13.6.0, 2026-11-29:

| Performance | Accessibility | Best Practices | SEO |
|---|---|---|---|
| 98 | 100 | 100 | 66 |

First Contentful Paint 1.0 s, Largest Contentful Paint 2.3 s, Total Blocking Time 50 ms, Cumulative Layout Shift 0.

The SEO score is 66 because one audit fails, `is-crawlable`: `robots.txt` blocks result pages on purpose, so crawlers cannot spend the upstream quota. Every other SEO audit passes.

## Running it

Requires Node 26.

```sh
npm ci
cp .env.example .env.local   # then fill in NWS_USER_AGENT and NWS_API_KEY
npm run dev
```

| Command | What it runs |
|---|---|
| `npm run lint` | ESLint |
| `npm run typecheck` | Route type generation, then `tsc` |
| `npm test` | Vitest unit tests |
| `npm run test:e2e` | Production build, then Playwright against it with upstream APIs mocked |
| `npm run test:live` | The NWS data functions against the real API (opt-in) |

## Testing

- **Unit:** input parsing, the recent-locations list rules, geocode ranking, schema parsing against recorded NWS responses, time formatting, observation selection, the client's timeout and retry behavior, radar frame-time parsing, and the radar loop's frame choice and state transitions.
- **End to end:** Playwright drives a production build. MSW runs inside the Next.js server and answers the NWS, Nominatim, and Census calls from recorded fixtures, so a run never reaches the real services. The browser-side radar and basemap requests are answered with Playwright routes. Failure cases are fixture locations wired to fail, slow down, or go stale.
- **CI:** GitHub Actions runs lint, typecheck, unit, and E2E on every pull request and on `main`.

[APP_PLAN.md](APP_PLAN.md) has the full design: findings, decisions, architecture, and the build sequence.

## Data and attribution

- Weather data and radar imagery: NOAA / National Weather Service. This is not an official NWS product.
- Geocoding: © OpenStreetMap contributors, via Nominatim; U.S. Census Bureau Geocoder for street addresses.
- Basemap: OpenFreeMap, © OpenMapTiles, data from OpenStreetMap.

Hosted on Vercel's Hobby plan for personal, non-commercial use. Code is under the [MIT License](LICENSE).
