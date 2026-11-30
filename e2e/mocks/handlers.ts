import { delay, http, HttpResponse } from "msw";
import censusAddress from "./fixtures/census/empire-state.json";
import censusStreetOnly from "./fixtures/census/west-34th.json";
import alertsActive from "./fixtures/nws/alerts-active.json";
import alertsNone from "./fixtures/nws/alerts-none.json";
import forecast from "./fixtures/nws/forecast.json";
import forecastHourly from "./fixtures/nws/forecast-hourly.json";
import observation from "./fixtures/nws/observation.json";
import marine from "./fixtures/nws/points-marine.json";
import outsideCoverage from "./fixtures/nws/points-outside-coverage.json";
import stations from "./fixtures/nws/stations.json";

/** An office code no live NWS response carries. */
const MOCK_GRID_ID = "MOCK";

/**
 * `/points` requests at this latitude get a 500 for the first two requests per
 * coordinate pair (one client attempt plus its retry), then succeed.
 */
export const FLAKY_LAT = 89.5;

/** `/points` answers this pair with the 404 recorded for a non-US point. */
export const OUTSIDE_COVERAGE = { lat: 51.5074, lon: -0.1278 };

// A latitude picks a scenario, at any longitude. The server keeps its caches
// and request counts for the whole run, and each coordinate pair in a
// scenario gets its own grid cell, so a spec that needs a cold cache (or a
// retried spec) uses a longitude of its own.

/** `/alerts/active` answers with the two recorded alerts. */
export const ALERTS_LAT = 85.5;

/** `/points` answers with the recorded marine point, which has no grid. */
export const MARINE_LAT = 84.5;

/** `/points` reports this zone instead of America/Chicago. */
export const HONOLULU_LAT = 83.5;
export const HONOLULU_ZONE = "Pacific/Honolulu";

/**
 * The hourly forecast gets a 500 for the first two requests per grid cell
 * (one client attempt plus its retry), then succeeds.
 */
export const HOURLY_FLAKY_LAT = 86.5;

/** The hourly forecast takes `HOURLY_DELAY_MS` to answer. */
export const HOURLY_SLOW_LAT = 87.5;
export const HOURLY_DELAY_MS = 3000;

/** Every station's latest observation is 3 hours old. */
export const STALE_STATIONS_LAT = 88.5;

/** `/points` names no radar station. */
export const NO_RADAR_LAT = 82.5;

/**
 * The nearest station's latest observation always answers 500; the next
 * station reports normally.
 */
export const STATION_DOWN_LAT = 81.5;

/** The scenario is carried to the grid endpoints in the cell's x. */
const GRID_X: Record<number, number> = {
  [HOURLY_FLAKY_LAT]: 500,
  [HOURLY_SLOW_LAT]: 501,
  [STALE_STATIONS_LAT]: 502,
  [STATION_DOWN_LAT]: 503,
};

/** Station lists by scenario; an ID's prefix picks how its observation answers. */
const SCENARIO_STATIONS: Record<number, { id: string; name: string }[]> = {
  [GRID_X[STALE_STATIONS_LAT]]: ["STALE1", "STALE2", "STALE3"].map((id) => ({
    id,
    name: `Stale Station ${id}`,
  })),
  [GRID_X[STATION_DOWN_LAT]]: [
    { id: "DOWN1", name: "Down Station" },
    { id: "KOK2", name: "Working Station" },
  ],
};
const DEFAULT_CELL = { x: 31, y: 80 };

/** City in every mocked `/points` answer. */
export const MOCK_CITY = "Mock City";

/** A query the mocked geocoder always answers with a 503. */
export const GEOCODER_DOWN = "geocoder-down";

/**
 * Queries starting with this get one hit whose name carries the number of
 * requests made for that query, so a spec can tell a cached result from a
 * fresh one.
 */
export const COUNTED_PLACE = "counted place";

