import { unstable_cache } from "next/cache";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import {
  fetchJson,
  GeocodeError,
  type FetchJsonOptions,
  type Schedule,
} from "./fetch-json";
import { createCensusGeocoder } from "./census";
import { roundCoordinate, type ParsedQuery } from "./parse";

export { GeocodeError };

export type Place = { lat: number; lon: number; name: string };

export type GeocodeQuery = Extract<ParsedQuery, { kind: "zip" | "text" }>;

export type GeocodeResult =
  | {
      status: "ok";
      place: Place;
      alternatives: Place[];
      /**
       * The query named a house number and the place, inside NWS coverage, has
       * none: usually the street alone. A street-address provider may do better.
       */
      approximate?: true;
    }
  | { status: "no-match" };

/** Swappable provider boundary; a failure throws, a miss returns `no-match`. */
export interface Geocoder {
  geocode(query: GeocodeQuery): Promise<GeocodeResult>;
}

export type NominatimOptions = Omit<FetchJsonOptions, "schedule"> & {
  /** Minimum gap between request starts; Nominatim allows 1 request per second. */
  spacingMs?: number;
};

const SEARCH_URL = "https://nominatim.openstreetmap.org/search";

/** ISO country codes NWS covers: the US and its territories. */
const COVERED = ["us", "pr", "gu", "vi", "as", "mp"];

const GEOCODE_CACHE_SECONDS = 60 * 60 * 24 * 30;

const coordinate = (limit: number) =>
  z
    .string()
    .trim()
    .min(1)
    .transform(Number)
    .pipe(z.number().min(-limit).max(limit));

const hitsSchema = z.array(
  z.object({
    lat: coordinate(90),
    lon: coordinate(180),
    display_name: z.string().min(1),
    address: z
      .object({
        country_code: z.string().optional(),
        house_number: z.string().optional(),
      })
      .optional(),
  }),
);

function searchUrl(query: GeocodeQuery): URL {
  const url = new URL(SEARCH_URL);
  if (query.kind === "zip") {
    // A bare ZIP in free-form search also matches postcodes abroad.
    url.searchParams.set("postalcode", query.value);
    url.searchParams.set("countrycodes", COVERED.join(","));
  } else {
    url.searchParams.set("q", query.value);
  }
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", "5");
  url.searchParams.set("accept-language", "en");
  return url;
}

/**
 * Sends requests one at a time, each starting at least `spacingMs` after the
 * previous start. An idle queue adds no delay; a rejection does not block it.
 */
function createSerialQueue(spacingMs: number): Schedule {
  let tail: Promise<unknown> = Promise.resolve();
  let lastStart = -Infinity;
  return (send) => {
    const run = async () => {
      const wait = lastStart + spacingMs - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      lastStart = Date.now();
      return send();
    };
    const result = tail.then(run, run);
    tail = result.catch(() => undefined);
    return result;
  };
}

/**
 * Nominatim lists a house number as its own part: "731, Lexington Avenue".
 * Only the hit's `house_number` is joined to the next part, since a leading
 * ZIP looks the same.
 */
function joinHouseNumber(name: string, houseNumber: string | undefined) {
  if (!houseNumber) return name;
  const parts = name.split(", ");
  const at = parts.indexOf(houseNumber);
  if (at === -1 || at === parts.length - 1) return name;
  parts.splice(at, 2, `${houseNumber} ${parts[at + 1]}`);
  return parts.join(", ");
}

