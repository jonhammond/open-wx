import { setTimeout as sleep } from "node:timers/promises";
import { unstable_cache } from "next/cache";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { roundCoordinate, type ParsedQuery } from "./parse";

export type Place = { lat: number; lon: number; name: string };

export type GeocodeQuery = Extract<ParsedQuery, { kind: "zip" | "text" }>;

export type GeocodeResult =
  | { status: "ok"; place: Place; alternatives: Place[] }
  | { status: "no-match" };

/** Swappable provider boundary; a failure throws, a miss returns `no-match`. */
export interface Geocoder {
  geocode(query: GeocodeQuery): Promise<GeocodeResult>;
}

/**
 * An upstream failure, as opposed to a miss. Messages never contain the query
 * or the response body, since a query can be a street address and errors are
 * logged.
 */
export class GeocodeError extends Error {
  override name = "GeocodeError";
}

export type NominatimOptions = {
  /** Sent as `User-Agent`. The NWS API key is never passed in here. */
  userAgent: string;
  timeoutMs?: number;
  /** Pause before the single retry; Nominatim allows 1 request per second. */
  retryDelayMs?: number;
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
    address: z.object({ country_code: z.string().optional() }).optional(),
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

/** One retry on 5xx or timeout; every other failure throws at once. */
async function fetchJson(
  url: URL,
  { userAgent, timeoutMs = 8000, retryDelayMs = 1000 }: NominatimOptions,
): Promise<unknown> {
  let failure = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0 && retryDelayMs > 0) await sleep(retryDelayMs);
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": userAgent, Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status >= 500) {
        failure = `status ${response.status}`;
        await response.body?.cancel();
        continue;
      }
      if (!response.ok) {
        throw new GeocodeError(
          `Nominatim responded with status ${response.status}`,
        );
      }
      // Inside the try: the timeout signal also covers reading the body.
      return await response.json();
    } catch (error) {
      if (error instanceof GeocodeError) throw error;
      const name = error instanceof Error ? error.name : "unknown error";
      if (name === "TimeoutError") {
        failure = "timeout";
        continue;
      }
      if (name === "SyntaxError") {
        // No `cause`: a JSON parse error quotes the body.
        throw new GeocodeError("Nominatim response was not JSON");
      }
      throw new GeocodeError(`Nominatim request failed: ${name}`, {
        cause: error,
      });
    }
  }
  throw new GeocodeError(`Nominatim request failed after a retry: ${failure}`);
}

export function createNominatimGeocoder(options: NominatimOptions): Geocoder {
  return {
    async geocode(query) {
      const parsed = hitsSchema.safeParse(
        await fetchJson(searchUrl(query), options),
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
        place: {
          lat: roundCoordinate(hit.lat),
          lon: roundCoordinate(hit.lon),
          name: hit.display_name,
        },
      }));
      // Covered hits first; upstream order is kept within each group.
      const [place, ...alternatives] = [
        ...hits.filter((hit) => hit.covered),
        ...hits.filter((hit) => !hit.covered),
      ].map((hit) => hit.place);

      if (!place) return { status: "no-match" };
      return { status: "ok", place, alternatives };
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

let defaultGeocoder: Geocoder | undefined;

/** Server-only. The cached Nominatim geocoder, identified by `NWS_USER_AGENT`. */
export function getGeocoder(): Geocoder {
  defaultGeocoder ??= withGeocodeCache(
    createNominatimGeocoder({ userAgent: getEnv().NWS_USER_AGENT }),
  );
  return defaultGeocoder;
}
