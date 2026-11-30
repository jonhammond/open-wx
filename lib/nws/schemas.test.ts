// Fixtures are live api.weather.gov responses recorded 2026-11-29 (OpenAPI
// 3.12.2), re-indented and otherwise unchanged: Buffalo, NY for the point,
// forecasts, stations (`?limit=3`), and observation; 30,-75 for the marine
// point; London for the 404; a point inside two Gulf Coast marine alerts.
import { describe, expect, it } from "vitest";
import alertsActive from "@/e2e/mocks/fixtures/nws/alerts-active.json";
import alertsNone from "@/e2e/mocks/fixtures/nws/alerts-none.json";
import forecast from "@/e2e/mocks/fixtures/nws/forecast.json";
import forecastHourly from "@/e2e/mocks/fixtures/nws/forecast-hourly.json";
import observation from "@/e2e/mocks/fixtures/nws/observation.json";
import point from "@/e2e/mocks/fixtures/nws/points.json";
import pointMarine from "@/e2e/mocks/fixtures/nws/points-marine.json";
import stations from "@/e2e/mocks/fixtures/nws/stations.json";
import {
  alertsSchema,
  forecastSchema,
  hourlyForecastSchema,
  observationSchema,
  pointSchema,
  stationsSchema,
} from "./schemas";

const period = {
  number: 1,
  name: "Tonight",
  startTime: "2026-11-29T18:00:00-05:00",
  endTime: "2026-11-30T06:00:00-05:00",
  isDaytime: false,
  temperature: 41,
  temperatureUnit: "F",
  shortForecast: "Rain Showers",
  detailedForecast: "Rain showers.",
};

const forecastOf = (...periods: unknown[]) => ({
  properties: { updateTime: "2026-11-29T21:35:43+00:00", periods },
});

const firstPeriod = (body: unknown) =>
  forecastSchema.parse(body).properties.periods[0];

describe("pointSchema", () => {
  it("parses a land point and keeps only the fields the app uses", () => {
    expect(pointSchema.parse(point)).toEqual({
      properties: {
        gridId: "BUF",
        gridX: 36,
        gridY: 47,
        timeZone: "America/New_York",
        radarStation: "KBUF",
        relativeLocation: { properties: { city: "Buffalo", state: "NY" } },
      },
    });
  });

  it("parses a marine point, whose grid and radar station are null", () => {
    expect(pointSchema.parse(pointMarine).properties).toMatchObject({
      gridId: null,
      gridX: null,
      gridY: null,
      timeZone: "America/New_York",
      radarStation: null,
    });
  });

  it("reads absent grid, radar, and location fields as null", () => {
    expect(
      pointSchema.parse({ properties: { timeZone: "Pacific/Guam" } }),
    ).toEqual({
      properties: {
        gridId: null,
        gridX: null,
        gridY: null,
        timeZone: "Pacific/Guam",
        radarStation: null,
        relativeLocation: null,
      },
    });
  });

  it.each(["Not/AZone", ""])("rejects the time zone %j", (timeZone) => {
    expect(pointSchema.safeParse({ properties: { timeZone } }).success).toBe(
      false,
    );
  });
});

describe("forecastSchema", () => {
  it("parses the recorded 12 h forecast", () => {
    const { properties } = forecastSchema.parse(forecast);

    expect(properties.updateTime).toBe(forecast.properties.updateTime);
    expect(properties.periods).toHaveLength(14);
    expect(properties.periods[0]).toEqual({
      number: 1,
      name: "This Afternoon",
      startTime: "2026-11-29T17:00:00-05:00",
      endTime: "2026-11-29T18:00:00-05:00",
      isDaytime: true,
      temperature: { unitCode: "wmoUnit:degF", value: 52 },
      probabilityOfPrecipitation: { unitCode: "wmoUnit:percent", value: 29 },
      windSpeed: "5 mph",
      windDirection: "SE",
      icon: "https://api.weather.gov/icons/land/day/rain_showers,30?size=medium",
      shortForecast: "Chance Rain Showers",
      detailedForecast: forecast.properties.periods[0].detailedForecast,
    });
  });

  it("reads an integer temperature in the unit `temperatureUnit` names", () => {
    expect(
      firstPeriod(forecastOf({ ...period, temperatureUnit: "C" })).temperature,
    ).toEqual({ unitCode: "wmoUnit:degC", value: 41 });
  });

  // The spec deprecates the integer form and `temperatureUnit`.
  it("accepts the temperature as a quantitative value", () => {
    const temperature = { unitCode: "wmoUnit:degC", value: 5 };

    expect(
      firstPeriod(
        forecastOf({ ...period, temperature, temperatureUnit: undefined }),
      ).temperature,
    ).toEqual(temperature);
  });

  // Likewise for the string form of `windSpeed`.
  it("accepts the wind speed as a quantitative value", () => {
    const windSpeed = { unitCode: "wmoUnit:km_h-1", value: 9.26 };

    expect(firstPeriod(forecastOf({ ...period, windSpeed })).windSpeed).toEqual(
      windSpeed,
    );
  });

  // The spec deprecates `icon`.
  it("reads absent optional fields as null", () => {
    expect(firstPeriod(forecastOf(period))).toMatchObject({
      probabilityOfPrecipitation: null,
      windSpeed: null,
      windDirection: null,
      icon: null,
    });
  });

  it("rejects a period without a short forecast", () => {
    expect(
      forecastSchema.safeParse(
        forecastOf({ ...period, shortForecast: undefined }),
      ).success,
    ).toBe(false);
  });

  it("rejects a start time that is not an ISO date-time", () => {
    expect(
      forecastSchema.safeParse(forecastOf({ ...period, startTime: "tonight" }))
        .success,
    ).toBe(false);
  });
});

