import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { frameLabel, parseFrameTime, sameFrame, toFrame } from "./frame-time";

// Recorded from opengeo.ncep.noaa.gov on 2026-11-30 (UTC). The other two are
// that document with the `time` dimension removed and with its default
// replaced by a keyword.
const fixture = (name: string) =>
  readFileSync(
    new URL(`../../e2e/mocks/fixtures/radar/${name}.xml`, import.meta.url),
    "utf8",
  );

const RECORDED = "2026-11-30T00:13:57Z";
const MINUTE_MS = 60_000;

describe("parseFrameTime", () => {
  it("reads the newest frame time from a recorded document", () => {
    expect(parseFrameTime(fixture("capabilities"))).toBe(RECORDED);
  });

  it("is null when the document has no time dimension", () => {
    expect(parseFrameTime(fixture("capabilities-no-time"))).toBeNull();
  });

  it("is null when the default is not an instant", () => {
    expect(parseFrameTime(fixture("capabilities-malformed"))).toBeNull();
  });

  it("is null for a body that is not a capabilities document", () => {
    expect(parseFrameTime("")).toBeNull();
    expect(parseFrameTime("<html><body>502 Bad Gateway</body></html>")).toBeNull();
    expect(parseFrameTime('<Dimension name="time" default="2026-11-30T00:13')).toBeNull();
  });

  it("accepts any attribute order, either quote style, and fractional seconds", () => {
    expect(
      parseFrameTime(
        `<Dimension units='ISO8601' default='2026-11-30T00:13:57.000Z' name='time'>`,
      ),
    ).toBe("2026-11-30T00:13:57.000Z");
  });

  it("skips dimensions other than time", () => {
    const xml =
      '<Dimension name="elevation" default="0" units="m">0</Dimension>' +
      `<Dimension name="time" default="${RECORDED}" units="ISO8601">x</Dimension>`;
    expect(parseFrameTime(xml)).toBe(RECORDED);
  });

  it("rejects a date that does not exist or carries an offset", () => {
    expect(parseFrameTime('<Dimension name="time" default="2026-13-45T00:00:00Z">')).toBeNull();
    expect(
      parseFrameTime('<Dimension name="time" default="2026-11-30T00:13:57+01:00">'),
    ).toBeNull();
  });
});

describe("toFrame", () => {
  const at = Date.parse(RECORDED);

  it("pins a known frame time", () => {
    expect(toFrame(RECORDED, at + 3 * MINUTE_MS)).toEqual({
      pinned: true,
      time: RECORDED,
      delayed: false,
    });
  });

  it("marks a frame more than 15 minutes old as delayed", () => {
    expect(toFrame(RECORDED, at + 15 * MINUTE_MS)).toMatchObject({ delayed: false });
    expect(toFrame(RECORDED, at + 15 * MINUTE_MS + 1)).toMatchObject({ delayed: true });
  });

  it("is unpinned without a frame time, with a value that changes every 2 minutes", () => {
    const first = toFrame(null, 10 * MINUTE_MS);
    expect(first).toEqual({ pinned: false, refresh: 5 });
    expect(toFrame(null, 11 * MINUTE_MS + 59_999)).toEqual(first);
    expect(toFrame(null, 12 * MINUTE_MS)).toEqual({ pinned: false, refresh: 6 });
  });
});

describe("sameFrame", () => {
  const pinned = toFrame(RECORDED, Date.parse(RECORDED));

  it("matches equal frames only", () => {
    expect(sameFrame(pinned, { ...pinned })).toBe(true);
    expect(sameFrame(pinned, toFrame("2026-11-30T00:15:58Z", Date.parse(RECORDED)))).toBe(false);
    expect(sameFrame(pinned, toFrame(RECORDED, Date.parse(RECORDED) + 16 * MINUTE_MS))).toBe(false);
    expect(sameFrame(pinned, toFrame(null, 0))).toBe(false);
    expect(sameFrame(toFrame(null, 0), toFrame(null, MINUTE_MS))).toBe(true);
    expect(sameFrame(toFrame(null, 0), toFrame(null, 2 * MINUTE_MS))).toBe(false);
  });
});

describe("frameLabel", () => {
  it("shows the capture time in the location's zone", () => {
    const frame = toFrame(RECORDED, Date.parse(RECORDED));
    expect(frameLabel(frame, "America/New_York")).toBe("Radar at 7:13 PM EST");
    expect(frameLabel(frame, "Pacific/Honolulu")).toBe("Radar at 2:13 PM HST");
  });

  it("says so when the frame is delayed", () => {
    const frame = toFrame(RECORDED, Date.parse(RECORDED) + 20 * MINUTE_MS);
    expect(frameLabel(frame, "America/Chicago")).toBe("Radar at 6:13 PM CST, delayed");
  });

  it("claims no time when the frame is unpinned", () => {
    expect(frameLabel(toFrame(null, 0), "America/Chicago")).toBe("Latest radar");
  });
});