/**
 * A street address Nominatim does not know, so the Census fallback answers.
 * The fixture's matched address is `350 5TH AVE, NEW YORK, NY, 10118`.
 */
export const CENSUS_ADDRESS = "350 Fifth Ave, New York, NY";

/**
 * A street address Nominatim answers with the street alone, so Census is
 * asked to refine it. The fixture's matched address is
 * `20 W 34TH ST, NEW YORK, NY, 10118`.
 */
export const STREET_ONLY_ADDRESS = "20 W 34th St, New York, NY";

const hit = (
  lat: number,
  lon: number,
  name: string,
  country = "us",
  houseNumber?: string,
) => ({
  lat: String(lat),
  lon: String(lon),
  display_name: name,
  address: {
    country_code: country,
    ...(houseNumber ? { house_number: houseNumber } : {}),
  },
});

const CENSUS_MATCHES: Record<string, unknown> = {
  [CENSUS_ADDRESS.toLowerCase()]: censusAddress,
  [STREET_ONLY_ADDRESS.toLowerCase()]: censusStreetOnly,
};

/** Geocoder answers by normalized query. Any other query has no match. */
const PLACES: Record<string, ReturnType<typeof hit>[]> = {
  "buffalo, ny": [
    hit(42.8867, -78.8784, "Buffalo, Erie County, New York, United States"),
    hit(44.3483, -106.6989, "Buffalo, Johnson County, Wyoming, United States"),
    hit(45.1719, -93.8747, "Buffalo, Wright County, Minnesota, United States"),
  ],
  "zip:80202": [
    hit(39.7525, -104.9995, "80202, Denver, Colorado, United States"),
  ],
  "1600 pennsylvania ave nw, washington, dc": [
    hit(
      38.8977,
      -77.0365,
      "White House, 1600, Pennsylvania Avenue Northwest, Washington, District of Columbia, 20500, United States",
      "us",
      "1600",
    ),
  ],
  [STREET_ONLY_ADDRESS.toLowerCase()]: [
    hit(
      40.7494,
      -73.9877,
      "West 34th Street, Manhattan, New York County, New York, 10001, United States",
    ),
  ],
  london: [
    hit(
      OUTSIDE_COVERAGE.lat,
      OUTSIDE_COVERAGE.lon,
      "London, Greater London, England, United Kingdom",
      "gb",
    ),
  ],
};

const pointRequests = new Map<string, number>();
const geocodeRequests = new Map<string, number>();
const hourlyRequests = new Map<string, number>();
const scenarioCells = new Map<string, number>();

function count(requests: Map<string, number>, key: string): number {
  const next = (requests.get(key) ?? 0) + 1;
  requests.set(key, next);
  return next;
}

/** A scenario coordinate pair keeps one cell of its own for the whole run. */
function cellFor(coords: string, lat: number) {
  const x = GRID_X[lat];
  if (x === undefined) return DEFAULT_CELL;
  if (!scenarioCells.has(coords)) scenarioCells.set(coords, scenarioCells.size);
  return { x, y: scenarioCells.get(coords)! };
}

const cellX = (cell: unknown) => Number(String(cell).split(",")[0]);

const GRIDPOINT = "https://api.weather.gov/gridpoints/:wfo/:cell";
const MINUTE_MS = 60_000;

