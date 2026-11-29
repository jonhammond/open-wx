import { http, HttpResponse } from "msw";

/** Marker the E2E specs look for to prove a response came from MSW, not live NWS. */
export const MOCK_GRID_ID = "MOCK";

export const handlers = [
  http.get("https://api.weather.gov/points/:coords", ({ request }) => {
    // Mirrors the one rule NWS enforces today: no User-Agent, no response.
    if (!request.headers.get("user-agent")) {
      return HttpResponse.json({ status: 403 }, { status: 403 });
    }
    return HttpResponse.json({
      properties: {
        gridId: MOCK_GRID_ID,
        gridX: 31,
        gridY: 80,
        timeZone: "America/Chicago",
        radarStation: "KTWX",
      },
    });
  }),
];
