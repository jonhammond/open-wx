# open-wx stretch items: milestones 8-13

## Context

Milestones 0-7 of `APP_PLAN.md` are merged and live. The six bullets under **Stretch** (`APP_PLAN.md:92-98`) are unbuilt. This plan builds all six, one `milestone-N` branch and PR per bullet, in dependency order.

Decisions from Jon (2026-11-29):

- `?units=si` switches everything to metric (°C, km/h, km, hPa).
- Compare is `/?q=A&vs=B`: two columns of the existing panels, radar hidden, stacked on phones.
- The OG image shows the place name only, no weather numbers.
- One PR per stretch bullet.

Facts checked against live services and bundled docs:

- `opengeo.ncep.noaa.gov` serves `conus`, `alaska`, `hawaii`, `carib`, and `guam` `*_bref_qcd` layers, each with EPSG:3857 and a `time` dimension listing 60 frames (about 2 h, 2 min apart). The host is already in the CSP.
- The Census geocoder (`/geocoder/locations/onelineaddress`) returns `result.addressMatches[]` with `matchedAddress` (upper case) and `coordinates {x: lon, y: lat}`; `Denver, CO` returns no matches.
- `opengraph-image.tsx` receives `params` only, never `searchParams`, so the per-location image must be a route handler.
- With Cache Components, a `generateMetadata` that reads `searchParams` defers to request time; that is allowed here because the page body already defers. HTML-limited bots get the tags in `<head>`.

## Order and branches

| Branch | Stretch bullet | Depends on |
| --- | --- | --- |
| `milestone-8` | °F/°C toggle (`?units=`) | none |
| `milestone-9` | Census fallback geocoder; non-CONUS MRMS mosaics | none |
| `milestone-10` | Radar animation loop | 9 (per-mosaic URLs) |
| `milestone-11` | Per-location `generateMetadata` and OG image | 8 (href helper) |
| `milestone-12` | Recent locations in `localStorage` | 8 (href helper) |
| `milestone-13` | Compare two locations | 8, 11, 12 |

Each branch is cut from `main` after the previous PR merges. Jon commits and pushes; I hand over the command each time.

## Milestone 8: units

- `lib/units.ts`: add `type Units = "us" | "si"`, `parseUnits(value)` (only the exact value `si` selects metric), converters `celsius`, `kmh`, `kilometers`, `hectopascals`, and `unitSystem(units)` returning the four converters, their labels (`°F`/`°C`, `mph`/`km/h`, `mi`/`km`, `inHg`/`hPa`), the freezing point (32/0), and the chart axis step (10/5). The module stays pure so the client chart can import it.
- `windText(direction, speed, units)`: the forecast usually sends speed as text (`"5 to 10 mph"`); in metric, convert each number and swap the unit.
- `lib/forecast/hourly.ts` `toHourPoints(..., units)`.
- `app/page.tsx` `Dashboard` reads `units` from `searchParams` and passes it to `CurrentConditions`, `Forecast3Day`, `HourlyChart`. Replace the hard-coded unit strings at `current-conditions.tsx:77-108,171`, `forecast-3day.tsx:19`, `hourly-chart.client.tsx:63,202,229` with `unitSystem` values. hPa is shown whole, inHg keeps two decimals.
- NWS `get*` functions and their caches are untouched: conversion happens at render, so there is one cache entry per location.
- `lib/location/display.ts`: extend `queryHref` to `locationHref({ q, units, vs })`; `us` omits the param. Every `/?q=` link and the search form go through it: hidden `units` input in `components/search-form.tsx`, the geolocation `router.push`, example links in `components/states.tsx`, "did you mean" links in `components/location-header.tsx`.
- Toggle: two `Link prefetch={false}` items (`°F`, `°C`) with `aria-current` in `LocationHeader`.
- `components/query-boundary.tsx`: key on `q`, `units`, and `vs` together, so an errored boundary resets on any of them.
- My call: the preference lives in the URL only, as `APP_PLAN.md` says; it is not saved to `localStorage`.
- Tests: `lib/units.test.ts`, `lib/forecast/hourly.test.ts`, `lib/location/display.test.ts`; E2E in `e2e/panels.spec.ts` (metric values and labels, toggle, units kept across a search).

## Milestone 9: Census fallback and non-CONUS mosaics

Census fallback:

