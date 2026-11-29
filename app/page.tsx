import { Suspense } from "react";
import {
  LocationHeader,
  LocationHeaderSkeleton,
} from "@/components/location-header";
import { QueryBoundary } from "@/components/query-boundary";
import { EmptyState, NoMatch, OutsideCoverage } from "@/components/states";
import { placeHeading, shortenQuery } from "@/lib/location/display";
import { resolveLocation } from "@/lib/location/resolve";
import { getPoint } from "@/lib/nws/points";

type SearchParams = PageProps<"/">["searchParams"];

// The shell (header, search form, footer, skeleton) is static. Everything
// that depends on `?q=` renders at request time inside the boundary.
export default function Home({ searchParams }: PageProps<"/">) {
  const skeleton = <LocationHeaderSkeleton />;
  return (
    <main>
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
  const { q } = await searchParams;
  const location = await resolveLocation(q);
  if (location.status === "empty") return <EmptyState />;
  if (location.status === "no-match") {
    return <NoMatch query={shortenQuery(q)} />;
  }

  const result = await getPoint(location.lat, location.lon);
  if (result.status === "outside-coverage") {
    return <OutsideCoverage heading={placeHeading(location, null)} />;
  }
  return <LocationHeader location={location} point={result.point} />;
}
