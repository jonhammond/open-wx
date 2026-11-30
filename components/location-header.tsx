import Form from "next/form";
import Link from "next/link";
import { MAX_QUERY_LENGTH } from "@/lib/location/parse";
import {
  coordinateLabel,
  coordinateQuery,
  placeHeading,
  locationHref,
} from "@/lib/location/display";
import { unitSystem, type Units } from "@/lib/units";
import type { ResolvedLocation } from "@/lib/location/resolve";
import type { Point } from "@/lib/nws/points";
import { zoneAbbreviation } from "@/lib/time";

export function LocationHeader({
  location,
  point,
  now,
  units,
  q,
  compare,
}: {
  location: Extract<ResolvedLocation, { status: "ok" }>;
  point: Point;
  /** Epoch milliseconds; decides between the zone's standard and daylight names. */
  now: number;
  units: Units;
  /** The `?q=` value, kept when switching units. */
  q: string;
  /** Set in a compare column: `other` is the other column's query. */
  compare?: Compare;
}) {
  const { title, detail } = placeHeading(location, point.place);
  const times = (
    <span>
      Times shown in location time ({zoneAbbreviation(point.timeZone, now)})
    </span>
  );
  if (compare) {
    return (
      <section className="border-t border-line pt-5 pb-7">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-[clamp(1.5rem,2.6vw,2.25rem)] leading-[1.1] font-bold tracking-[-0.015em] text-balance">
            {title}
          </h2>
          <RemoveLink title={title} other={compare.other} units={units} />
        </div>
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[0.9375rem] text-muted">
          {detail && <span>{detail}</span>}
          <span>{coordinateLabel(location.lat, location.lon)}</span>
          {times}
        </p>
        <DidYouMean
          location={location}
          hrefFor={(coord) =>
            compare.column === "a"
              ? locationHref({ q: coord, units, vs: compare.other })
              : locationHref({ q: compare.other, units, vs: coord })
          }
          level={3}
        />
      </section>
    );
  }
  return (
    <section className="border-t border-line pt-5 pb-7">
      <h1 className="text-[clamp(1.9rem,4.6vw,3.25rem)] leading-[1.05] font-bold tracking-[-0.015em] text-balance">
        {title}
      </h1>
      <p className="mt-3 flex flex-wrap gap-x-7 gap-y-1 text-[0.9375rem] text-muted">
        {detail && <span>{detail}</span>}
        <span>{coordinateLabel(location.lat, location.lon)}</span>
        {times}
      </p>
      <UnitsToggle q={q} units={units} />
      <CompareForm q={q} units={units} />
      <DidYouMean
        location={location}
        hrefFor={(coord) => locationHref({ q: coord, units })}
        level={2}
      />
    </section>
  );
}

export type Compare = { column: "a" | "b"; other: string };

export function RemoveLink({
  title,
  other,
  units,
}: {
  title: string;
  other: string;
  units: Units;
}) {
  return (
    <Link
      href={locationHref({ q: other, units })}
      prefetch={false}
      aria-label={`Remove ${title}`}
      className="shrink-0 text-sm"
    >
      Remove
    </Link>
  );
}

function DidYouMean({
  location,
  hrefFor,
  level,
}: {
  location: Extract<ResolvedLocation, { status: "ok" }>;
  hrefFor: (coordinateQuery: string) => string;
  level: 2 | 3;
}) {
  if (location.alternatives.length === 0) return null;
  const Heading = level === 3 ? "h3" : "h2";
  return (
    <div className="mt-2 text-[0.9375rem] text-muted">
      <Heading className="inline">Did you mean</Heading>
      <ul className="inline">
        {location.alternatives.map((place) => (
          <li key={`${place.lat},${place.lon}`} className="ml-3 inline">
            {/* Coordinates, not the name: the link then skips the geocoder
                and cannot resolve to a different place. */}
            <Link
              href={hrefFor(coordinateQuery(place.lat, place.lon))}
              prefetch={false}
            >
              {place.name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CompareForm({ q, units }: { q: string; units: Units }) {
  return (
    <Form action="/" className="mt-3 flex items-center gap-2 text-sm">
      <input type="hidden" name="q" value={q} />
      {units === "si" && <input type="hidden" name="units" value="si" />}
      <label className="flex min-w-0 items-center gap-2 text-muted">
        <span className="shrink-0">Compare with</span>
        <input
          name="vs"
          type="text"
          required
          maxLength={MAX_QUERY_LENGTH}
          autoComplete="off"
          placeholder="Another place"
          className="h-9 w-48 min-w-0 rounded-lg border border-line bg-surface px-3 text-ink placeholder:text-muted"
        />
      </label>
      <button
        type="submit"
        className="h-9 shrink-0 cursor-pointer rounded-lg border border-line px-3 font-semibold text-ink"
      >
        Compare
      </button>
    </Form>
  );
}

/** `vs` keeps the second location when switching units. */
export function UnitsToggle({
  q,
  units,
  vs,
}: {
  q: string;
  units: Units;
  vs?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Units"
      className="mt-3 inline-flex overflow-hidden rounded-lg border border-line text-sm font-semibold"
    >
      {(["us", "si"] as const).map((option) => (
        <Link
          key={option}
          href={locationHref({ q, units: option, vs })}
          prefetch={false}
          aria-current={units === option ? "true" : undefined}
          className={`px-3 py-1.5 no-underline ${
            units === option ? "bg-surface-2 text-ink" : "text-muted"
          }`}
        >
          {unitSystem(option).labels.temperature}
        </Link>
      ))}
    </div>
  );
}

export function LocationHeaderSkeleton() {
  return (
    <section className="border-t border-line pt-5 pb-7">
      <p role="status" className="sr-only">
        Loading location
      </p>
      <div aria-hidden="true" className="grid gap-3 motion-safe:animate-pulse">
        <div className="h-12 w-[min(420px,80%)] rounded-md bg-surface-2" />
        <div className="h-[18px] w-[min(560px,95%)] rounded-md bg-surface-2" />
      </div>
    </section>
  );
}
