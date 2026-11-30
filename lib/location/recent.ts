import type { PlaceHeading } from "./display";
import { MAX_QUERY_LENGTH } from "./parse";

export const RECENT_KEY = "open-wx:recent:v1";
export const RECENT_MAX = 5;

/**
 * One visited location: the `?q=` text that led to it and its name as the
 * location header showed it (`title`, and `detail` when the geocoder gave one).
 */
export type RecentLocation = {
  q: string;
  title: string;
  detail: string | null;
};

const MAX_NAME_LENGTH = 200;

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length >= 1 && value.length <= max;

/**
 * Checked by hand, not with Zod: this module runs in the browser, where Zod
 * would add its whole runtime to the bundle and probe `Function("")`, which
 * the Content-Security-Policy blocks and reports.
 */
function toRecent(value: unknown): RecentLocation | null {
  if (typeof value !== "object" || value === null) return null;
  const { q, title, detail } = value as Record<string, unknown>;
  if (!isText(q, MAX_QUERY_LENGTH) || !isText(title, MAX_NAME_LENGTH)) {
    return null;
  }
  if (detail !== null && !isText(detail, MAX_NAME_LENGTH)) return null;
  return { q, title, detail };
}

/**
 * The entry for a visit. The geocoder ends a US name with the country, which
 * a list on a US-only site does not need.
 */
export function recentEntry(q: string, heading: PlaceHeading): RecentLocation {
  const detail = heading.detail?.replace(/(^|, )United States$/, "") || null;
  return { q, title: heading.title, detail };
}

export function addRecent(
  list: readonly RecentLocation[],
  entry: RecentLocation,
): RecentLocation[] {
  const q = entry.q.trim();
  const title = entry.title.trim();
  if (q === "" || title === "") return [...list];
  const next = { q, title, detail: entry.detail?.trim() || null };
  return [next, ...list.filter((item) => !samePlace(item, next))].slice(
    0,
    RECENT_MAX,
  );
}

const fold = (text: string) => text.trim().toLowerCase();

/**
 * The same query, or the same geocoded name reached by another query. A name
 * with no `detail` comes from coordinates (the nearest city), which many
 * points share, so those are compared by query alone.
 */
function samePlace(a: RecentLocation, b: RecentLocation): boolean {
  if (fold(a.q) === fold(b.q)) return true;
  return (
    a.detail !== null &&
    b.detail !== null &&
    fold(a.title) === fold(b.title) &&
    fold(a.detail) === fold(b.detail)
  );
}

/** The stored list, or `[]` when any part of it is not what this app wrote. */
export function parseRecent(raw: string | null): RecentLocation[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const list: RecentLocation[] = [];
    for (const item of parsed) {
      const entry = toRecent(item);
      if (entry === null) return [];
      list.push(entry);
    }
    return list.slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

export function serializeRecent(list: readonly RecentLocation[]): string {
  return JSON.stringify(list);
}
