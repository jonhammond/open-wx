import type { Frame } from "./frame-time";

// NOAA MRMS base reflectivity, quality controlled, 1 km. The browser calls
// this host directly: CORS `*`, tiles `max-age=120`, capabilities `max-age=8`.
const WMS = "https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows";
const LAYER = "conus_bref_qcd";

/** The single-layer document: 8 KB, and its `time` dimension names the newest frame. */
export const CAPABILITIES_URL = `${WMS}?service=WMS&version=1.3.0&request=GetCapabilities`;

/**
 * The layer's extent, from its `EX_GeographicBoundingBox`: the lower 48 with
 * a margin. Alaska, Hawaii, and the territories fall outside it.
 */
export const CONUS = { west: -130, south: 20, east: -60, north: 55 };

/**
 * A MapLibre raster tile URL. A pinned frame carries its `TIME`, which keeps
 * every tile on one frame and lets the browser cache it. An unpinned one
 * carries a value that changes every 2 minutes instead, since MapLibre keeps
 * the tiles it has for an unchanged URL.
 */
export function tileUrl(frame: Frame): string {
  const base =
    `${WMS}?service=WMS&version=1.1.1&request=GetMap&layers=${LAYER}&styles=` +
    "&format=image%2Fpng&transparent=true&srs=EPSG%3A3857&width=256&height=256" +
    "&bbox={bbox-epsg-3857}";
  return frame.pinned
    ? `${base}&TIME=${encodeURIComponent(frame.time)}`
    : `${base}&refresh=${frame.refresh}`;
}

/** The animated single-station image; it prints its own frame time and scale. */
export function loopUrl(station: string): string {
  return `https://radar.weather.gov/ridge/standard/${encodeURIComponent(station)}_loop.gif`;
}

export type RadarSource =
  /** The interactive map; `fallbackStation` is drawn if the map cannot be. */
  | { kind: "map"; fallbackStation: string | null }
  | { kind: "loop"; station: string }
  | { kind: "none" };

/** `radarStation` is the `/points` value, null where NWS names no radar. */
export function radarSource(
  lat: number,
  lon: number,
  radarStation: string | null,
): RadarSource {
  const inConus =
    lat >= CONUS.south &&
    lat <= CONUS.north &&
    lon >= CONUS.west &&
    lon <= CONUS.east;
  if (inConus) return { kind: "map", fallbackStation: radarStation };
  if (radarStation) return { kind: "loop", station: radarStation };
  return { kind: "none" };
}
