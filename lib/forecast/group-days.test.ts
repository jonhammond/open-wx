import { describe, expect, it } from "vitest";
import forecast from "@/e2e/mocks/fixtures/nws/forecast.json";
import { forecastSchema, type ForecastPeriod } from "@/lib/nws/schemas";
import { groupDays } from "./group-days";

function period(name: string, isDaytime: boolean, index: number): ForecastPeriod {
  const start = new Date(Date.UTC(2026, 10, 29, 11) + index * 12 * 3_600_000);
  const end = new Date(start.getTime() + 12 * 3_600_000);
  return {
    number: index + 1,
    name,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    isDaytime,
    temperature: { unitCode: "wmoUnit:degF", value: isDaytime ? 40 : 30 },
    probabilityOfPrecipitation: { unitCode: "wmoUnit:percent", value: 10 },
    windSpeed: "5 mph",
    windDirection: "N",
    icon: null,
    shortForecast: "Sunny",
    detailedForecast: "",
  };
}

/** Alternating periods from the given names; the first is a day or a night. */
function periods(firstIsDay: boolean, names: string[]): ForecastPeriod[] {
  return names.map((name, index) =>
    period(name, firstIsDay ? index % 2 === 0 : index % 2 === 1, index),
  );
}

const names = (cards: ReturnType<typeof groupDays>) =>
  cards.map((card) => [card.day?.name ?? null, card.night?.name ?? null]);

describe("groupDays", () => {
  it("pairs each day with the night after it and keeps 3 days", () => {
    const cards = groupDays(
      periods(true, [
        "Today",
        "Tonight",
        "Monday",
        "Monday Night",
        "Tuesday",
        "Tuesday Night",
        "Wednesday",
        "Wednesday Night",
      ]),
    );
    expect(names(cards)).toEqual([
      ["Today", "Tonight"],
      ["Monday", "Monday Night"],
      ["Tuesday", "Tuesday Night"],
    ]);
  });

  it("adds a night-only card when the forecast starts at night", () => {
    const cards = groupDays(
      periods(false, [
        "Tonight",
        "Monday",
        "Monday Night",
        "Tuesday",
        "Tuesday Night",
        "Wednesday",
        "Wednesday Night",
        "Thursday",
      ]),
    );
    expect(names(cards)).toEqual([
      [null, "Tonight"],
      ["Monday", "Monday Night"],
      ["Tuesday", "Tuesday Night"],
      ["Wednesday", "Wednesday Night"],
    ]);
  });

  it("leaves the last day without a night when the periods run out", () => {
    const cards = groupDays(periods(true, ["Today", "Tonight", "Monday"]));
    expect(names(cards)).toEqual([
      ["Today", "Tonight"],
      ["Monday", null],
    ]);
  });

  it("returns nothing for no periods", () => {
    expect(groupDays([])).toEqual([]);
  });

  it("groups the recorded forecast, which starts mid-afternoon", () => {
    const { periods: recorded } = forecastSchema.parse(forecast).properties;
    expect(names(groupDays(recorded))).toEqual([
      ["This Afternoon", "Tonight"],
      ["Monday", "Monday Night"],
      ["Tuesday", "Tuesday Night"],
    ]);
  });
});
