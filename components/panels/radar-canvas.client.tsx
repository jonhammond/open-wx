"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type RasterTileSource,
} from "maplibre-gl";
import { useEffect, useEffectEvent, useRef } from "react";
import { withSpriteIconNames } from "@/lib/radar/basemap";
import type { Mosaic } from "@/lib/radar/source";

// MapLibre 6 ships its worker as a separate module. The bundler emits it as
// an asset and this resolves to its URL.
setWorkerUrl(
  new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString(),
);

// OpenFreeMap: keyless vector styles. The basemap follows the system color
// scheme, like the rest of the page.
const STYLE = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

const RADAR = "radar";

/** Adds the radar layer under the basemap's labels, or points it at new tiles. */
function showRadar(
  map: MapLibreMap,
  tiles: string | null,
  bounds: Mosaic["bounds"],
) {
  if (tiles === null) return;
  const source = map.getSource<RasterTileSource>(RADAR);
  if (source) {
    source.setTiles([tiles]);
    return;
  }
  map.addSource(RADAR, {
    type: "raster",
    tiles: [tiles],
    tileSize: 256,
    bounds,
    attribution: "Radar: NOAA MRMS",
  });
  const firstLabel = map.getStyle().layers.find((layer) => layer.type === "symbol");
  map.addLayer(
    {
      id: RADAR,
      type: "raster",
      source: RADAR,
      paint: { "raster-opacity": 0.8 },
    },
    firstLabel?.id,
  );
}

/**
 * The MapLibre map: basemap, a pin at the location, and the radar layer once
 * `tiles` is known. Loaded with `next/dynamic` and `ssr: false`, so this
 * module only ever runs in a browser.
 */
export default function RadarCanvas({
  lat,
  lon,
  tiles,
  bounds,
  label,
  onFail,
}: {
  lat: number;
  lon: number;
  /** Raster tile URL template for the frame to show; null until it is known. */
  tiles: string | null;
  /** The mosaic's extent; fixed for a given location. */
  bounds: Mosaic["bounds"];
  /** Accessible name for the map. */
  label: string;
  /** Called when the map cannot be drawn: no WebGL, or the basemap did not load. */
  onFail: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const live = useRef<{ map: MapLibreMap; styleReady: boolean } | null>(null);
  const wanted = useRef(tiles);
  const extent = useRef(bounds);
  const fail = useEffectEvent(onFail);

  useEffect(() => {
    if (!container.current) return;
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const style = () => (dark.matches ? STYLE.dark : STYLE.light);

    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: container.current,
        style: style(),
        // Also applied by the `setStyle` call below.
        transformStyle: (_previous, next) => withSpriteIconNames(next),
        center: [lon, lat],
        zoom: 7,
        minZoom: 3,
        maxZoom: 10,
        // Page scroll and one-finger drags pass through; zoom needs ctrl or
        // two fingers.
        cooperativeGestures: true,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
    } catch {
      fail();
      return;
    }
    const state = { map, styleReady: false };
    live.current = state;

    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.getCanvas().setAttribute("aria-label", label);
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");

    const pin = document.createElement("div");
    pin.className = "radar-pin";
    pin.setAttribute("aria-hidden", "true");
    new Marker({ element: pin }).setLngLat([lon, lat]).addTo(map);

    // A source or tile error names its source and leaves the map usable. An
    // error without one before the first load means the basemap never came up.
    let loaded = false;
    map.once("load", () => {
      loaded = true;
    });
    map.on("error", (event) => {
      if (!loaded && !("sourceId" in event)) fail();
    });
    // Fires for the first style and again after a color scheme change, which
    // drops the radar layer along with the old style.
    map.on("style.load", () => {
      state.styleReady = true;
      showRadar(map, wanted.current, extent.current);
    });
    const restyle = () => {
      state.styleReady = false;
      map.setStyle(style(), { diff: false });
    };
    dark.addEventListener("change", restyle);

    return () => {
      dark.removeEventListener("change", restyle);
      live.current = null;
      map.remove();
    };
  }, [lat, lon, label]);

  useEffect(() => {
    wanted.current = tiles;
    extent.current = bounds;
    const state = live.current;
    if (state?.styleReady) showRadar(state.map, tiles, bounds);
  }, [tiles, bounds]);

  // MapLibre's stylesheet makes its container `position: relative`, so the
  // container fills a positioned wrapper instead of being positioned itself.
  return (
    <div className="absolute inset-0">
      <div ref={container} className="size-full" />
    </div>
  );
}
