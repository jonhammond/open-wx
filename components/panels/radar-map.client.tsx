"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { PanelNote } from "@/components/panel";
import {
  frameLabel,
  parseFrameTime,
  sameFrame,
  toFrame,
  type Frame,
} from "@/lib/radar/frame-time";
import { capabilitiesUrl, tileUrl, type Mosaic } from "@/lib/radar/source";
import { RadarLoop } from "./radar-loop";

// MapLibre needs a browser and is the heaviest script on the page, so it is
// never server-rendered and its chunk is requested only once the map's box
// comes within `NEAR_VIEWPORT` of the screen. On a phone the radar sits far
// below the first screen, so the page loads and responds without it.
const RadarCanvas = dynamic(() => import("./radar-canvas.client"), {
  ssr: false,
});

const NEAR_VIEWPORT = "200px";
const POLL_MS = 60_000;
const LOOKUP_TIMEOUT_MS = 8000;

// The layer's reflectivity colors, lightest to heaviest (about 5 to 65 dBZ).
const RAMP = [
  "#8CC6E8",
  "#4BBF63",
  "#1F8E3D",
  "#F3D63F",
  "#F28C28",
  "#DB3A2E",
  "#B03AC6",
];

const CHIP =
  "absolute rounded-lg border border-line bg-chip text-[0.8125rem] backdrop-blur-[6px]";

type Props = {
  lat: number;
  lon: number;
  /** The location's zone from `/points`; the label never uses the browser's. */
  timeZone: string;
  place: string;
  mosaic: Mosaic;
  /** Drawn as the NWS loop if the map cannot be. */
  fallbackStation: string | null;
};

/** The interactive radar, or its fallback once the map has failed to draw. */
export function RadarMap({ fallbackStation, ...props }: Props) {
  const [failed, setFailed] = useState(false);
  if (!failed) return <LiveMap {...props} onFail={() => setFailed(true)} />;
  if (fallbackStation) {
    return <RadarLoop station={fallbackStation} place={props.place} />;
  }
  return (
    <PanelNote>
      The radar map could not be drawn in this browser. The hourly table below
      lists precipitation chances as text.
    </PanelNote>
  );
}

function LiveMap({
  lat,
  lon,
  timeZone,
  place,
  mosaic,
  onFail,
}: Omit<Props, "fallbackStation"> & { onFail: () => void }) {
  const frame = useNewestFrame(mosaic);
  const [box, near] = useNearViewport<HTMLDivElement>();
  return (
    <>
      <div
        ref={box}
        className="relative min-h-[380px] flex-1 overflow-hidden rounded-[10px] border border-line bg-map-land min-[1040px]:min-h-[440px]"
      >
        {near && (
          <RadarCanvas
            lat={lat}
            lon={lon}
            tiles={frame && tileUrl(mosaic, frame)}
            bounds={mosaic.bounds}
            label={`Radar map centered on ${place}`}
            onFail={onFail}
          />
        )}
        <p className={`${CHIP} top-3 left-3 grid px-3 py-2`}>
          <strong className="flex items-center gap-2 text-[0.9375rem] font-semibold">
            {frame?.pinned && !frame.delayed && (
              <i
                aria-hidden="true"
                className="size-2 rounded-full bg-[#3FBF5A] motion-safe:animate-pulse"
              />
            )}
            {frame ? frameLabel(frame, timeZone) : "Loading radar"}
          </strong>
          <span className="text-muted">Updates about every 2 minutes</span>
        </p>
      </div>
      {/* Below the map, not on it: MapLibre's attribution takes the map's
          bottom edge and spans it on a narrow screen. */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm text-muted">
        <p>
          NOAA MRMS base reflectivity. The hourly table below lists
          precipitation chances as text.
        </p>
        <p className="flex items-center gap-2">
          <span className="sr-only">Precipitation intensity scale:</span>
          Light
          <span
            aria-hidden="true"
            className="grid h-2 grid-cols-[repeat(7,22px)] overflow-hidden rounded-xs"
          >
            {RAMP.map((color) => (
              <i key={color} style={{ background: color }} />
            ))}
          </span>
          Heavy
        </p>
      </div>
    </>
  );
}

/** A ref for an element, and whether it has yet come near the viewport. */
function useNearViewport<T extends Element>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: NEAR_VIEWPORT },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, near] as const;
}

/** The newest frame's capture time, or null if the lookup fails in any way. */
async function lookUpFrameTime(mosaic: Mosaic): Promise<string | null> {
  try {
    // No retry: the next poll follows within a minute.
    const response = await fetch(capabilitiesUrl(mosaic), {
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    });
    return response.ok ? parseFrameTime(await response.text()) : null;
  } catch {
    return null;
  }
}

/**
 * The frame the layer should show: null until the first lookup settles, then
 * re-checked every minute while the tab is visible and once when it becomes
 * visible again. The state object only changes when the frame does, so an
 * unchanged frame re-renders nothing and requests no tiles.
 */
function useNewestFrame(mosaic: Mosaic): Frame | null {
  const [frame, setFrame] = useState<Frame | null>(null);

  useEffect(() => {
    let active = true;
    const check = async () => {
      if (document.hidden) return;
      const time = await lookUpFrameTime(mosaic);
      if (!active) return;
      const next = toFrame(time, Date.now());
      setFrame((shown) => (shown && sameFrame(shown, next) ? shown : next));
    };
    void check();
    const timer = setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [mosaic]);

  return frame;
}
