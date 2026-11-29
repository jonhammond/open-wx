import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import alertsActive from "@/e2e/mocks/fixtures/nws/alerts-active.json";
import alertsNone from "@/e2e/mocks/fixtures/nws/alerts-none.json";
import forecast from "@/e2e/mocks/fixtures/nws/forecast.json";
import forecastHourly from "@/e2e/mocks/fixtures/nws/forecast-hourly.json";
import observation from "@/e2e/mocks/fixtures/nws/observation.json";
import point from "@/e2e/mocks/fixtures/nws/points.json";
import pointMarine from "@/e2e/mocks/fixtures/nws/points-marine.json";
import pointOutside from "@/e2e/mocks/fixtures/nws/points-outside-coverage.json";
import stations from "@/e2e/mocks/fixtures/nws/stations.json";
import { fetchAlerts } from "./alerts";
import { createNwsClient, NwsError } from "./client";
import { fetchForecast, fetchHourlyForecast } from "./forecast";
import { fetchLatestObservation, fetchStations } from "./observations";
import { fetchPoint } from "./points";

const server = setupServer();

/**
 * Serves each listed path (query string included) and records every request.
 * Any other path gets a 418, which the client turns into a thrown error.
 */
function nws(routes: Record<string, [body: unknown, status?: number]>) {
  const requests: string[] = [];
  server.use(
    http.get("https://api.weather.gov/*", ({ request }) => {
      const { pathname, search } = new URL(request.url);
      requests.push(pathname + search);
      const [body, status = 200] = routes[pathname + search] ?? [{}, 418];
      return HttpResponse.json(body as never, { status });
    }),
  );
  return requests;
}

const client = createNwsClient({
  userAgent: "(example.test, contact@example.test)",
  apiKey: "test-key",
  timeoutMs: 50,
  warn: () => {},
});

const grid = { wfo: "BUF", x: 36, y: 47 };

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("fetchPoint", () => {
  it("returns the grid, time zone, radar station, and nearest place", async () => {
    nws({ "/points/42.8867,-78.8784": [point] });

    expect(await fetchPoint(client, 42.8867, -78.8784)).toEqual({
      status: "ok",
      point: {
        grid,
        timeZone: "America/New_York",
        radarStation: "KBUF",
        place: { city: "Buffalo", state: "NY" },
      },
    });
  });

  // /points answers a longer coordinate with a 301.
  it("requests the coordinates rounded to 4 decimals", async () => {
    const requests = nws({ "/points/42.8867,-78.8784": [point] });
    await fetchPoint(client, 42.88671234, -78.87839);

    expect(requests).toEqual(["/points/42.8867,-78.8784"]);
  });

  it("returns a null grid and radar station for a marine point", async () => {
    nws({ "/points/30,-75": [pointMarine] });

    expect(await fetchPoint(client, 30, -75)).toEqual({
      status: "ok",
      point: {
        grid: null,
        timeZone: "America/New_York",
        radarStation: null,
        place: { city: "Bald Head Island", state: "NC" },
      },
    });
  });

  it("returns outside-coverage on a 404", async () => {
    nws({ "/points/51.5074,-0.1278": [pointOutside, 404] });

    expect(await fetchPoint(client, 51.5074, -0.1278)).toEqual({
      status: "outside-coverage",
    });
  });

  it.each([400, 500])("throws on %i", async (status) => {
    nws({ "/points/42.8867,-78.8784": [{}, status] });

    await expect(fetchPoint(client, 42.8867, -78.8784)).rejects.toThrow(
      NwsError,
    );
  });
});

describe("fetchForecast", () => {
  it("returns the update time and the 12 h periods", async () => {
    const requests = nws({ "/gridpoints/BUF/36,47/forecast": [forecast] });

    const result = await fetchForecast(client, grid);

    expect(requests).toEqual(["/gridpoints/BUF/36,47/forecast"]);
    expect(result.updateTime).toBe(forecast.properties.updateTime);
    expect(result.periods.map((period) => period.name)).toEqual(
      forecast.properties.periods.map((period) => period.name),
    );
    expect(result.periods[0].temperature).toEqual({
      unitCode: "wmoUnit:degF",
      value: 52,
    });
  });

  // Only a point without a grid means "no forecast"; a 404 here is a fault.
  it("throws on a 404", async () => {
    nws({ "/gridpoints/BUF/36,47/forecast": [{}, 404] });

    await expect(fetchForecast(client, grid)).rejects.toThrow(NwsError);
  });
});

