import { getGeocoder, type Geocoder, type Place } from "./geocode";
import { parseQuery } from "./parse";

export type ResolvedLocation =
  | { status: "empty" }
  | { status: "no-match" }
  | {
      status: "ok";
      lat: number;
      lon: number;
      /** `null` for coordinate input; the header then uses `/points` `relativeLocation`. */
      name: string | null;
      alternatives: Place[];
    };

/**
 * Turns the `?q=` value into coordinates. Coordinate input never reaches the
 * geocoder. Expected outcomes are returned; a geocoder failure throws.
 */
export async function resolveLocation(
  q: string | string[] | undefined,
  geocoder?: Geocoder,
): Promise<ResolvedLocation> {
  const query = parseQuery(q);
  switch (query.kind) {
    case "empty":
      return { status: "empty" };
    case "too-long":
      return { status: "no-match" };
    case "coordinates":
      return {
        status: "ok",
        lat: query.lat,
        lon: query.lon,
        name: null,
        alternatives: [],
      };
    case "zip":
    case "text": {
      const result = await (geocoder ?? getGeocoder()).geocode(query);
      if (result.status === "no-match") return result;
      return {
        status: "ok",
        ...result.place,
        alternatives: result.alternatives,
      };
    }
  }
}