- Move `fetchJson` (8 s timeout, one retry on 5xx or timeout, `GeocodeError`) from `lib/location/geocode.ts:78-119` to `lib/location/fetch-json.ts`; both geocoders use it.
- New `lib/location/census.ts`: `createCensusGeocoder({ userAgent })`, a Zod schema for `result.addressMatches`, mapping to `Place` with the address title-cased (state code and directionals stay upper case).
- `geocode.ts`: `withFallback(primary, fallback, eligible)`. The fallback runs when the primary returns `no-match` or throws, and only for text queries that start with a house number. If the primary threw and the fallback finds nothing or throws, rethrow the primary error, so a miss Nominatim never confirmed is not cached for 30 days. `getGeocoder()` becomes `withGeocodeCache(withFallback(nominatim, census, isStreetAddress))`.
- Add a per-instance serial queue with 1 s spacing to the Nominatim geocoder. Today only the retry is spaced; milestone 13 resolves two places in one request.
- `components/footer.tsx`: add the U.S. Census Bureau Geocoder credit. No CSP change (server-side call).
- E2E: MSW handler for `geocoding.geo.census.gov` in `e2e/mocks/handlers.ts` with a fixture in `e2e/mocks/fixtures/census/` (required: unhandled requests fail). Unit tests in `lib/location/census.test.ts` and new `withFallback` cases in `geocode.test.ts`.

Mosaics:

