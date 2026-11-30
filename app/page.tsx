import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  LocationHeader,
  LocationHeaderSkeleton,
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
import { placeHeading, shortenQuery } from "@/lib/location/display";
import { recentEntry } from "@/lib/location/recent";
import { firstQuery, resolveLocationOnce } from "@/lib/location/resolve";
import { locationMetadata, sharePlace } from "@/lib/location/share";
import { getPoint } from "@/lib/nws/points";
import { parseUnits } from "@/lib/units";

type SearchParams = PageProps<"/">["searchParams"];

// Per-location title and share card. A failed lookup falls back to the
// layout's metadata; the same error still reaches the boundary through
// `Dashboard`, which shares this lookup.
export async function generateMetadata({
  searchParams,
}: PageProps<"/">): Promise<Metadata> {
  const { q, units } = await searchParams;
  try {
    const heading = await sharePlace(firstQuery(q));
    if (heading === null) return {};
    return locationMetadata({
      heading,
      q: firstQuery(q) ?? "",
      units: parseUnits(units),
    });
  } catch (error) {
    unstable_rethrow(error);
    return {};
  }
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
  const { q, units: unitsParam } = await searchParams;
  const units = parseUnits(unitsParam);
  const location = await resolveLocationOnce(firstQuery(q));
  if (location.status === "empty") return <EmptyState units={units} />;
  if (location.status === "no-match") {
    return <NoMatch query={shortenQuery(q)} units={units} />;
  }

  const result = await getPoint(location.lat, location.lon);
  if (result.status === "outside-coverage") {
    return <OutsideCoverage heading={placeHeading(location, null)} units={units} />;
  }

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
      <RecordRecent
        {...recentEntry(firstQuery(q) ?? "", placeHeading(location, place))}
      />
      <LocationHeader
        location={location}
        point={result.point}
        now={now}
        units={units}
        q={firstQuery(q) ?? ""}
      />
      <Panel
        label="Active alerts"
        className="mb-10"
        errorTitle="Alerts didn't load"
        skeleton={<AlertsSkeleton />}
      >
        <Alerts lat={location.lat} lon={location.lon} timeZone={timeZone} />
      </Panel>
      {grid === null ? (
        // A marine point: NWS has alerts for it but no forecast grid.
        <section aria-labelledby="no-forecast-heading">
          <h2 id="no-forecast-heading" className="text-xl font-semibold">
            No forecast for this point
          </h2>
          <PanelNote>
            The National Weather Service has no land forecast here, which is
            usual for a point over open water. Search for a place on shore.
          </PanelNote>
        </section>
      ) : (
        <div className="dash">
          <Panel
            id="now"
            title="Now"
            className="p-now"
            errorTitle="Current conditions didn't load"
            skeleton={<CurrentConditionsSkeleton />}
          >
            <CurrentConditions grid={grid} timeZone={timeZone} units={units} />
          </Panel>
          <Panel
            id="days"
            title="Next 3 days"
            className="p-days"
            errorTitle="The 3-day forecast didn't load"
            skeleton={<Forecast3DaySkeleton />}
          >
            <Forecast3Day grid={grid} timeZone={timeZone} units={units} />
          </Panel>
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
          <Panel
            id="hourly"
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
