import Link from "next/link";
import type { ReactNode } from "react";
import { RemoveLink, type Compare } from "@/components/location-header";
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

/** The state inside a compare column: no examples, recents, or `h1`. */
function CompactState({
  title,
  compare,
  units,
  children,
}: {
  title: string;
  compare: Compare;
  units: Units;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-line pt-5 pb-7">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[clamp(1.25rem,2.2vw,1.75rem)] leading-[1.15] font-bold text-balance">
          {title}
        </h2>
        <RemoveLink title={title} other={compare.other} units={units} />
      </div>
      <div className="mt-3 grid gap-2">{children}</div>
    </section>
  );
}

const NO_MATCH_HELP = (
  <p>
    Check the spelling, or search by ZIP code or by coordinates such as 42.8864,
    -78.8784.
  </p>
);

const OUTSIDE_HELP = (
  <p>
    open-wx uses National Weather Service data, which covers the United States
    and its territories. Search for a US location to see its weather.
  </p>
);

export function NoMatch({
  query,
  units,
  compare,
}: {
  query: string;
  units: Units;
  compare?: Compare;
}) {
  const title = `No place matches “${query}”`;
  if (compare) {
    return (
      <CompactState title={title} compare={compare} units={units}>
        {NO_MATCH_HELP}
      </CompactState>
    );
  }
  return (
    <State title={title} units={units} recent>
      {NO_MATCH_HELP}
    </State>
  );
}

export function OutsideCoverage({
  heading,
  units,
  compare,
}: {
  heading: PlaceHeading;
  units: Units;
  compare?: Compare;
}) {
  const title = `${heading.title} is outside the forecast area`;
  const body = (
    <>
      {heading.detail && <p className="text-muted">{heading.detail}</p>}
      {OUTSIDE_HELP}
    </>
  );
  if (compare) {
    return (
      <CompactState title={title} compare={compare} units={units}>
        {body}
      </CompactState>
    );
  }
  return (
    <State title={title} units={units}>
      {body}
    </State>
  );
}
