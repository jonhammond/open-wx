import { describe, expect, it, vi } from "vitest";
import { NwsError } from "@/lib/nws/client";
import type { Observation, Station } from "@/lib/nws/observations";
import { feelsLike, isUsable, pickObservation } from "./current";

const NOW = Date.parse("2026-11-29T23:00:00Z");

const celsius = (value: number | null) => ({ unitCode: "wmoUnit:degC", value });

function observation(
  minutesOld: number,
  temperature: number | null = 9,
): Observation {
  return {
    timestamp: new Date(NOW - minutesOld * 60_000).toISOString(),
    textDescription: "Mostly Cloudy",
    icon: null,
    temperature: celsius(temperature),
    dewpoint: null,
    windDirection: null,
    windSpeed: null,
    windGust: null,
    barometricPressure: null,
    visibility: null,
    relativeHumidity: null,
    windChill: null,
    heatIndex: null,
  };
}

const stations: Station[] = [
  { id: "KAAA", name: "First" },
  { id: "KBBB", name: "Second" },
  { id: "KCCC", name: "Third" },
  { id: "KDDD", name: "Fourth" },
];

describe("isUsable", () => {
  it("accepts a reading under 90 minutes old with a temperature", () => {
    expect(isUsable(observation(5), NOW)).toBe(true);
    expect(isUsable(observation(89), NOW)).toBe(true);
  });

  it("rejects a reading 90 minutes old or older", () => {
    expect(isUsable(observation(90), NOW)).toBe(false);
    expect(isUsable(observation(600), NOW)).toBe(false);
  });

  it("rejects a reading with no temperature", () => {
    expect(isUsable(observation(5, null), NOW)).toBe(false);
    expect(isUsable({ ...observation(5), temperature: null }, NOW)).toBe(false);
  });

  it("rejects a missing observation", () => {
    expect(isUsable(null, NOW)).toBe(false);
  });

  it("accepts a timestamp slightly ahead of the server clock", () => {
    expect(isUsable(observation(-2), NOW)).toBe(true);
  });
});

describe("pickObservation", () => {
  const pick = (byStation: Record<string, Observation | null>) => {
    const latest = vi.fn(async (id: string) => byStation[id] ?? null);
    return {
      latest,
      result: pickObservation(stations, latest, () => NOW),
    };
  };

  it("uses the nearest station when its reading is fresh, asking no other", async () => {
    const fresh = observation(10);
    const { latest, result } = pick({ KAAA: fresh, KBBB: observation(1) });
    expect(await result).toEqual({ station: stations[0], observation: fresh });
    expect(latest).toHaveBeenCalledTimes(1);
  });

  it("moves to the next station past a stale, empty, or missing reading", async () => {
    const fresh = observation(20);
    const { latest, result } = pick({
      KAAA: observation(200),
      KBBB: observation(5, null),
      KCCC: fresh,
    });
    expect(await result).toEqual({ station: stations[2], observation: fresh });
    expect(latest.mock.calls.map(([id]) => id)).toEqual(["KAAA", "KBBB", "KCCC"]);
  });

  it("gives up after 3 stations", async () => {
    const { latest, result } = pick({ KDDD: observation(1) });
    expect(await result).toBeNull();
    expect(latest).toHaveBeenCalledTimes(3);
  });

  it("is null with no stations", async () => {
    const latest = vi.fn();
    expect(await pickObservation([], latest, () => NOW)).toBeNull();
    expect(latest).not.toHaveBeenCalled();
  });

  it("moves to the next station past one that answers with an HTTP error", async () => {
    const fresh = observation(15);
    const latest = vi.fn(async (id: string) => {
      if (id === "KAAA") throw new NwsError("NWS 500", { status: 500 });
      if (id === "KBBB") throw new NwsError("NWS 403", { status: 403 });
      return fresh;
    });
    expect(await pickObservation(stations, latest, () => NOW)).toEqual({
      station: stations[2],
      observation: fresh,
    });
    expect(latest).toHaveBeenCalledTimes(3);
  });

  it("is null when every station answers with an HTTP error", async () => {
    const latest = vi.fn().mockRejectedValue(new NwsError("NWS 503", { status: 503 }));
    expect(await pickObservation(stations, latest, () => NOW)).toBeNull();
    expect(latest).toHaveBeenCalledTimes(3);
  });

  it("recognizes an HTTP error that crossed a cache boundary by its digest", async () => {
    // What Next hands the caller of a `'use cache'` function that threw.
    const transported = Object.assign(new Error("An error occurred"), {
      digest: new NwsError("NWS 500", { status: 500 }).digest,
    });
    const fresh = observation(15);
    const latest = vi.fn(async (id: string) => {
      if (id === "KAAA") throw transported;
      return fresh;
    });
    expect(await pickObservation(stations, latest, () => NOW)).toEqual({
      station: stations[1],
      observation: fresh,
    });
  });

  it("lets a timeout or network failure through, asking no other station", async () => {
    const latest = vi.fn().mockRejectedValue(new NwsError("NWS timed out"));
    await expect(pickObservation(stations, latest, () => NOW)).rejects.toThrow(
      "NWS timed out",
    );
    expect(latest).toHaveBeenCalledTimes(1);
  });

  it("lets any other failure through", async () => {
    const latest = vi.fn().mockRejectedValue(new Error("upstream"));
    await expect(pickObservation(stations, latest, () => NOW)).rejects.toThrow(
      "upstream",
    );
  });
});

describe("feelsLike", () => {
  it("reports wind chill or heat index when it differs from the temperature", () => {
    expect(
      feelsLike({ ...observation(5, 0), windChill: celsius(-6) }),
    ).toBeCloseTo(21.2);
    expect(
      feelsLike({ ...observation(5, 32), heatIndex: celsius(38) }),
    ).toBeCloseTo(100.4);
  });

  it("is null when neither is reported or the difference rounds away", () => {
    expect(feelsLike(observation(5))).toBeNull();
    expect(
      feelsLike({ ...observation(5, 9), windChill: celsius(9.1) }),
    ).toBeNull();
    expect(
      feelsLike({ ...observation(5, 9), windChill: celsius(null) }),
    ).toBeNull();
  });
});