describe("fetchHourlyForecast", () => {
  it("returns the first 72 hourly periods", async () => {
    const requests = nws({
      "/gridpoints/BUF/36,47/forecast/hourly": [forecastHourly],
    });

    const result = await fetchHourlyForecast(client, grid);

    expect(requests).toEqual(["/gridpoints/BUF/36,47/forecast/hourly"]);
    expect(result.updateTime).toBe(forecastHourly.properties.updateTime);
    expect(result.periods.map((period) => period.startTime)).toEqual(
      forecastHourly.properties.periods
        .slice(0, 72)
        .map((period) => period.startTime),
    );
  });
});

describe("fetchStations", () => {
  it("returns the 3 nearest stations, nearest first", async () => {
    const requests = nws({
      "/gridpoints/BUF/36,47/stations?limit=3": [stations],
    });

    expect(await fetchStations(client, grid)).toEqual([
      { id: "KBUF", name: "Buffalo, Greater Buffalo International Airport" },
      ...stations.features.slice(1).map(({ properties }) => ({
        id: properties.stationIdentifier,
        name: properties.name,
      })),
    ]);
    expect(requests).toEqual(["/gridpoints/BUF/36,47/stations?limit=3"]);
  });

  it("escapes the office code in the path", async () => {
    const requests = nws({});

    await expect(
      fetchStations(client, { wfo: "B/F?", x: 1, y: 2 }),
    ).rejects.toThrow(NwsError);
    expect(requests).toEqual(["/gridpoints/B%2FF%3F/1,2/stations?limit=3"]);
  });
});

describe("fetchLatestObservation", () => {
  it("returns the station's latest observation", async () => {
    const requests = nws({
      "/stations/KBUF/observations/latest": [observation],
    });

    expect(await fetchLatestObservation(client, "KBUF")).toMatchObject({
      timestamp: "2026-11-29T22:55:00+00:00",
      textDescription: "Mostly Cloudy",
      temperature: { unitCode: "wmoUnit:degC", value: 9 },
      windGust: { unitCode: "wmoUnit:km_h-1", value: null },
    });
    expect(requests).toEqual(["/stations/KBUF/observations/latest"]);
  });

  it("returns null when the station has no observation (404)", async () => {
    nws({ "/stations/KBUF/observations/latest": [{}, 404] });

    expect(await fetchLatestObservation(client, "KBUF")).toBeNull();
  });

  it("throws on a 500", async () => {
    nws({ "/stations/KBUF/observations/latest": [{}, 500] });

    await expect(fetchLatestObservation(client, "KBUF")).rejects.toThrow(
      NwsError,
    );
  });

  it("escapes the station ID in the path", async () => {
    const requests = nws({});

    await expect(fetchLatestObservation(client, "K/B?")).rejects.toThrow(
      NwsError,
    );
    expect(requests).toEqual(["/stations/K%2FB%3F/observations/latest"]);
  });
});

describe("fetchAlerts", () => {
  it("returns the alerts active at the point", async () => {
    const requests = nws({
      "/alerts/active?point=30.3331,-87.3108": [alertsActive],
    });

    const alerts = await fetchAlerts(client, 30.33312, -87.31079);

    expect(requests).toEqual(["/alerts/active?point=30.3331,-87.3108"]);
    expect(
      alerts.map(({ event, severity }) => ({ event, severity })),
    ).toEqual([
      { event: "Special Marine Warning", severity: "Severe" },
      { event: "Small Craft Advisory", severity: "Minor" },
    ]);
  });

  it("returns an empty list when no alert is active", async () => {
    nws({ "/alerts/active?point=42.8867,-78.8784": [alertsNone] });

    expect(await fetchAlerts(client, 42.8867, -78.8784)).toEqual([]);
  });
});
