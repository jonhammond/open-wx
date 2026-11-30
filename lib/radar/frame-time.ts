import { formatClock } from "@/lib/time";

/** A newest frame older than this is labeled "delayed". */
const DELAYED_AFTER_MS = 15 * 60 * 1000;

/** With no frame time to pin, the layer re-requests the newest frame this often. */
const UNPINNED_REFRESH_MS = 2 * 60 * 1000;

const DIMENSION_TAG = /<Dimension\b[^>]*>/g;
const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(
    tag,
  );
  return match ? (match[1] ?? match[2]) : null;
}

/**
 * The capture time of the newest frame: the `default` attribute of the `time`
 * dimension in a WMS `GetCapabilities` document, as sent. Null when the
 * dimension is missing or its default is not a UTC instant. Plain string
 * parsing, so it runs the same in the browser and in tests.
 */
export function parseFrameTime(xml: string): string | null {
  for (const [tag] of xml.matchAll(DIMENSION_TAG)) {
    if (attribute(tag, "name") !== "time") continue;
    const value = attribute(tag, "default");
    if (value === null || !UTC_INSTANT.test(value)) return null;
    return Number.isNaN(Date.parse(value)) ? null : value;
  }
  return null;
}

/**
 * What the radar layer shows. Pinned: every tile is requested for one known
 * frame, so the label is that frame's capture time. Unpinned: the frame time
 * is unknown, tiles are whatever is newest, and `refresh` changes every
 * 2 minutes so the tile URL does too.
 */
export type Frame =
  | { pinned: true; time: string; delayed: boolean }
  | { pinned: false; refresh: number };

/** `time` is a `parseFrameTime` result; `now` is epoch milliseconds. */
export function toFrame(time: string | null, now: number): Frame {
  if (time === null) {
    return { pinned: false, refresh: Math.floor(now / UNPINNED_REFRESH_MS) };
  }
  return {
    pinned: true,
    time,
    delayed: now - Date.parse(time) > DELAYED_AFTER_MS,
  };
}

export function sameFrame(a: Frame, b: Frame): boolean {
  if (a.pinned && b.pinned) return a.time === b.time && a.delayed === b.delayed;
  return !a.pinned && !b.pinned && a.refresh === b.refresh;
}

/** "Radar at 6:10 PM EST", with ", delayed" for an old frame; "Latest radar" unpinned. */
export function frameLabel(frame: Frame, timeZone: string): string {
  if (!frame.pinned) return "Latest radar";
  const label = `Radar at ${formatClock(frame.time, timeZone)}`;
  return frame.delayed ? `${label}, delayed` : label;
}
