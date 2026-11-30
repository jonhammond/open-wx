import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  frameLabel,
  loopFrames,
  loopOf,
  parseFrameTime,
  parseFrameTimes,
  sameFrame,
  toFrame,
} from "./frame-time";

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

const dimension = (content: string) =>
  `<Dimension name="time" default="x" units="ISO8601">${content}</Dimension>`;

// The nine frames before the newest: the last one in each 6-minute bucket from
// 23:18 to 00:12 (UTC).
const RECORDED_LOOP = [
  "2026-11-29T23:22:04.000Z",
  "2026-11-29T23:28:01.000Z",
  "2026-11-29T23:34:17.000Z",
  "2026-11-29T23:40:11.000Z",
  "2026-11-29T23:46:11.000Z",
  "2026-11-29T23:52:00.000Z",
  "2026-11-29T23:57:59.000Z",
  "2026-11-30T00:04:16.000Z",
  "2026-11-30T00:09:54.000Z",
  "2026-11-30T00:13:57.000Z",
];

describe("parseFrameTimes", () => {
  it("lists every frame of a recorded document, oldest first, as sent", () => {
    const times = parseFrameTimes(fixture("capabilities"));
    expect(times).toHaveLength(60);
    expect(times[0]).toBe("2026-11-29T22:16:15.000Z");
    expect(times.at(-1)).toBe("2026-11-30T00:13:57.000Z");
  });

  it("is empty without a usable time dimension", () => {
    expect(parseFrameTimes(fixture("capabilities-no-time"))).toEqual([]);
    expect(parseFrameTimes("")).toEqual([]);
    expect(parseFrameTimes(dimension(""))).toEqual([]);
    expect(parseFrameTimes('<Dimension name="time" default="x">2026-11-30T00:00:00Z')).toEqual([]);
  });

  it("reads the list even when only the default is malformed", () => {
    expect(parseFrameTimes(fixture("capabilities-malformed"))).toHaveLength(60);
  });

  it("trims values and accepts a single one", () => {
    expect(
      parseFrameTimes(dimension(" 2026-11-30T00:00:00Z ,\n2026-11-30T00:02:00Z")),
    ).toEqual(["2026-11-30T00:00:00Z", "2026-11-30T00:02:00Z"]);
    expect(parseFrameTimes(dimension("2026-11-30T00:00:00Z"))).toEqual([
      "2026-11-30T00:00:00Z",
    ]);
  });

  it("is empty when one value is bad, or the order is not strictly ascending", () => {
    expect(parseFrameTimes(dimension("2026-11-30T00:00:00Z,soon"))).toEqual([]);
    expect(parseFrameTimes(dimension("2026-11-30T00:00:00Z,2026-13-45T00:00:00Z"))).toEqual([]);
    expect(parseFrameTimes(dimension("2026-11-30T00:02:00Z,2026-11-30T00:00:00Z"))).toEqual([]);
    expect(parseFrameTimes(dimension("2026-11-30T00:00:00Z,2026-11-30T00:00:00.000Z"))).toEqual([]);
    expect(parseFrameTimes(dimension("2026-11-30T00:00:00Z,,2026-11-30T00:02:00Z"))).toEqual([]);
  });
});

describe("loopFrames", () => {
  it("picks the last frame of each 6-minute bucket before the newest, then the newest", () => {
    expect(loopFrames(parseFrameTimes(fixture("capabilities")))).toEqual(RECORDED_LOOP);
  });

  it("is empty for no frames and the frame itself for one", () => {
    expect(loopFrames([])).toEqual([]);
    expect(loopFrames([RECORDED])).toEqual([RECORDED]);
  });

  it("keeps a list shorter than an hour whole where buckets differ", () => {
    const times = [
      "2026-11-30T00:00:00Z",
      "2026-11-30T00:07:00Z",
      "2026-11-30T00:13:57Z",
    ];
    expect(loopFrames(times)).toEqual(times);
  });

  it("skips a bucket with no frame and drops other frames of the newest's bucket", () => {
    const times = [
      "2026-11-30T00:00:30Z",
      "2026-11-30T00:13:00Z",
      "2026-11-30T00:14:00Z",
      "2026-11-30T00:15:00Z",
    ];
    expect(loopFrames(times)).toEqual([
      "2026-11-30T00:00:30Z",
      "2026-11-30T00:15:00Z",
    ]);
  });

  it("stays the same from one poll to the next except for the newest", () => {
    const all = parseFrameTimes(fixture("capabilities"));
    const earlier = loopFrames(all.slice(0, -1));
    expect(earlier.slice(0, 9)).toEqual(RECORDED_LOOP.slice(0, 9));
  });
});

describe("loopOf", () => {
  const newest = toFrame("2026-11-30T00:13:57.000Z", Date.parse(RECORDED));
  const times = parseFrameTimes(fixture("capabilities"));

  it("is the newest alone when it is unpinned or the list is empty", () => {
    const unpinned = toFrame(null, 0);
    expect(loopOf(unpinned, times)).toEqual([unpinned]);
    expect(loopOf(newest, [])).toEqual([newest]);
  });

  it("is the newest alone when the list does not end at it", () => {
    expect(loopOf(toFrame("2026-11-30T00:15:58Z", 0), times)).toHaveLength(1);
  });

  it("ends with the newest frame object itself, after pinned earlier frames", () => {
    const loop = loopOf(newest, times);
    expect(loop.map((f) => (f.pinned ? f.time : null))).toEqual(RECORDED_LOOP);
    expect(loop.at(-1)).toBe(newest);
    expect(loop[0]).toEqual({ pinned: true, time: RECORDED_LOOP[0], delayed: false });
  });

  it("matches the last time to the newest by instant, not by text", () => {
    const loop = loopOf(toFrame(RECORDED, 0), times);
    expect(loop).toHaveLength(10);
  });
});
