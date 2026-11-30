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

/** The time dimension's tag and the text up to its closing tag. */
function timeDimension(xml: string): string | null {
  for (const match of xml.matchAll(DIMENSION_TAG)) {
    if (attribute(match[0], "name") !== "time") continue;
    const start = match.index + match[0].length;
    const end = xml.indexOf("</Dimension>", start);
    return end === -1 ? null : xml.slice(start, end);
  }
  return null;
}

/** Every frame time the `time` dimension lists, oldest first, as sent. */
export function parseFrameTimes(xml: string): string[] {
  const content = timeDimension(xml);
  if (content === null) return [];
  const times = content.split(",").map((value) => value.trim());
  let previous = -Infinity;
  for (const time of times) {
    const instant = UTC_INSTANT.test(time) ? Date.parse(time) : NaN;
    if (Number.isNaN(instant) || instant <= previous) return [];
    previous = instant;
  }
  return times;
}

const LOOP_FRAMES = 10;
const BUCKET_MS = 6 * 60 * 1000;

/**
 * At most 10 of `times` (ascending, as from `parseFrameTimes`) for the loop,
 * newest last. The others are the last frame of each 6-minute slot of the
 * clock before the newest's slot. A window that slid with every new frame
 * would replace all 10 tile sets every 2 minutes while playing; on this grid
 * only the newest changes, plus one frame every 6 minutes.
 */
export function loopFrames(times: string[]): string[] {
  const newest = times.at(-1);
  if (newest === undefined) return [];
  const newestBucket = Math.floor(Date.parse(newest) / BUCKET_MS);
  const lastIn = new Map<number, string>();
  for (const time of times.slice(0, -1)) {
    const bucket = Math.floor(Date.parse(time) / BUCKET_MS);
    if (bucket < newestBucket) lastIn.set(bucket, time);
  }
  const earlier: string[] = [];
  for (let bucket = newestBucket - (LOOP_FRAMES - 1); bucket < newestBucket; bucket++) {
    const time = lastIn.get(bucket);
    if (time !== undefined) earlier.push(time);
  }
  return [...earlier, newest];
}

/** The frames the loop plays, oldest first, ending with `newest` itself. */
export function loopOf(newest: Frame, times: string[]): Frame[] {
  const last = times.at(-1);
  if (
    !newest.pinned ||
    last === undefined ||
    Date.parse(last) !== Date.parse(newest.time)
  ) {
    return [newest];
  }
  return [
    ...loopFrames(times)
      .slice(0, -1)
      .map((time): Frame => ({ pinned: true, time, delayed: false })),
    newest,
  ];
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
