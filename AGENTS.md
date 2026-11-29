# AGENTS.md

## Project

open-wx is a weather dashboard for any US location: live radar, current conditions, active alerts, and a 3-day forecast. Next.js App Router, no database, all data from free public APIs. Hosted on Vercel Hobby at `https://open-wx.jonhammond.org`.

[APP_PLAN.md](APP_PLAN.md) is the source of truth for decisions, architecture, and build order. Read the relevant section before changing behavior it covers.

## Boundaries

- US and territories only (NWS coverage). No second forecast provider.
- No accounts, database, server-side saved state, autocomplete, or push notifications.
- NWS and Nominatim are called server-side only. The browser talks to this app, the basemap host, and the NOAA radar hosts.
- Nominatim policy: max 1 req/s, results cached, identifying User-Agent, OSM attribution shown.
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
| Runtime | Node 26, npm |

Commands (available after the milestone 0 scaffold): `npm run lint`, `npm test`, `npm run build`.

Check Next 16.4 and MapLibre 6 APIs against current docs before writing code; do not rely on memory.

## Core

- Location state is the single `?q=` URL param. No client-side location state.
- Data access lives in `lib/`. Functions use `'use cache'` with `cacheLife`, and cache only successful upstream responses.
- Every upstream call goes through the client wrapper: User-Agent and `API-Key` headers, 8 s timeout, one retry on 5xx or timeout.
- Upstream responses are parsed with Zod schemas before use.
- Expected states (no match, outside coverage, no forecast, no radar) are returned as a discriminated union. Only unexpected failures throw.
- Times are formatted on the server in the location's `timeZone` from `/points`. One exception: the radar timestamp changes in the browser after load, so it is formatted there with the same explicit `timeZone`, never the browser's zone.
- Env is validated in `lib/env.ts`. `NWS_USER_AGENT` and `NWS_API_KEY` are required and server-only. Real values live in `.env.local` and Vercel project env.

## Design

- Each panel is a `Suspense` boundary with a skeleton plus an error boundary with retry. One panel failing must not affect the others.
- US customary units. Responsive layout. Dark mode.
- Typeface: Avenir from the system font stack (`Avenir, "Avenir Next", "Segoe UI", system-ui, sans-serif`), with `"Avenir Next Condensed"` first for the large temperature. No webfont files, `next/font`, or font requests.
- Accessibility: data-table alternative for the chart, alert severity not conveyed by color alone, text alternative for the radar.
- Footer carries OpenStreetMap, OpenFreeMap / OpenMapTiles, and NOAA / NWS attribution and the "not an official NWS product" disclaimer.
- Target: Lighthouse 95+ in all four categories on a `/?q=` result page.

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