- `lib/radar/source.ts`: replace `CONUS` with an ordered `MOSAICS` list (bounds from each layer's `EX_GeographicBoundingBox`): conus `-130,20,-60,55`; alaska `-176,50,-126,72`; hawaii `-164,15,-151,26`; carib `-90,10,-60,25`; guam `140,9,150,18`. `mosaicFor(lat, lon)` returns the first match, so CONUS wins the overlaps. `capabilitiesUrl(mosaic)` and `tileUrl(mosaic, frame)` build `/geoserver/{id}/{id}_bref_qcd/ows`.
- `RadarSource` `map` variant carries the mosaic; `components/panels/radar.tsx` passes it to `RadarMap`; `radar-canvas.client.tsx` takes `bounds` as a prop instead of importing `CONUS`.
- Points outside every box (American Samoa, the western Aleutians) keep today's RIDGE loop or "no radar" path.
- Tests: `lib/radar/source.test.ts`; `e2e/radar.spec.ts` gains a Hawaii-box location asserting tiles request `hawaii_bref_qcd`, and the existing "outside the lower 48" test is reworded to "outside every mosaic".

## Milestone 10: radar loop

- `lib/radar/frame-time.ts`: `parseFrameTimes(xml)` reads the `time` dimension's comma-separated values (validated, ascending; anything else gives an empty list). `loopFrames(times)` picks at most 10 frames across the last 60 minutes, newest included. Ten frames keeps the load on NOAA's free server to one extra tile set per frame.
- `radar-map.client.tsx`: a `useRadarLoop` hook. Paused on the newest frame by default, which is exactly today's behavior. Play adds one raster source and layer per frame, waits until they have loaded ("Loading frames" in the chip), then steps every 500 ms with a 1.5 s hold on the newest frame. It stops when the tab is hidden or the map leaves the viewport, and refreshes its frame list when the loop wraps.
- `radar-canvas.client.tsx`: props change from `tiles` to `frames` plus `shown`; frames switch by `raster-opacity` with fade duration 0.
- Controls under the label chip: a Play/Pause button (`aria-pressed`) and a range input whose `aria-valuetext` is the frame label. The label shows the displayed frame's time in the location's zone; the live pulse dot shows only on the newest frame.
- Check in the MapLibre 6 docs before coding: whether a layer at opacity 0 still loads tiles (needed for preloading), and the raster fade property name.
- Tests: unit tests for both helpers; `e2e/test.ts` gains `capabilitiesWith(times)` (the fixture already lists 60 frames); specs for play, pause, scrub, and the label following the frame.

## Milestone 11: metadata and OG image

- `lib/location/resolve.ts`: wrap `resolveLocation` in React `cache()` so `generateMetadata` and `Dashboard` share one lookup per request.
- `app/page.tsx`: `generateMetadata({ searchParams })` returns a title (`"Denver, Colorado weather | open-wx"`), a description with no live numbers, `openGraph.images` pointing at `/og?q=...`, and `twitter.card: "summary_large_image"`. Coordinate input takes its name from `getPoint` via `placeHeading`. Empty, no-match, outside-coverage, and any thrown error return `{}`, so the layout's static metadata applies and the error still renders in `QueryBoundary`.
- `app/og/route.tsx`: `ImageResponse` (`next/og`), 1200×630, built-in font (no font file added), place title and subtitle on the site's colors. Unresolvable input returns a generic open-wx card with status 200. `app/layout.tsx` uses `/og` as the default image.
- Read first: `generate-metadata.md`, `image-response.md`, and `route.md` under `node_modules/next/dist/docs/01-app/03-api-reference/` (route handler caching under Cache Components decides the `Cache-Control` approach).
- **Needs Jon's OK (Vercel setting):** the Firewall rate-limit rule covers path `/` with `q`. `/og?q=` can also reach Nominatim and costs CPU per render, so the rule should cover `/og` too. I will ask before touching it.
- Known limit: `robots.ts` disallows `/?q=`, so crawlers that honor robots.txt (X's Twitterbot does) will not read per-location tags. Apps that fetch for a user (iMessage, Slack, Discord) will. No robots change is planned.
- Tests: E2E for `<title>` and `og:image` on a result page, `/og?q=` returning `image/png`, and the generic card for a no-match.

## Milestone 12: recent locations

- `lib/location/recent.ts` (pure): `RecentLocation { q, title }`, `addRecent(list, entry)` (newest first, case-insensitive dedupe on `q`, max 5), `parseRecent(raw)` validated with Zod, key `open-wx:recent:v1`.
- `components/recent-locations.client.tsx`: `RecordRecent` (rendered by `Dashboard` only for a resolved, in-coverage location; writes in an effect) and `RecentLocations` (reads with `useSyncExternalStore`, empty server snapshot, so no hydration mismatch). Storage access is wrapped in try/catch.
- Shown in `EmptyState` and `NoMatch` (`components/states.tsx`), below the example links so nothing above it shifts. Links use `locationHref` with `prefetch={false}`. A "Clear" button empties the list.
- Not a datalist on the search field: autocomplete is a non-goal.
- Tests: `lib/location/recent.test.ts`; E2E in `e2e/search.spec.ts` (listed after a visit, capped at 5, clear, storage blocked).

## Milestone 13: compare

- `app/page.tsx`: extract the current `Dashboard` body into `LocationDashboard({ q, units, column })`. Without `vs` it renders once, as today. With `vs` it renders twice inside `<div class="compare">`, each column in its own `Suspense` and error boundary, with `radar` omitted. A no-match, outside-coverage, or failure for B renders inside column B only.
- `components/panel.tsx` and `location-header.tsx`: panel ids get a column prefix; in compare mode the page has one visually hidden `h1` ("Comparing A and B") and each column title is an `h2`.
- `app/globals.css`: `.compare` is one column, two at 1040 px and up; the two-column `.dash` areas (`globals.css:130-151`) apply only outside `.compare`.
- Entry and exit: a "Compare with…" `next/form` in `LocationHeader` (hidden `q` and `units`, input `vs`); each column header has a "Remove" link to the other location alone.
- `generateMetadata`: title `"A vs B weather"`, image from `q`.
- Tests: `e2e/compare.spec.ts` (both columns render, B no-match and B failing leave A intact, no radar, stacked at phone width, remove link).

## Docs, per milestone

- `APP_PLAN.md`: add the milestone row to section 8, update the decision rows it changes (units `:45`, Census `:65`, radar `:55-56`), and remove the bullet from Stretch.
- `AGENTS.md`: location state becomes `q` plus optional `units` and `vs`; Census joins the server-side upstreams; the radar entry names the mosaics and the loop; recent locations are browser history, not location state.
- `README.md`: feature list and trade-offs where they change.

## Execution

- Per the model-handoff rule: I hold the plan and review; one Sonnet executor per milestone task; Haiku for lookups.
- Unit tests for `lib/` changes are written before the implementation.

## Verification, every milestone

1. `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run build`, all passing, with no CSP violation in any spec (the fixture in `e2e/test.ts` fails on one).
2. Run the app (`next start` with `MOCK_UPSTREAM=1`) and check the feature in a browser at desktop and phone width, light and dark.
3. Milestone-specific live checks:
   - 9: one `GetMap` tile per non-CONUS mosaic returns `image/png`; a real street address resolves through Census when Nominatim misses.
   - 10: the loop plays against live NOAA tiles; tile request count per play stays near 10 frame sets.
   - 11: `curl -A facebookexternalhit` on a result URL shows `og:image` in `<head>`; `/og?q=` renders.
   - 8, 13: Lighthouse on a `/?q=` result page still meets 95+ (the compare page is outside that target).
4. After Jon merges: confirm the Vercel production deployment is `READY` and spot-check the feature on `https://open-wx.jonhammond.org`.
