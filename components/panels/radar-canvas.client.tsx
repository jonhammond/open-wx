"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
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

const RADAR_OPACITY = 0.8;

// Source and layer ids come from the tile URL, so a frame keeps its pair for
// as long as it stays in the loop.
const radarId = (url: string) => `radar:${url}`;

/**
 * Makes the map's radar layers match `frames`: one raster source and layer per
 * frame, under the basemap's labels. A new layer starts at opacity 0, which
 * still loads its tiles, so stepping to it later needs no request.
 */
function mountFrames(
  map: MapLibreMap,
  frames: readonly string[],
  bounds: Mosaic["bounds"],
) {
  const ids = new Set(frames.map(radarId));
  const style = map.getStyle();
  for (const layer of style.layers) {
    if (layer.id.startsWith("radar:") && !ids.has(layer.id)) map.removeLayer(layer.id);
  }
  for (const id of Object.keys(style.sources)) {
    if (id.startsWith("radar:") && !ids.has(id)) map.removeSource(id);
  }
  const firstLabel = style.layers.find((layer) => layer.type === "symbol");
  for (const url of frames) {
    const id = radarId(url);
    if (!map.getSource(id)) {
      map.addSource(id, {
        type: "raster",
        tiles: [url],
        tileSize: 256,
        bounds,
        attribution: "Radar: NOAA MRMS",
      });
    }
    if (!map.getLayer(id)) {
      map.addLayer(
        {
          id,
          type: "raster",
          source: id,
          paint: {
            "raster-opacity": 0,
            "raster-opacity-transition": { duration: 0 },
            "raster-fade-duration": 0,
          },
        },
        firstLabel?.id,
      );
    }
  }
}

/** Draws the frame at `shown` and hides the rest. Cheap: it runs on every step. */
function showFrame(map: MapLibreMap, frames: readonly string[], shown: number) {
  frames.forEach((url, i) => {
    map.setPaintProperty(
      radarId(url),
      "raster-opacity",
      i === shown ? RADAR_OPACITY : 0,
    );
  });
}

/**
 * The MapLibre map: basemap, a pin at the location, and the radar layer once
 * frames are known. Loaded with `next/dynamic` and `ssr: false`, so this
 * module only ever runs in a browser.
 */
export default function RadarCanvas({
  lat,
  lon,
  frames,
  shown,
  bounds,
  label,
  onFail,
  onLoaded,
  onMove,
}: {
  lat: number;
  lon: number;
  /** Raster tile URL templates to mount, one per frame; empty until known. */
  frames: readonly string[];
  /** Index into `frames` drawn; the rest are mounted but invisible. */
  shown: number;
  /** Called once per `frames` change, when the map is idle with them all loaded. */
  onLoaded?: (frames: readonly string[]) => void;
  /** Called when the viewer starts moving or zooming the map. */
  onMove?: () => void;
  /** The mosaic's extent; fixed for a given location. */
  bounds: Mosaic["bounds"];
  /** Accessible name for the map. */
  label: string;
  /** Called when the map cannot be drawn: no WebGL, or the basemap did not load. */
  onFail: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const live = useRef<{ map: MapLibreMap; styleReady: boolean } | null>(null);
  const wanted = useRef({ frames, shown });
  const extent = useRef(bounds);
  const pending = useRef<readonly string[] | null>(null);
  const fail = useEffectEvent(onFail);
  const moved = useEffectEvent(() => onMove?.());
  const reportLoaded = useEffectEvent((done: readonly string[]) => onLoaded?.(done));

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
      const { frames: now, shown: at } = wanted.current;
      mountFrames(map, now, extent.current);
      showFrame(map, now, at);
      pending.current = now;
    });
    // `idle` follows a render with every tile loaded. A report for frames that
    // have since changed is dropped.
    map.on("movestart", () => moved());
    map.on("idle", () => {
      const done = pending.current;
      if (!done || done !== wanted.current.frames || !map.areTilesLoaded()) return;
      pending.current = null;
      if (done.length > 0) reportLoaded(done);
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
    // A step changes `shown` alone, and then the layers are already in place.
    const remount =
      wanted.current.frames !== frames || extent.current !== bounds;
    if (remount) pending.current = frames;
    wanted.current = { frames, shown };
    extent.current = bounds;
    const state = live.current;
    if (!state?.styleReady) return;
    if (remount) mountFrames(state.map, frames, bounds);
    showFrame(state.map, frames, shown);
  }, [frames, shown, bounds]);

  // MapLibre's stylesheet makes its container `position: relative`, so the
  // container fills a positioned wrapper instead of being positioned itself.
  return (
    <div className="absolute inset-0">
      <div ref={container} className="size-full" />
    </div>
  );
}
