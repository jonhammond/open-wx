"use client";

import { LocateFixed, Search } from "lucide-react";
import Form from "next/form";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, useSyncExternalStore } from "react";
import { geolocationQuery, locationHref } from "@/lib/location/display";
import { MAX_QUERY_LENGTH } from "@/lib/location/parse";
import { parseUnits, type Units } from "@/lib/units";

type LocateState = "idle" | "locating" | "denied" | "unavailable";

const LOCATE_MESSAGE: Partial<Record<LocateState, string>> = {
  denied:
    "Location access is blocked for this site. Allow it in the browser, or type a place.",
  unavailable: "Your location could not be determined. Type a place instead.",
};

/**
 * A GET form to `/?q=`, so the URL is the only location state. The static
 * shell holds the form with an empty field; the request-time render fills in
 * the current `?q=` value.
 */
export function SearchForm() {
  return (
    <Suspense fallback={<SearchFields query="" units="us" />}>
      <SearchFieldsFromUrl />
    </Suspense>
  );
}

function SearchFieldsFromUrl() {
  const params = useSearchParams();
  return (
    <SearchFields
      query={params.get("q") ?? ""}
      units={parseUnits(params.get("units") ?? undefined)}
    />
  );
}

const subscribeToNothing = () => () => {};

function SearchFields({ query, units }: { query: string; units: Units }) {
  const router = useRouter();
  // False in the server render and until hydration. The location button needs
  // its click handler, so it stays disabled until then instead of ignoring
  // an early click.
  const hydrated = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  const [locate, setLocate] = useState<LocateState>("idle");

  function useMyLocation() {
    if (!("geolocation" in navigator)) {
      setLocate("unavailable");
      return;
    }
    setLocate("locating");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocate("idle");
        router.push(
          locationHref({
            q: geolocationQuery(coords.latitude, coords.longitude),
            units,
          }),
        );
      },
      (error) =>
        setLocate(
          error.code === error.PERMISSION_DENIED ? "denied" : "unavailable",
        ),
      { timeout: 10_000, maximumAge: 300_000 },
    );
  }

  const message = LOCATE_MESSAGE[locate];

  return (
    <Form
      action="/"
      role="search"
      className="flex flex-[1_1_420px] flex-wrap gap-2"
    >
      <label className="relative flex-[1_1_260px]">
        <span className="sr-only">Location</span>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted"
          strokeWidth={1.75}
        />
        <input
          // Remounts when the URL value changes, so a link navigation updates
          // the field.
          key={query}
          name="q"
          type="search"
          defaultValue={query}
          maxLength={MAX_QUERY_LENGTH}
          placeholder="City, ST, ZIP, address, or lat,lon"
          autoComplete="off"
          className="h-11 w-full rounded-lg border border-line bg-surface pr-3 pl-10 placeholder:text-muted"
        />
      </label>
      {units === "si" && <input type="hidden" name="units" value="si" />}
      <button type="submit" className="btn btn-primary">
        Search
      </button>
      <button
        type="button"
        className="btn"
        onClick={useMyLocation}
        disabled={!hydrated || locate === "locating"}
      >
        <LocateFixed aria-hidden="true" className="size-5" strokeWidth={1.75} />
        {locate === "locating" ? "Locating…" : "Use my location"}
      </button>
      {message && (
        <p role="alert" className="basis-full text-sm text-muted">
          {message}
        </p>
      )}
    </Form>
  );
}
