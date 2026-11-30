import { describe, expect, it } from "vitest";
import { toFrame } from "./frame-time";
import { loopUrl, radarSource, tileUrl } from "./source";

describe("radarSource", () => {
  it("uses the map inside the lower 48, keeping the station as a fallback", () => {
    expect(radarSource(42.8867, -78.8784, "KBUF")).toEqual({
      kind: "map",
      fallbackStation: "KBUF",
    });
    expect(radarSource(25.7617, -80.1918, null)).toEqual({
      kind: "map",
      fallbackStation: null,
    });
  });

  it("uses the station loop outside the layer's extent", () => {
    // Honolulu, Anchorage, San Juan, Guam.
    expect(radarSource(21.3069, -157.8583, "PHMO")).toEqual({ kind: "loop", station: "PHMO" });
    expect(radarSource(61.2181, -149.9003, "PAHG")).toEqual({ kind: "loop", station: "PAHG" });
    expect(radarSource(18.4655, -66.1057, "TJUA")).toEqual({ kind: "loop", station: "TJUA" });
    expect(radarSource(13.4443, 144.7937, "PGUA")).toEqual({ kind: "loop", station: "PGUA" });
  });

  it("has no radar outside the extent when NWS names no station", () => {
    expect(radarSource(-14.271, -170.1322, null)).toEqual({ kind: "none" });
  });

  it("treats the extent's edges as inside", () => {
    expect(radarSource(20, -130, null).kind).toBe("map");
    expect(radarSource(55, -60, null).kind).toBe("map");
    expect(radarSource(55.0001, -100, "PACG").kind).toBe("loop");
    expect(radarSource(40, -130.0001, "KXXX").kind).toBe("loop");
  });
});

describe("tileUrl", () => {
  const params = (url: string) => new URL(url.replace("{bbox-epsg-3857}", "0,0,1,1")).searchParams;

  it("pins every tile to the frame's time", () => {
    const url = tileUrl(toFrame("2026-11-30T00:13:57Z", Date.parse("2026-11-30T00:15:00Z")));
    expect(url).toContain("&bbox={bbox-epsg-3857}");
    expect(params(url).get("TIME")).toBe("2026-11-30T00:13:57Z");
    expect(params(url).get("layers")).toBe("conus_bref_qcd");
    expect(params(url).get("srs")).toBe("EPSG:3857");
    expect(params(url).has("refresh")).toBe(false);
  });

  it("carries a changing value and no time when unpinned", () => {
    const url = tileUrl(toFrame(null, 10 * 60_000));
    expect(params(url).has("TIME")).toBe(false);
    expect(params(url).get("refresh")).toBe("5");
    expect(tileUrl(toFrame(null, 12 * 60_000))).not.toBe(url);
  });
});

describe("loopUrl", () => {
  it("is the station's RIDGE loop", () => {
    expect(loopUrl("PHMO")).toBe("https://radar.weather.gov/ridge/standard/PHMO_loop.gif");
  });
});