export function createNominatimGeocoder({
  spacingMs = 1000,
  ...options
}: NominatimOptions): Geocoder {
  // Each request goes through the queue, so a retry is spaced from the other
  // lookups on this instance as well as from its own first attempt.
  const fetchOptions = { ...options, schedule: createSerialQueue(spacingMs) };
  return {
    async geocode(query) {
      const parsed = hitsSchema.safeParse(
        await fetchJson(searchUrl(query), fetchOptions, "Nominatim"),
      );
      if (!parsed.success) {
        const paths = parsed.error.issues.map((issue) => issue.path.join("."));
        throw new GeocodeError(
          `Nominatim response did not match the schema at: ${[...new Set(paths)].join(", ") || "(root)"}`,
        );
      }

      // Nominatim can return one place several times (node, way, relation).
      const unique = parsed.data.filter(
        (hit, index, all) =>
          all.findIndex((other) => other.display_name === hit.display_name) ===
          index,
      );
      const hits = unique.map((hit) => ({
        covered: COVERED.includes(
          hit.address?.country_code?.toLowerCase() ?? "",
        ),
        hasHouseNumber: Boolean(hit.address?.house_number),
        place: {
          lat: roundCoordinate(hit.lat),
          lon: roundCoordinate(hit.lon),
          name: joinHouseNumber(hit.display_name, hit.address?.house_number),
        },
      }));
      // Covered hits first; upstream order is kept within each group.
      const [top, ...rest] = [
        ...hits.filter((hit) => hit.covered),
        ...hits.filter((hit) => !hit.covered),
      ];

      if (!top) return { status: "no-match" };
      const approximate =
        isStreetAddress(query) && top.covered && !top.hasHouseNumber;
      return {
        status: "ok",
        place: top.place,
        alternatives: rest.map((hit) => hit.place),
        ...(approximate ? { approximate } : {}),
      };
    },
  };
}

/**
 * Stores results for 30 days in `unstable_cache`, which outlives deploys
 * (`'use cache: remote'` does not). The wrapped call covers fetch plus schema
 * parse, so only a validated result is stored, a genuine empty one included; a
 * call that throws stores nothing.
 */
export function withGeocodeCache(geocoder: Geocoder): Geocoder {
  const cached = unstable_cache(
    (kind: GeocodeQuery["kind"], value: string) =>
      geocoder.geocode({ kind, value }),
    ["geocode"],
    { revalidate: GEOCODE_CACHE_SECONDS },
  );
  return { geocode: (query) => cached(query.kind, query.value) };
}

/** Text queries that start with a house number: "1600 Pennsylvania Ave ...". */
export function isStreetAddress(query: GeocodeQuery): boolean {
  return query.kind === "text" && /^\d+\s+\S/.test(query.value.trim());
}

/**
 * Asks `fallback`, for eligible queries only, when `primary` finds nothing,
 * throws, or returns an approximate place.
 *
 * - Approximate place: the fallback's match replaces it; if the fallback
 *   misses or throws, the place stands, since `primary` did confirm it.
 * - Miss or throw: a miss that was not confirmed (a throw on either side) is
 *   rethrown, so the cache wrapper does not store it.
 */
export function withFallback(
  primary: Geocoder,
  fallback: Geocoder,
  eligible: (query: GeocodeQuery) => boolean,
): Geocoder {
  const tryFallback = (query: GeocodeQuery) =>
    fallback.geocode(query).catch(() => undefined);
  return {
    async geocode(query) {
      if (!eligible(query)) return primary.geocode(query);

      let found: GeocodeResult;
      try {
        found = await primary.geocode(query);
      } catch (primaryError) {
        const rescued = await tryFallback(query);
        if (rescued?.status === "ok") return rescued;
        throw primaryError;
      }
      if (found.status === "no-match") return fallback.geocode(query);
      if (!found.approximate) return found;

      const refined = await tryFallback(query);
      return refined?.status === "ok" ? refined : found;
    },
  };
}

let defaultGeocoder: Geocoder | undefined;

/**
 * Server-only. The cached Nominatim geocoder with a Census fallback for
 * street addresses, both identified by `NWS_USER_AGENT`.
 */
export function getGeocoder(): Geocoder {
  const userAgent = getEnv().NWS_USER_AGENT;
  defaultGeocoder ??= withGeocodeCache(
    withFallback(
      createNominatimGeocoder({ userAgent }),
      createCensusGeocoder({ userAgent }),
      isStreetAddress,
    ),
  );
  return defaultGeocoder;
}
