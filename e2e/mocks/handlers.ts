import { http, HttpResponse } from "msw";
import outsideCoverage from "./fixtures/nws/points-outside-coverage.json";

/** Marker the E2E specs look for to prove a response came from MSW, not live NWS. */
export const MOCK_GRID_ID = "MOCK";

/**
 * `/points` requests at this latitude get a 500 for the first two requests per
 * coordinate pair (one client attempt plus its retry), then succeed.
 */
export const FLAKY_LAT = 89.5;

/** `/points` answers this pair with the 404 recorded for a non-US point. */
export const OUTSIDE_COVERAGE = { lat: 51.5074, lon: -0.1278 };

const pointRequests = new Map<string, number>();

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
        // Counts the requests for this coordinate pair, so a spec can tell a
        // cached result from a fresh one.
        gridX: count,
        gridY: 80,
        timeZone: "America/Chicago",
        radarStation: "KTWX",
      },
    });
  }),
];
