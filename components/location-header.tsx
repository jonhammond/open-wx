import Link from "next/link";
import {
  coordinateLabel,
  coordinateQuery,
  placeHeading,
  queryHref,
} from "@/lib/location/display";
import type { ResolvedLocation } from "@/lib/location/resolve";
import type { Point } from "@/lib/nws/points";
import { zoneAbbreviation } from "@/lib/time";

export function LocationHeader({
  location,
  point,
  now,
}: {
  location: Extract<ResolvedLocation, { status: "ok" }>;
  point: Point;
  /** Epoch milliseconds; decides between the zone's standard and daylight names. */
  now: number;
}) {
  const { title, detail } = placeHeading(location, point.place);
  return (
    <section className="border-t border-line pt-5 pb-7">
      <h1 className="text-[clamp(1.9rem,4.6vw,3.25rem)] leading-[1.05] font-bold tracking-[-0.015em] text-balance">
        {title}
      </h1>
      <p className="mt-3 flex flex-wrap gap-x-7 gap-y-1 text-[0.9375rem] text-muted">
        {detail && <span>{detail}</span>}
        <span>{coordinateLabel(location.lat, location.lon)}</span>
        <span>
          Times shown in location time ({zoneAbbreviation(point.timeZone, now)})
        </span>
      </p>
      {location.alternatives.length > 0 && (
        <div className="mt-2 text-[0.9375rem] text-muted">
          <h2 className="inline">Did you mean</h2>
          <ul className="inline">
            {location.alternatives.map((place) => (
              <li key={`${place.lat},${place.lon}`} className="ml-3 inline">
                {/* Coordinates, not the name: the link then skips the geocoder
                    and cannot resolve to a different place. */}
                <Link
                  href={queryHref(coordinateQuery(place.lat, place.lon))}
                  prefetch={false}
                >
                  {place.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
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
