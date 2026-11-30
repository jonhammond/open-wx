"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { locationHref } from "@/lib/location/display";
import {
  addRecent,
  parseRecent,
  RECENT_KEY,
  serializeRecent,
  type RecentLocation,
} from "@/lib/location/recent";
import type { Units } from "@/lib/units";

const EMPTY: readonly RecentLocation[] = Object.freeze([]);
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedList: readonly RecentLocation[] = EMPTY;

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function getSnapshot(): readonly RecentLocation[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (raw === cachedRaw) return cachedList;
    cachedRaw = raw;
    const parsed = parseRecent(raw);
    cachedList = parsed.length === 0 ? EMPTY : parsed;
    return cachedList;
  } catch {
    return EMPTY;
  }
}

function getServerSnapshot(): readonly RecentLocation[] {
  return EMPTY;
}

export function RecordRecent({ q, title, detail }: RecentLocation) {
  useEffect(() => {
    try {
      const next = addRecent(getSnapshot(), { q, title, detail });
      window.localStorage.setItem(RECENT_KEY, serializeRecent(next));
      notify();
    } catch {
      // Storage blocked or full: history is a convenience, so skip it.
    }
  }, [q, title, detail]);
  return null;
}

function clear() {
  try {
    window.localStorage.removeItem(RECENT_KEY);
  } catch {
    // Nothing to clear if storage is blocked.
  }
  notify();
  document.querySelector<HTMLInputElement>('input[name="q"]')?.focus();
}

export function RecentLocations({ units }: { units: Units }) {
  const list = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (list.length === 0) return null;
  return (
    <section className="mt-8 max-w-[46rem]" aria-labelledby="recent">
      <div className="flex items-center justify-between gap-3">
        <h2 id="recent" className="mb-1 text-sm font-semibold text-muted">
          Recent locations
        </h2>
        <button
          type="button"
          aria-label="Clear recent locations"
          onClick={clear}
          className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-muted hover:bg-surface-2"
        >
          Clear
        </button>
      </div>
      <ul>
        {list.map(({ q, title, detail }) => (
          <li
            key={q.toLowerCase()}
            className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line py-3"
          >
            <Link href={locationHref({ q, units })} prefetch={false}>
              {title}
            </Link>
            {/* The rest of the place name, as in the location header. Named
                coordinates have none, so the query tells them apart. */}
            {(detail ?? (q.toLowerCase() !== title.toLowerCase() ? q : null)) && (
              <span className="text-muted">{detail ?? q}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
