"use client";

import dynamic from "next/dynamic";
import { Pause, Play } from "lucide-react";
import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type RefObject,
} from "react";
import { PanelNote } from "@/components/panel";
import {
  frameLabel,
  loopOf,
  parseFrameTime,
  parseFrameTimes,
  sameFrame,
  toFrame,
  type Frame,
} from "@/lib/radar/frame-time";
import {
  initialLoop,
  LOADING_CAP_MS,
  loopControlsOffered,
  loopFramesToMount,
  loopIndexShown,
  loopOnNewest,
  loopReducer,
  loopSlider,
  loopStatus,
  tickDelay,
} from "@/lib/radar/loop";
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
  "rounded-lg border border-line bg-chip text-[0.8125rem] backdrop-blur-[6px]";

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
  const newest = useNewestLoop(mosaic);
  const [box, near] = useNearViewport<HTMLDivElement>();
  const { state, dispatch } = useRadarLoop(newest?.loop ?? null, box);
  const status = loopStatus(state);
  const slider = loopSlider(state);
  // While engaged this is the reducer's own array, so a step does not change it.
  const frames = useMemo(() => loopFramesToMount(state), [state]);
  const urls = useMemo(
    () => frames.map((frame) => tileUrl(mosaic, frame)),
    [frames, mosaic],
  );
  const index = loopIndexShown(state);
  const shown = frames[index];
  const onNewest = loopOnNewest(state);
  const label = shown ? frameLabel(shown, timeZone) : "Loading radar";
  const busy = status !== "paused";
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
            frames={urls}
            shown={index}
            bounds={mosaic.bounds}
            label={`Radar map centered on ${place}`}
            onFail={onFail}
            onLoaded={() => dispatch({ type: "loaded" })}
            onMove={() => dispatch({ type: "moved" })}
          />
        )}
        <div className="absolute top-3 left-3 grid gap-2">
          <p className={`${CHIP} grid px-3 py-2`}>
            <strong className="flex items-center gap-2 text-[0.9375rem] font-semibold">
              {shown?.pinned && onNewest && !shown.delayed && (
                <i
                  aria-hidden="true"
                  className="size-2 rounded-full bg-[#3FBF5A] motion-safe:animate-pulse"
                />
              )}
              {label}
            </strong>
            <span className="text-muted">
              {status === "loading"
                ? "Loading frames"
                : "Updates about every 2 minutes"}
            </span>
          </p>
          {loopControlsOffered(state) && (
            <div className={`${CHIP} flex items-center gap-1 pr-3`}>
              <button
                type="button"
                aria-label="Play radar loop"
                aria-pressed={busy}
                onClick={() => dispatch({ type: busy ? "pause" : "play" })}
                className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-ink hover:bg-surface-2"
              >
                {busy ? (
                  <Pause aria-hidden="true" className="size-4" />
                ) : (
                  <Play aria-hidden="true" className="size-4" />
                )}
              </button>
              <input
                type="range"
                aria-label="Radar frame"
                aria-valuetext={label}
                min={0}
                max={slider.max}
                step={1}
                value={slider.value}
                onChange={(event) =>
                  dispatch({ type: "seek", index: Number(event.target.value) })
                }
                className="h-10 w-32 cursor-pointer accent-accent min-[480px]:w-44"
              />
            </div>
          )}
        </div>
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

type Lookup = { time: string | null; times: string[] };

/** The newest frame's capture time and the frames listed, from one response. */
async function lookUp(mosaic: Mosaic): Promise<Lookup> {
  try {
    // No retry: the next poll follows within a minute.
    const response = await fetch(capabilitiesUrl(mosaic), {
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    });
    if (!response.ok) return { time: null, times: [] };
    const xml = await response.text();
    return { time: parseFrameTime(xml), times: parseFrameTimes(xml) };
  } catch {
    return { time: null, times: [] };
  }
}

/**
 * The loop the layer should show, newest frame last: null until the first
 * lookup settles, then re-checked every minute while the tab is visible and
 * once when it becomes visible again. The state object only changes when the
 * newest frame or the loop's frame times do, so an unchanged lookup re-renders
 * nothing and requests no tiles.
 */
function useNewestLoop(mosaic: Mosaic): { loop: Frame[] } | null {
  const [state, setState] = useState<{ loop: Frame[] } | null>(null);

  useEffect(() => {
    let active = true;
    const check = async () => {
      if (document.hidden) return;
      const { time, times } = await lookUp(mosaic);
      if (!active) return;
      const next = toFrame(time, Date.now());
      const loop = loopOf(next, times);
      setState((shown) =>
        shown && sameLoopFrames(shown.loop, loop) ? shown : { loop },
      );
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

  return state;
}

const sameLoopFrames = (a: Frame[], b: Frame[]) =>
  a.length === b.length && a.every((frame, i) => sameFrame(frame, b[i]));

/**
 * The loop's state, its step timer and its loading cap. It stops itself when
 * the tab is hidden or the map's box leaves the viewport, so a loop never
 * animates unseen.
 */
function useRadarLoop(loop: Frame[] | null, box: RefObject<Element | null>) {
  const [state, dispatch] = useReducer(loopReducer, initialLoop);

  // Adjusting state during render, not in an effect, so the new loop and the
  // render that uses it are one pass.
  const [seen, setSeen] = useState<Frame[] | null>(null);
  if (loop !== seen) {
    setSeen(loop);
    if (loop) dispatch({ type: "sync", loop });
  }

  const { status, index } = state;
  const delay = tickDelay(state);
  useEffect(() => {
    if (status !== "playing") return;
    const timer = setTimeout(() => dispatch({ type: "tick" }), delay);
    return () => clearTimeout(timer);
  }, [status, index, delay]);

  useEffect(() => {
    if (status !== "loading") return;
    const timer = setTimeout(() => dispatch({ type: "loaded" }), LOADING_CAP_MS);
    return () => clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    const stop = () => {
      if (document.hidden) dispatch({ type: "stop" });
    };
    document.addEventListener("visibilitychange", stop);
    const element = box.current;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => !entry.isIntersecting)) {
        dispatch({ type: "stop" });
      }
    });
    if (element) observer.observe(element);
    return () => {
      document.removeEventListener("visibilitychange", stop);
      observer.disconnect();
    };
  }, [box]);

  return { state, dispatch };
}
