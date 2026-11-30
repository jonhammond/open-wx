import Link from "next/link";
import type { ReactNode } from "react";
import { RecentLocations } from "@/components/recent-locations.client";
import { locationHref, type PlaceHeading } from "@/lib/location/display";
import type { Units } from "@/lib/units";

const EXAMPLES = [
  ["City", "Buffalo, NY"],
  ["ZIP code", "80202"],
  ["Address", "1600 Pennsylvania Ave NW, Washington, DC"],
  ["Coordinates", "61.2181, -149.9003"],
  ["Territory", "San Juan, PR"],
] as const;

function State({
  title,
  units,
  recent = false,
  children,
}: {
  title: string;
  units: Units;
  recent?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <section className="max-w-[46rem] border-t border-line pt-10 pb-2">
        <h1 className="text-[clamp(1.75rem,4vw,2.75rem)] leading-[1.1] font-bold tracking-[-0.015em] text-balance">
          {title}
        </h1>
        <div className="mt-4 grid max-w-[60ch] gap-2 text-[1.0625rem]">
          {children}
        </div>
      </section>
      <section className="mt-8 max-w-[46rem]" aria-labelledby="examples">
        <h2 id="examples" className="mb-1 text-sm font-semibold text-muted">
          Try one of these
        </h2>
        <ul>
          {EXAMPLES.map(([kind, query]) => (
            <li
              key={kind}
              className="grid grid-cols-[7.5rem_1fr] gap-3 border-b border-line py-3"
            >
              <span className="text-muted">{kind}</span>
              {/* No prefetch: each of these costs upstream calls when loaded. */}
              <Link href={locationHref({ q: query, units })} prefetch={false}>
                {query}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {recent && <RecentLocations units={units} />}
    </>
  );
}

export function EmptyState({ units }: { units: Units }) {
  return (
    <State
      title="Radar, alerts, and a 3-day forecast for any US location"
      units={units}
      recent
    >
      <p>
        Search by city, ZIP code, street address, or coordinates, or use your
        current location.
      </p>
    </State>
  );
}

export function NoMatch({
  query,
  units,
}: {
  query: string;
  units: Units;
}) {
  return (
    <State title={`No place matches “${query}”`} units={units} recent>
      <p>
        Check the spelling, or search by ZIP code or by coordinates such as
        42.8864, -78.8784.
      </p>
    </State>
  );
}

export function OutsideCoverage({
  heading,
  units,
}: {
  heading: PlaceHeading;
  units: Units;
}) {
  return (
    <State
      title={`${heading.title} is outside the forecast area`}
      units={units}
    >
      {heading.detail && <p className="text-muted">{heading.detail}</p>}
      <p>
        open-wx uses National Weather Service data, which covers the United
        States and its territories. Search for a US location to see its weather.
      </p>
    </State>
  );
}