describe("hourlyForecastSchema", () => {
  it("parses the recorded hourly forecast", () => {
    const { periods } = hourlyForecastSchema.parse(forecastHourly).properties;

    expect(periods).toHaveLength(156);
    expect(periods[0]).toEqual({
      startTime: "2026-11-29T18:00:00-05:00",
      endTime: "2026-11-29T19:00:00-05:00",
      isDaytime: false,
      temperature: { unitCode: "wmoUnit:degF", value: 49 },
      probabilityOfPrecipitation: { unitCode: "wmoUnit:percent", value: 43 },
      windSpeed: "6 mph",
      windDirection: "SE",
      icon: "https://api.weather.gov/icons/land/night/rain_showers,40?size=small",
      shortForecast: "Chance Rain Showers",
    });
  });
});

describe("stationsSchema", () => {
  it("parses the recorded station list, nearest first", () => {
    expect(stationsSchema.parse(stations).features[0]).toEqual({
      properties: {
        stationIdentifier: "KBUF",
        name: "Buffalo, Greater Buffalo International Airport",
      },
    });
  });

  it("parses an empty station list", () => {
    expect(stationsSchema.parse({ features: [] })).toEqual({ features: [] });
  });
});

describe("observationSchema", () => {
  it("parses the recorded observation, keeping null measurements", () => {
    expect(observationSchema.parse(observation)).toEqual({
      properties: {
        timestamp: "2026-11-29T22:55:00+00:00",
        textDescription: "Mostly Cloudy",
        icon: "https://api.weather.gov/icons/land/night/bkn?size=medium",
        temperature: { unitCode: "wmoUnit:degC", value: 9 },
        dewpoint: { unitCode: "wmoUnit:degC", value: 3 },
        windDirection: { unitCode: "wmoUnit:degree_(angle)", value: 120 },
        windSpeed: { unitCode: "wmoUnit:km_h-1", value: 11.124 },
        windGust: { unitCode: "wmoUnit:km_h-1", value: null },
        barometricPressure: { unitCode: "wmoUnit:Pa", value: 100812.79 },
        visibility: { unitCode: "wmoUnit:m", value: 16093.44 },
        relativeHumidity: {
          unitCode: "wmoUnit:percent",
          value: 66.069675859941,
        },
        windChill: { unitCode: "wmoUnit:degC", value: 7.256583933518889 },
        heatIndex: { unitCode: "wmoUnit:degC", value: null },
      },
    });
  });

  it("reads absent measurements as null", () => {
    expect(
      observationSchema.parse({
        properties: { timestamp: "2026-11-29T22:55:00+00:00" },
      }).properties,
    ).toMatchObject({ textDescription: null, temperature: null });
  });
});

describe("alertsSchema", () => {
  it("parses the recorded active alerts", () => {
    const { features } = alertsSchema.parse(alertsActive);
    const recorded = alertsActive.features[0].properties;

    expect(features).toHaveLength(2);
    expect(features[0].properties).toEqual({
      id: recorded.id,
      event: "Special Marine Warning",
      severity: "Severe",
      headline: recorded.headline,
      description: recorded.description,
      instruction: null,
      areaDesc: recorded.areaDesc,
      senderName: "NWS Mobile AL",
      effective: "2026-11-29T17:11:00-06:00",
      onset: "2026-11-29T17:11:00-06:00",
      expires: "2026-11-29T18:00:00-06:00",
      ends: "2026-11-29T18:00:00-06:00",
    });
    expect(features[1].properties.instruction).toBe(
      alertsActive.features[1].properties.instruction,
    );
  });

  it("parses a response with no alerts", () => {
    expect(alertsSchema.parse(alertsNone)).toEqual({ features: [] });
  });

  it("reads a severity outside the spec's list as Unknown", () => {
    const [feature] = alertsActive.features;
    const body = {
      features: [
        { properties: { ...feature.properties, severity: "Catastrophic" } },
      ],
    };

    expect(alertsSchema.parse(body).features[0].properties.severity).toBe(
      "Unknown",
    );
  });
});
