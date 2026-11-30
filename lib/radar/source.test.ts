import { describe, expect, it } from "vitest";
import { toFrame } from "./frame-time";
import { capabilitiesUrl, loopUrl, MOSAICS, mosaicFor, radarSource, tileUrl } from "./source";

const mosaic = (id: string) => MOSAICS.find((m) => m.id === id)!;

describe("radarSource", () => {
  it("uses the map inside CONUS, keeping the station as a fallback", () => {
    expect(radarSource(42.8867, -78.8784, "KBUF")).toEqual({
      kind: "map",
      mosaic: mosaic("conus"),
      fallbackStation: "KBUF",
    });
    expect(radarSource(25.7617, -80.1918, null)).toEqual({
      kind: "map",
      mosaic: mosaic("conus"),
      fallbackStation: null,
    });
  });

  it("uses the map inside a non-CONUS mosaic, carrying it", () => {
    expect(radarSource(21.3069, -157.8583, "PHMO")).toEqual({
      kind: "map",
      mosaic: mosaic("hawaii"),
      fallbackStation: "PHMO",
    });
    expect(radarSource(61.2181, -149.9003, null).kind).toBe("map");
  });

  it("uses the station loop outside every mosaic", () => {
    // Pago Pago, Attu.
    expect(radarSource(-14.271, -170.1322, "NSTU")).toEqual({ kind: "loop", station: "NSTU" });
    expect(radarSource(52.9, 173, "PAHG")).toEqual({ kind: "loop", station: "PAHG" });
  });

  it("has no radar outside every mosaic when NWS names no station", () => {
    expect(radarSource(-14.271, -170.1322, null)).toEqual({ kind: "none" });
  });

  it("treats the extent's edges as inside", () => {
    expect(radarSource(20, -130, null).kind).toBe("map");
    expect(radarSource(55, -60, null).kind).toBe("map");
    expect(radarSource(55.0001, -100, "PACG").kind).toBe("loop");
    expect(radarSource(40, -130.0001, "KXXX").kind).toBe("loop");
  });
});

describe("mosaicFor", () => {
  it.each([
    ["conus", 42.8867, -78.8784],
    ["alaska", 61.2181, -149.9003],
    ["hawaii", 21.3069, -157.8583],
    ["carib", 18.4655, -66.1057],
    ["guam", 13.4443, 144.7937],
  ])("finds %s", (id, lat, lon) => {
    expect(mosaicFor(lat, lon)?.id).toBe(id);
  });

  it("gives an overlap to CONUS", () => {
    // Inside both the conus and carib boxes.
    expect(mosaicFor(22, -75)?.id).toBe("conus");
  });

  it("finds nothing outside every box", () => {
    expect(mosaicFor(-14.271, -170.1322)).toBeUndefined();
  });
});

describe("capabilitiesUrl", () => {
  it.each(MOSAICS.map((m) => m.id))("names the %s layer", (id) => {
    expect(capabilitiesUrl(mosaic(id))).toBe(
      `https://opengeo.ncep.noaa.gov/geoserver/${id}/${id}_bref_qcd/ows?service=WMS&version=1.3.0&request=GetCapabilities`,
    );
  });
});

describe("tileUrl", () => {
  const params = (url: string) => new URL(url.replace("{bbox-epsg-3857}", "0,0,1,1")).searchParams;

  it("pins every tile to the frame's time", () => {
    const url = tileUrl(mosaic("conus"), toFrame("2026-11-30T00:13:57Z", Date.parse("2026-11-30T00:15:00Z")));
    expect(url).toContain("&bbox={bbox-epsg-3857}");
    expect(params(url).get("TIME")).toBe("2026-11-30T00:13:57Z");
    expect(params(url).get("layers")).toBe("conus_bref_qcd");
    expect(params(url).get("srs")).toBe("EPSG:3857");
    expect(params(url).has("refresh")).toBe(false);
  });

  it("names each mosaic's layer and path", () => {
    for (const { id } of MOSAICS) {
      const url = tileUrl(mosaic(id), toFrame(null, 0));
      expect(url).toContain(`/geoserver/${id}/${id}_bref_qcd/ows?`);
      expect(params(url).get("layers")).toBe(`${id}_bref_qcd`);
    }
  });

  it("carries a changing value and no time when unpinned", () => {
    const url = tileUrl(mosaic("conus"), toFrame(null, 10 * 60_000));
    expect(params(url).has("TIME")).toBe(false);
    expect(params(url).get("refresh")).toBe("5");
    expect(tileUrl(mosaic("conus"), toFrame(null, 12 * 60_000))).not.toBe(url);
  });
});

describe("loopUrl", () => {
  it("is the station's RIDGE loop", () => {
    expect(loopUrl("PHMO")).toBe("https://radar.weather.gov/ridge/standard/PHMO_loop.gif");
  });
});
