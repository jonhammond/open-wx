import { http, HttpResponse } from "msw";
import outsideCoverage from "./fixtures/nws/points-outside-coverage.json";

/** An office code no live NWS response carries. */
const MOCK_GRID_ID = "MOCK";

/**
 * `/points` requests at this latitude get a 500 for the first two requests per
 * coordinate pair (one client attempt plus its retry), then succeed.
 */
export const FLAKY_LAT = 89.5;

/** `/points` answers this pair with the 404 recorded for a non-US point. */
export const OUTSIDE_COVERAGE = { lat: 51.5074, lon: -0.1278 };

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

const hit = (lat: number, lon: number, name: string, country = "us") => ({
  lat: String(lat),
  lon: String(lon),
  display_name: name,
  address: { country_code: country },
});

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
    const count = (pointRequests.get(coords) ?? 0) + 1;
    pointRequests.set(coords, count);
    if (coords.startsWith(`${FLAKY_LAT},`) && count <= 2) {
      return HttpResponse.json({ status: 500 }, { status: 500 });
    }
    return HttpResponse.json({
      properties: {
        gridId: MOCK_GRID_ID,
        gridX: 31,
        gridY: 80,
        timeZone: "America/Chicago",
        radarStation: "KTWX",
        // The header shows this for coordinate input.
        relativeLocation: {
          properties: {
            // The flaky coordinates report the request count instead, so a
            // spec can tell a cached result from a fresh one.
            city: coords.startsWith(`${FLAKY_LAT},`)
              ? `Request ${count}`
              : MOCK_CITY,
            state: "KS",
          },
        },
      },
    });
  }),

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
      const count = (geocodeRequests.get(query) ?? 0) + 1;
      geocodeRequests.set(query, count);
      return HttpResponse.json([
        hit(39.0483, -95.678, `Counted Place ${count}, Kansas, United States`),
      ]);
    }
    return HttpResponse.json(PLACES[query] ?? []);
  }),
];
