import type { Frame } from "./frame-time";

// NOAA MRMS base reflectivity, quality controlled, 1 km. The browser calls
// this host directly: CORS `*`, tiles `max-age=120`, capabilities `max-age=8`.
const HOST = "https://opengeo.ncep.noaa.gov/geoserver";

export type Mosaic = {
  id: string;
  /** `west,south,east,north`: the layer's `EX_GeographicBoundingBox`. */
  bounds: [number, number, number, number];
};

/** In match order: CONUS comes first, so it wins where boxes overlap. */
export const MOSAICS: readonly Mosaic[] = [
  { id: "conus", bounds: [-130, 20, -60, 55] },
  { id: "alaska", bounds: [-176, 50, -126, 72] },
  { id: "hawaii", bounds: [-164, 15, -151, 26] },
  { id: "carib", bounds: [-90, 10, -60, 25] },
  { id: "guam", bounds: [140, 9, 150, 18] },
];

export function mosaicFor(lat: number, lon: number): Mosaic | undefined {
  return MOSAICS.find(({ bounds: [west, south, east, north] }) =>
    lat >= south && lat <= north && lon >= west && lon <= east,
  );
}

const wms = ({ id }: Mosaic) => `${HOST}/${id}/${id}_bref_qcd/ows`;

/** The single-layer document: 8 KB, and its `time` dimension names the newest frame. */
export function capabilitiesUrl(mosaic: Mosaic): string {
  return `${wms(mosaic)}?service=WMS&version=1.3.0&request=GetCapabilities`;
}

/**
 * A MapLibre raster tile URL. A pinned frame carries its `TIME`, which keeps
 * every tile on one frame and lets the browser cache it. An unpinned one
 * carries a value that changes every 2 minutes instead, since MapLibre keeps
 * the tiles it has for an unchanged URL.
 */
export function tileUrl(mosaic: Mosaic, frame: Frame): string {
  const base =
    `${wms(mosaic)}?service=WMS&version=1.1.1&request=GetMap&layers=${mosaic.id}_bref_qcd&styles=` +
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
  | { kind: "map"; mosaic: Mosaic; fallbackStation: string | null }
  | { kind: "loop"; station: string }
  | { kind: "none" };

/** `radarStation` is the `/points` value, null where NWS names no radar. */
export function radarSource(
  lat: number,
  lon: number,
  radarStation: string | null,
): RadarSource {
  const mosaic = mosaicFor(lat, lon);
  if (mosaic) return { kind: "map", mosaic, fallbackStation: radarStation };
  if (radarStation) return { kind: "loop", station: radarStation };
  return { kind: "none" };
}
