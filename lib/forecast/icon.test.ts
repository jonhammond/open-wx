import { describe, expect, it } from "vitest";
import { conditionKind, isNightIcon } from "./icon";

describe("conditionKind", () => {
  it.each([
    ["Sunny", "clear"],
    ["Clear", "clear"],
    ["Fair", "clear"],
    ["Mostly Sunny", "partly"],
    ["Mostly Clear", "partly"],
    ["Partly Sunny", "partly"],
    ["Partly Cloudy", "partly"],
    ["Mostly Cloudy", "cloudy"],
    ["Cloudy", "cloudy"],
    ["Overcast", "cloudy"],
    ["Rain Showers", "rain"],
    ["Slight Chance Rain Showers", "rain"],
    ["Light Drizzle", "rain"],
    ["Heavy Snow", "snow"],
    ["Blizzard", "snow"],
    ["Snow Showers Likely", "snow"],
    ["Rain And Snow", "sleet"],
    ["Wintry Mix", "sleet"],
    ["Freezing Rain", "sleet"],
    ["Sleet", "sleet"],
    ["Chance Showers And Thunderstorms", "thunder"],
    ["T-storms", "thunder"],
    ["Patchy Fog", "fog"],
    ["Haze", "fog"],
    ["Areas Of Smoke", "fog"],
    ["Breezy", "wind"],
    ["Sunny And Windy", "wind"],
    ["Tornado", "tornado"],
    ["Hurricane Conditions", "tornado"],
    ["Hot", "hot"],
    ["Frost", "cold"],
  ] as const)("reads %s as %s", (text, kind) => {
    expect(conditionKind(text, null)).toBe(kind);
  });

  it("shows the more disruptive of two conditions", () => {
    expect(conditionKind("Rain Showers then Mostly Cloudy", null)).toBe("rain");
    expect(conditionKind("Mostly Cloudy then Slight Chance Snow", null)).toBe(
      "snow",
    );
    expect(conditionKind("Rain Showers And Thunderstorms", null)).toBe("thunder");
  });

  it("falls back to the icon code when the text has no known word", () => {
    const icon = (path: string) =>
      `https://api.weather.gov/icons/land/${path}?size=medium`;
    expect(conditionKind("", icon("day/skc"))).toBe("clear");
    expect(conditionKind(null, icon("night/few"))).toBe("partly");
    expect(conditionKind(null, icon("day/bkn"))).toBe("cloudy");
    expect(conditionKind(null, icon("day/rain_showers,30/bkn"))).toBe("rain");
    expect(conditionKind(null, icon("day/tsra_hi,40"))).toBe("thunder");
    expect(conditionKind(null, icon("night/rain_snow"))).toBe("sleet");
    expect(conditionKind(null, icon("day/wind_sct"))).toBe("wind");
    expect(conditionKind(null, icon("day/blizzard"))).toBe("snow");
    expect(conditionKind(null, icon("day/tropical_storm"))).toBe("tornado");
    expect(conditionKind(null, icon("day/dust"))).toBe("fog");
  });

  it("prefers the text over the icon", () => {
    expect(
      conditionKind("Sunny", "https://api.weather.gov/icons/land/day/rain"),
    ).toBe("clear");
  });

  it("is unknown when neither says anything", () => {
    expect(conditionKind(null, null)).toBe("unknown");
    expect(conditionKind("Volcanic Ash", "not a url")).toBe("unknown");
    expect(conditionKind("", "https://api.weather.gov/icons/land/day/zzz")).toBe(
      "unknown",
    );
  });
});

describe("isNightIcon", () => {
  it("reads day or night from the icon path", () => {
    expect(
      isNightIcon("https://api.weather.gov/icons/land/night/bkn?size=medium"),
    ).toBe(true);
    expect(
      isNightIcon("https://api.weather.gov/icons/land/day/bkn?size=medium"),
    ).toBe(false);
    expect(isNightIcon(null)).toBe(false);
  });
});
