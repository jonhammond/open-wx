import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ColumnErrorBoundary } from "@/components/error-boundary";
import {
  LocationHeader,
  LocationHeaderSkeleton,
  UnitsToggle,
  type Compare,
} from "@/components/location-header";
import { Panel, PanelNote } from "@/components/panel";
import { Alerts, AlertsSkeleton } from "@/components/panels/alerts";
import {
  CurrentConditions,
  CurrentConditionsSkeleton,
} from "@/components/panels/current-conditions";
import {
  Forecast3Day,
  Forecast3DaySkeleton,
} from "@/components/panels/forecast-3day";
import {
  HourlyChart,
  HourlyChartSkeleton,
} from "@/components/panels/hourly-chart";
import { Radar, RadarSkeleton } from "@/components/panels/radar";
import { RecordRecent } from "@/components/recent-locations.client";
import { QueryBoundary } from "@/components/query-boundary";
import { EmptyState, NoMatch, OutsideCoverage } from "@/components/states";
import {
  locationHref,
  placeHeading,
  shortenQuery,
} from "@/lib/location/display";
import { recentEntry } from "@/lib/location/recent";
import { compareQueries } from "@/lib/location/compare";
import { resolveLocationOnce } from "@/lib/location/resolve";
import {
  comparisonMetadata,
  locationMetadata,
  sharePlace,
} from "@/lib/location/share";
import { getPoint } from "@/lib/nws/points";
import { parseUnits, type Units } from "@/lib/units";

type SearchParams = PageProps<"/">["searchParams"];

// Per-location title and share card. A failed lookup falls back to the
// layout's metadata; the same error still reaches the boundary through
// `Dashboard`, which shares this lookup.
export async function generateMetadata({
  searchParams,
}: PageProps<"/">): Promise<Metadata> {
  const { q: rawQ, vs: rawVs, units: rawUnits } = await searchParams;
  const { q, vs } = compareQueries(rawQ, rawVs);
  const units = parseUnits(rawUnits);
  let heading;
  try {
    heading = await sharePlace(q);
    if (heading === null) return {};
  } catch (error) {
    unstable_rethrow(error);
    return {};
  }
  if (vs !== null) {
    try {
      const other = await sharePlace(vs);
      if (other !== null) {
        return comparisonMetadata({
          a: heading,
          b: other,
          q: q ?? "",
          vs,
          units,
        });
      }
    } catch (error) {
      unstable_rethrow(error);
    }
  }
  return locationMetadata({ heading, q: q ?? "", units });
}

// The shell (header, search form, footer, skeleton) is static. Everything
// that depends on `?q=` renders at request time inside the boundary.
export default function Home({ searchParams }: PageProps<"/">) {
  const skeleton = <LocationHeaderSkeleton />;
  return (
    <main id="main">
      <Suspense fallback={skeleton}>
        <QueryBoundary
          fallback={skeleton}
          errorTitle="This location could not be loaded"
        >
          <Dashboard searchParams={searchParams} />
        </QueryBoundary>
      </Suspense>
    </main>
  );
}

// Expected outcomes are values and each renders its own state. A geocoder or
// NWS failure throws into the boundary above.
async function Dashboard({ searchParams }: { searchParams: SearchParams }) {
  const { q: rawQ, vs: rawVs, units: unitsParam } = await searchParams;
  const units = parseUnits(unitsParam);
  const { q, vs } = compareQueries(rawQ, rawVs);
  if (vs === null) return <LocationDashboard q={q} units={units} />;

  const columns = [
    { column: "a", label: "First location", q: q ?? "", other: vs },
    { column: "b", label: "Second location", q: vs, other: q ?? "" },
  ] as const;
  return (
    <>
      <h1 className="sr-only">
        Comparing {shortenQuery(q)} and {shortenQuery(vs)}
      </h1>
      <UnitsToggle q={q ?? ""} vs={vs} units={units} />
      <div className="compare">
        {columns.map((col) => (
          <section
            key={col.column}
            className="compare-col"
            aria-label={col.label}
          >
            <ColumnErrorBoundary
              title="This location could not be loaded"
              removeHref={locationHref({ q: col.other, units })}
            >
              <Suspense fallback={<LocationHeaderSkeleton />}>
                <LocationDashboard
                  q={col.q}
                  units={units}
                  compare={{ column: col.column, other: col.other }}
                />
              </Suspense>
            </ColumnErrorBoundary>
          </section>
        ))}
      </div>
    </>
  );
}