export const handlers = [
  http.get("https://api.weather.gov/points/:coords", ({ request, params }) => {
    // Mirrors the one rule NWS enforces today: no User-Agent, no response.
    if (!request.headers.get("user-agent")) {
      return HttpResponse.json({ status: 403 }, { status: 403 });
    }
    const coords = String(params.coords);
    if (coords === `${OUTSIDE_COVERAGE.lat},${OUTSIDE_COVERAGE.lon}`) {
      return HttpResponse.json(outsideCoverage, { status: 404 });
    }
    const lat = Number(coords.split(",")[0]);
    if (lat === MARINE_LAT) return HttpResponse.json(marine);
    const requests = count(pointRequests, coords);
    if (lat === FLAKY_LAT && requests <= 2) {
      return HttpResponse.json({ status: 500 }, { status: 500 });
    }
    const cell = cellFor(coords, lat);
    return HttpResponse.json({
      properties: {
        gridId: MOCK_GRID_ID,
        gridX: cell.x,
        gridY: cell.y,
        timeZone: lat === HONOLULU_LAT ? HONOLULU_ZONE : "America/Chicago",
        radarStation: lat === NO_RADAR_LAT ? null : "KTWX",
        // The header shows this for coordinate input.
        relativeLocation: {
          properties: {
            // The flaky coordinates report the request count instead, so a
            // spec can tell a cached result from a fresh one.
            city: lat === FLAKY_LAT ? `Request ${requests}` : MOCK_CITY,
            state: "KS",
          },
        },
      },
    });
  }),

  // The recorded forecasts are Buffalo's, from 2026-11-29. Their times are
  // fixed, so a spec can assert the exact labels for a zone.
  http.get(`${GRIDPOINT}/forecast`, () => HttpResponse.json(forecast)),

  http.get(`${GRIDPOINT}/forecast/hourly`, async ({ params }) => {
    const x = cellX(params.cell);
    if (x === GRID_X[HOURLY_FLAKY_LAT]) {
      if (count(hourlyRequests, String(params.cell)) <= 2) {
        return HttpResponse.json({ status: 500 }, { status: 500 });
      }
    } else if (x === GRID_X[HOURLY_SLOW_LAT]) {
      await delay(HOURLY_DELAY_MS);
    }
    return HttpResponse.json(forecastHourly);
  }),

  http.get(`${GRIDPOINT}/stations`, ({ params }) => {
    const scenario = SCENARIO_STATIONS[cellX(params.cell)];
    if (!scenario) return HttpResponse.json(stations);
    return HttpResponse.json({
      features: scenario.map(({ id, name }) => ({
        properties: { stationIdentifier: id, name },
      })),
    });
  }),

  // The app only shows a reading under 90 minutes old, so the recorded one is
  // re-stamped on each request.
  http.get(
    "https://api.weather.gov/stations/:id/observations/latest",
    ({ params }) => {
      if (String(params.id).startsWith("DOWN")) {
        return HttpResponse.json({ status: 500 }, { status: 500 });
      }
      const age = String(params.id).startsWith("STALE") ? 180 : 10;
      return HttpResponse.json({
        ...observation,
        properties: {
          ...observation.properties,
          timestamp: new Date(Date.now() - age * MINUTE_MS).toISOString(),
        },
      });
    },
  ),

  http.get("https://api.weather.gov/alerts/active", ({ request }) => {
    const point = new URL(request.url).searchParams.get("point") ?? "";
    return HttpResponse.json(
      Number(point.split(",")[0]) === ALERTS_LAT ? alertsActive : alertsNone,
    );
  }),

  http.get(
    "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress",
    ({ request }) => {
      const address = new URL(request.url).searchParams.get("address");
      return HttpResponse.json(
        (CENSUS_MATCHES[address?.toLowerCase() ?? ""] ?? {
          result: { addressMatches: [] },
        }) as never,
      );
    },
  ),

  http.get("https://nominatim.openstreetmap.org/search", ({ request }) => {
    if (!request.headers.get("user-agent")) {
      return HttpResponse.json({ error: "no user agent" }, { status: 403 });
    }
    const params = new URL(request.url).searchParams;
    const query = params.get("q") ?? `zip:${params.get("postalcode")}`;
    if (query === GEOCODER_DOWN) {
      return HttpResponse.json({ error: "down" }, { status: 503 });
    }
    if (query.startsWith(COUNTED_PLACE)) {
      const requests = count(geocodeRequests, query);
      return HttpResponse.json([
        hit(39.0483, -95.678, `Counted Place ${requests}, Kansas, United States`),
      ]);
    }
    return HttpResponse.json(PLACES[query] ?? []);
  }),
];
