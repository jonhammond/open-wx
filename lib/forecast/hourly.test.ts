import { describe, expect, it } from "vitest";
import forecastHourly from "@/e2e/mocks/fixtures/nws/forecast-hourly.json";
import { hourlyForecastSchema, type HourlyPeriod } from "@/lib/nws/schemas";
import { summarizeHourly, toHourPoints, type HourPoint } from "./hourly";

const recorded = hourlyForecastSchema.parse(forecastHourly).properties.periods;

function period(overrides: Partial<HourlyPeriod>): HourlyPeriod {
  return {
    startTime: "2026-11-30T05:00:00+00:00",
    endTime: "2026-11-30T06:00:00+00:00",
    isDaytime: false,
    temperature: { unitCode: "wmoUnit:degF", value: 40 },
    probabilityOfPrecipitation: { unitCode: "wmoUnit:percent", value: 20 },
    windSpeed: "5 mph",
    windDirection: "N",
    icon: null,
    shortForecast: "Cloudy",
    ...overrides,
  };
}

describe("toHourPoints", () => {
  it("labels each hour in the location's zone", () => {
    const [first, second] = toHourPoints(recorded, "America/New_York", "us");
    expect(first).toEqual({
      label: "Sun 6 PM",
      hour: "6 PM",
      weekday: "Sun",
      clock: 18,
      temp: 49,
      pop: 43,
      night: true,
    });
    expect(second.label).toBe("Sun 7 PM");

    // The same instants for a viewer of a Honolulu location.
    expect(toHourPoints(recorded, "Pacific/Honolulu", "us")[0]).toMatchObject({
      label: "Sun 1 PM",
      clock: 13,
    });
  });

  it("converts a Celsius quantity and rounds", () => {
    const [point] = toHourPoints(
      [
        period({
          temperature: { unitCode: "wmoUnit:degC", value: 4.6 },
          probabilityOfPrecipitation: {
            unitCode: "wmoUnit:percent",
            value: 12.5,
          },
        }),
      ],
      "America/New_York",
      "us",
    );
    expect(point.temp).toBe(40);
    expect(point.pop).toBe(13);
  });

  it("rounds to whole degrees Celsius for metric", () => {
    const [point] = toHourPoints(
      [period({ temperature: { unitCode: "wmoUnit:degF", value: 50 } })],
      "America/New_York",
      "si",
    );
    expect(point.temp).toBe(10);
  });

  it("keeps missing readings as null", () => {
    const [point] = toHourPoints(
      [
        period({
          temperature: { unitCode: "wmoUnit:degF", value: null },
          probabilityOfPrecipitation: null,
        }),
      ],
      "America/New_York",
      "us",
    );
    expect(point.temp).toBeNull();
    expect(point.pop).toBeNull();
  });

  it("marks midnight in the location's zone", () => {
    const [point] = toHourPoints([period({})], "America/New_York", "us");
    expect(point).toMatchObject({ label: "Mon 12 AM", clock: 0, night: true });
  });
});

describe("summarizeHourly", () => {
  const point = (
    label: string,
    temp: number | null,
    pop: number | null,
  ): HourPoint => ({
    label,
    hour: label.slice(4),
    weekday: label.slice(0, 3),
    clock: 0,
    temp,
    pop,
    night: false,
  });

  it("names the coldest and warmest hours and the likeliest precipitation", () => {
    expect(
      summarizeHourly([
        point("Sun 6 PM", 26, 95),
        point("Tue 7 AM", 19, 20),
        point("Wed 3 PM", 41, 60),
      ]),
    ).toBe(
      "Coldest Tue 7 AM at 19°, warmest Wed 3 PM at 41°. Precipitation is most likely Sun 6 PM, at 95%.",
    );
  });

  it("uses the first hour of a tie", () => {
    expect(
      summarizeHourly([
        point("Sun 6 PM", 30, 0),
        point("Sun 7 PM", 20, 0),
        point("Sun 8 PM", 20, 0),
        point("Sun 9 PM", 30, 0),
      ]),
    ).toBe("Coldest Sun 7 PM at 20°, warmest Sun 6 PM at 30°.");
  });

  it("leaves precipitation out when no hour reaches 30%", () => {
    expect(
      summarizeHourly([point("Sun 6 PM", 30, 25), point("Sun 7 PM", 31, null)]),
    ).toBe("Coldest Sun 6 PM at 30°, warmest Sun 7 PM at 31°.");
  });

  it("reads as steady when the temperature does not change", () => {
    expect(
      summarizeHourly([point("Sun 6 PM", 30, 0), point("Sun 7 PM", 30, 0)]),
    ).toBe("Steady at 30°.");
  });

  it("skips hours without a temperature", () => {
    expect(
      summarizeHourly([
        point("Sun 6 PM", null, 80),
        point("Sun 7 PM", 31, 0),
        point("Sun 8 PM", 33, 0),
      ]),
    ).toBe(
      "Coldest Sun 7 PM at 31°, warmest Sun 8 PM at 33°. Precipitation is most likely Sun 6 PM, at 80%.",
    );
  });

  it("is null with nothing to say", () => {
    expect(summarizeHourly([])).toBeNull();
    expect(summarizeHourly([point("Sun 6 PM", null, null)])).toBeNull();
  });

  it("summarizes the recorded forecast", () => {
    expect(
      summarizeHourly(toHourPoints(recorded.slice(0, 72), "America/New_York", "us")),
    ).toMatch(/^Coldest \w{3} \d+ [AP]M at \d+°, warmest \w{3} \d+ [AP]M at \d+°\./);
  });
});
