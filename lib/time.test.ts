import { describe, expect, it } from "vitest";
import {
  formatClock,
  formatDate,
  formatDayClock,
  formatDayHour,
  formatHour,
  timeParts,
  zoneAbbreviation,
} from "./time";

// 22:55 UTC on Sunday, November 29, 2026.
const INSTANT = "2026-11-29T22:55:00+00:00";

describe("timeParts", () => {
  it("reads the instant in the given zone, whatever its own offset", () => {
    expect(timeParts(INSTANT, "America/New_York")).toEqual({
      weekday: "Sun",
      weekdayLong: "Sunday",
      month: "Nov",
      day: "29",
      hour: "5",
      minute: "55",
      dayPeriod: "PM",
      zone: "EST",
      hour24: 17,
    });
    expect(timeParts("2026-11-29T17:55:00-05:00", "Pacific/Honolulu")).toMatchObject(
      { weekday: "Sun", hour: "12", dayPeriod: "PM", zone: "HST", hour24: 12 },
    );
  });

  it("crosses the date line with the zone", () => {
    // Guam is UTC+10: already Monday morning.
    expect(timeParts(INSTANT, "Pacific/Guam")).toMatchObject({
      weekday: "Mon",
      weekdayLong: "Monday",
      day: "30",
      hour: "8",
      dayPeriod: "AM",
      hour24: 8,
    });
  });

  it("reports midnight as hour 0 and noon as hour 12", () => {
    expect(timeParts("2026-11-30T00:00:00-05:00", "America/New_York")).toMatchObject(
      { hour: "12", dayPeriod: "AM", hour24: 0 },
    );
    expect(timeParts("2026-11-30T12:00:00-05:00", "America/New_York")).toMatchObject(
      { hour: "12", dayPeriod: "PM", hour24: 12 },
    );
  });

  it("follows daylight saving time", () => {
    expect(timeParts("2026-07-04T16:00:00Z", "America/Chicago")).toMatchObject({
      hour: "11",
      dayPeriod: "AM",
      zone: "CDT",
    });
  });

  it("accepts a Date or epoch milliseconds", () => {
    const date = new Date(INSTANT);
    expect(timeParts(date, "America/Denver").hour).toBe("3");
    expect(timeParts(date.getTime(), "America/Denver").hour).toBe("3");
  });
});

describe("formatters", () => {
  it("formats in the location's zone with plain spaces", () => {
    expect(formatClock(INSTANT, "America/Chicago")).toBe("4:55 PM CST");
    expect(formatDayClock(INSTANT, "America/Chicago")).toBe("Sun 4:55 PM CST");
    expect(formatHour(INSTANT, "America/Chicago")).toBe("4 PM");
    expect(formatDayHour(INSTANT, "America/Chicago")).toBe("Sun 4 PM");
    expect(formatDate(INSTANT, "America/Chicago")).toBe("Nov 29");
    expect(formatDate(INSTANT, "Pacific/Guam")).toBe("Nov 30");
  });

  it("names the zone at the given instant", () => {
    expect(zoneAbbreviation("America/Anchorage", INSTANT)).toBe("AKST");
    expect(zoneAbbreviation("America/Puerto_Rico", INSTANT)).toBe("AST");
    expect(zoneAbbreviation("America/New_York", "2026-07-04T16:00:00Z")).toBe(
      "EDT",
    );
  });
});
