import { describe, expect, it } from "vitest";
import alertsActive from "@/e2e/mocks/fixtures/nws/alerts-active.json";
import type { Alert } from "@/lib/nws/alerts";
import { alertsSchema } from "@/lib/nws/schemas";
import {
  alertEnd,
  alertKind,
  alertTone,
  paragraphs,
  sortAlerts,
} from "./display";

function alert(overrides: Partial<Alert>): Alert {
  return {
    id: "a",
    event: "Wind Advisory",
    severity: "Moderate",
    headline: null,
    description: null,
    instruction: null,
    areaDesc: null,
    senderName: null,
    effective: null,
    onset: null,
    expires: null,
    ends: null,
    ...overrides,
  };
}

describe("alertTone", () => {
  it("separates the two top severities from the rest", () => {
    expect(alertTone("Extreme")).toBe("warning");
    expect(alertTone("Severe")).toBe("warning");
    expect(alertTone("Moderate")).toBe("advisory");
    expect(alertTone("Minor")).toBe("advisory");
    expect(alertTone("Unknown")).toBe("advisory");
  });
});

describe("alertKind", () => {
  it.each([
    ["Lake Effect Snow Warning", "Warning"],
    ["Severe Thunderstorm Watch", "Watch"],
    ["Small Craft Advisory", "Advisory"],
    ["Special Weather Statement", "Statement"],
    ["Tornado Emergency", "Emergency"],
    ["Hazardous Weather Outlook", "Outlook"],
    ["Air Quality Alert", "Alert"],
    ["911 Telephone Outage", "Alert"],
    ["", "Alert"],
  ])("%s is a %s", (event, kind) => {
    expect(alertKind(event)).toBe(kind);
  });
});

describe("sortAlerts", () => {
  it("puts the most severe first and keeps upstream order within a severity", () => {
    const sorted = sortAlerts([
      alert({ id: "minor", severity: "Minor" }),
      alert({ id: "severe-1", severity: "Severe" }),
      alert({ id: "unknown", severity: "Unknown" }),
      alert({ id: "extreme", severity: "Extreme" }),
      alert({ id: "severe-2", severity: "Severe" }),
      alert({ id: "moderate", severity: "Moderate" }),
    ]);
    expect(sorted.map(({ id }) => id)).toEqual([
      "extreme",
      "severe-1",
      "severe-2",
      "moderate",
      "minor",
      "unknown",
    ]);
  });

  it("does not reorder its argument", () => {
    const input = [
      alert({ id: "minor", severity: "Minor" }),
      alert({ id: "severe", severity: "Severe" }),
    ];
    sortAlerts(input);
    expect(input.map(({ id }) => id)).toEqual(["minor", "severe"]);
  });
});

describe("alertEnd", () => {
  it("prefers the end of the event over the expiry of the message", () => {
    expect(
      alertEnd(
        alert({
          ends: "2026-11-30T08:00:00-06:00",
          expires: "2026-11-29T21:00:00-06:00",
        }),
      ),
    ).toBe("2026-11-30T08:00:00-06:00");
    expect(alertEnd(alert({ expires: "2026-11-29T21:00:00-06:00" }))).toBe(
      "2026-11-29T21:00:00-06:00",
    );
    expect(alertEnd(alert({}))).toBeNull();
  });
});

describe("paragraphs", () => {
  it("splits on blank lines and unwraps hard line breaks", () => {
    expect(
      paragraphs(
        "* WHAT...West winds 20 to 30 mph\nwith gusts up to 50 mph.\n\n* WHERE...Northern Erie.\n\n\n* WHEN...Until 10 PM.",
      ),
    ).toEqual([
      "* WHAT...West winds 20 to 30 mph with gusts up to 50 mph.",
      "* WHERE...Northern Erie.",
      "* WHEN...Until 10 PM.",
    ]);
  });

  it("is empty for missing or blank text", () => {
    expect(paragraphs(null)).toEqual([]);
    expect(paragraphs("  \n\n ")).toEqual([]);
  });

  it("handles the recorded alerts", () => {
    const [first] = alertsSchema
      .parse(alertsActive)
      .features.map((feature) => feature.properties);
    const parts = paragraphs(first.description);
    expect(parts.length).toBeGreaterThan(0);
    for (const part of parts) expect(part).not.toMatch(/\n/);
  });
});