async function LocationDashboard({
  q,
  units,
  compare,
}: {
  q: string | undefined;
  units: Units;
  compare?: Compare;
}) {
  const location = await resolveLocationOnce(q);
  if (location.status === "empty") return <EmptyState units={units} />;
  if (location.status === "no-match") {
    return <NoMatch query={shortenQuery(q)} units={units} compare={compare} />;
  }

  const result = await getPoint(location.lat, location.lon);
  if (result.status === "outside-coverage") {
    return (
      <OutsideCoverage
        heading={placeHeading(location, null)}
        units={units}
        compare={compare}
      />
    );
  }
  const prefix = compare ? `${compare.column}-` : "";
  const headingLevel = compare ? 3 : 2;

  // Each panel fetches its own data and streams when that data arrives, so a
  // slow or failed upstream call holds back or replaces one panel only.
  const { grid, timeZone, radarStation, place } = result.point;
  // The clock is a per-request value: `connection()` keeps it out of any
  // prerender, and a server component renders once, so it is read once.
  await connection();
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  return (
    <>
      <RecordRecent {...recentEntry(q ?? "", placeHeading(location, place))} />
      <LocationHeader
        location={location}
        point={result.point}
        now={now}
        units={units}
        q={q ?? ""}
        compare={compare}
      />
      <Panel
        label="Active alerts"
        className="mb-10"
        headingLevel={headingLevel}
        errorTitle="Alerts didn't load"
        skeleton={<AlertsSkeleton />}
      >
        <Alerts lat={location.lat} lon={location.lon} timeZone={timeZone} />
      </Panel>
      {grid === null ? (
        // A marine point: NWS has alerts for it but no forecast grid.
        <section aria-labelledby={`${prefix}no-forecast-heading`}>
          <NoForecastHeading
            id={`${prefix}no-forecast-heading`}
            level={headingLevel}
          />
          <PanelNote>
            The National Weather Service has no land forecast here, which is
            usual for a point over open water. Search for a place on shore.
          </PanelNote>
        </section>
      ) : (
        <div className="dash">
          <Panel
            id={`${prefix}now`}
            headingLevel={headingLevel}
            title="Now"
            className="p-now"
            errorTitle="Current conditions didn't load"
            skeleton={<CurrentConditionsSkeleton />}
          >
            <CurrentConditions grid={grid} timeZone={timeZone} units={units} />
          </Panel>
          <Panel
            id={`${prefix}days`}
            headingLevel={headingLevel}
            title="Next 3 days"
            className="p-days"
            errorTitle="The 3-day forecast didn't load"
            skeleton={<Forecast3DaySkeleton />}
          >
            <Forecast3Day grid={grid} timeZone={timeZone} units={units} />
          </Panel>
          {!compare && (
            <Panel
              id="radar"
              title="Radar"
              className="p-radar"
              errorTitle="The radar didn't load"
              skeleton={<RadarSkeleton />}
            >
              <Radar
                lat={location.lat}
                lon={location.lon}
                timeZone={timeZone}
                radarStation={radarStation}
                place={placeHeading(location, place).title}
              />
            </Panel>
          )}
          <Panel
            id={`${prefix}hourly`}
            headingLevel={headingLevel}
            title="Next 72 hours"
            className="p-hourly"
            errorTitle="The hourly forecast didn't load"
            skeleton={<HourlyChartSkeleton />}
          >
            <HourlyChart grid={grid} timeZone={timeZone} units={units} />
          </Panel>
        </div>
      )}
    </>
  );
}

function NoForecastHeading({ id, level }: { id: string; level: 2 | 3 }) {
  const Heading = level === 3 ? "h3" : "h2";
  return (
    <Heading id={id} className="text-xl font-semibold">
      No forecast for this point
    </Heading>
  );
}
