// Opt-in check against the real api.weather.gov: `npm run test:live`. It reads
// NWS_USER_AGENT and NWS_API_KEY from the environment or .env.local and is
// skipped in `npm test` and in CI.
import { describe, expect, it } from "vitest";
import { fetchAlerts } from "./alerts";
import { getNwsClient } from "./client";
import { fetchForecast, fetchHourlyForecast } from "./forecast";
import { fetchLatestObservation, fetchStations } from "./observations";
import { fetchPoint, type Grid } from "./points";

const BUFFALO = [42.8867, -78.8784] as const;

describe.runIf(process.env.NWS_LIVE === "1")("live api.weather.gov", () => {
  const client = () => getNwsClient();

  async function buffaloGrid(): Promise<Grid> {
    const result = await fetchPoint(client(), ...BUFFALO);
    if (result.status !== "ok" || !result.point.grid) {
      throw new Error("Expected a grid for Buffalo, NY");
    }
    return result.point.grid;
  }

  it("parses a land point", async () => {
    expect(await fetchPoint(client(), ...BUFFALO)).toMatchObject({
      status: "ok",
      point: {
        grid: { wfo: "BUF" },
        timeZone: "America/New_York",
        radarStation: "KBUF",
        place: { city: "Buffalo", state: "NY" },
      },
    });
  });

  it.each([
    ["Honolulu, HI", 21.3069, -157.8583, "Pacific/Honolulu"],
    ["Fairbanks, AK", 64.8378, -147.7164, "America/Anchorage"],
    ["Hagatna, GU", 13.4443, 144.7937, "Pacific/Guam"],
    ["San Juan, PR", 18.4655, -66.1057, "America/Puerto_Rico"],
  ])("parses a point outside CONUS: %s", async (_name, lat, lon, timeZone) => {
    expect(await fetchPoint(client(), lat, lon)).toMatchObject({
      status: "ok",
      point: { timeZone },
    });
  });

  it("parses a marine point as a point without a grid", async () => {
    expect(await fetchPoint(client(), 30, -75)).toMatchObject({
      status: "ok",
      point: { grid: null },
    });
  });

  it("maps a point outside the US to outside-coverage", async () => {
    expect(await fetchPoint(client(), 51.5074, -0.1278)).toEqual({
      status: "outside-coverage",
    });
  });

  it("parses the 12 h forecast", async () => {
    const forecast = await fetchForecast(client(), await buffaloGrid());

    expect(forecast.periods.length).toBeGreaterThanOrEqual(6);
  });

  it("parses the hourly forecast", async () => {
    const hourly = await fetchHourlyForecast(client(), await buffaloGrid());

    expect(hourly.periods).toHaveLength(72);
  });

  it("parses the station list and each station's latest observation", async () => {
    const stations = await fetchStations(client(), await buffaloGrid());

    expect(stations.length).toBeGreaterThan(0);
    for (const station of stations) {
      const observation = await fetchLatestObservation(client(), station.id);
      if (observation) expect(observation.timestamp).toMatch(/^\d{4}-/);
    }
  });

  it("parses active alerts for a point", async () => {
    expect(Array.isArray(await fetchAlerts(client(), ...BUFFALO))).toBe(true);
  });
});
