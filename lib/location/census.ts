import { z } from "zod";
import { fetchJson, GeocodeError, type FetchJsonOptions } from "./fetch-json";
import type { Geocoder, GeocodeQuery } from "./geocode";
import { roundCoordinate } from "./parse";

const SEARCH_URL =
  "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";

const responseSchema = z.object({
  result: z.object({
    addressMatches: z.array(
      z.object({
        matchedAddress: z.string().min(1),
        coordinates: z.object({
          x: z.number().min(-180).max(180),
          y: z.number().min(-90).max(90),
        }),
      }),
    ),
  }),
});

const DIRECTIONALS = new Set(["N", "S", "E", "W", "NE", "NW", "SE", "SW"]);

/** Census upper-cases everything: "1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500". */
export function titleCaseAddress(address: string): string {
  return address
    .split(", ")
    .map((part, index) =>
      // A two-letter segment after the street is the state code.
      index > 0 && /^[A-Z]{2}$/.test(part)
        ? part
        : part
            .split(" ")
            .map((word) =>
              DIRECTIONALS.has(word)
                ? word
                : word
                    .toLowerCase()
                    // Each half of a hyphenated name: "Winston-Salem".
                    .replace(/(^|-)[a-z]/g, (start) => start.toUpperCase()),
            )
            .join(" "),
    )
    .join(", ");
}

export function createCensusGeocoder(options: FetchJsonOptions): Geocoder {
  return {
    async geocode(query: GeocodeQuery) {
      const url = new URL(SEARCH_URL);
      url.searchParams.set("address", query.value);
      url.searchParams.set("benchmark", "Public_AR_Current");
      url.searchParams.set("format", "json");

      const parsed = responseSchema.safeParse(
        await fetchJson(url, options, "Census geocoder"),
      );
      if (!parsed.success) {
        const paths = parsed.error.issues.map((issue) => issue.path.join("."));
        throw new GeocodeError(
          `Census geocoder response did not match the schema at: ${[...new Set(paths)].join(", ") || "(root)"}`,
        );
      }
      const [first] = parsed.data.result.addressMatches;
      if (!first) return { status: "no-match" };
      return {
        status: "ok",
        place: {
          lat: roundCoordinate(first.coordinates.y),
          lon: roundCoordinate(first.coordinates.x),
          name: titleCaseAddress(first.matchedAddress),
        },
        alternatives: [],
      };
    },
  };
}
