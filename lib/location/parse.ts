/** What the `?q=` value turned out to be. */
export type ParsedQuery =
  | { kind: "empty" }
  | { kind: "too-long" }
  | { kind: "coordinates"; lat: number; lon: number }
  | { kind: "zip"; value: string }
  | { kind: "text"; value: string };

export const MAX_QUERY_LENGTH = 200;

const COORDINATES = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/;
const ZIP = /^(\d{5})(?:-\d{4})?$/;

/**
 * NWS `/points` accepts at most 4 decimals (about 11 m) and redirects anything
 * longer, so every coordinate is rounded once, here.
 */
export function roundCoordinate(value: number): number {
  // `+ 0` turns -0 into 0, which would otherwise print as "-0" in a URL.
  return Number(value.toFixed(4)) + 0;
}

export function parseQuery(input: string | string[] | undefined): ParsedQuery {
  const raw = (Array.isArray(input) ? input[0] : input)?.trim() ?? "";
  if (raw === "") return { kind: "empty" };
  if (raw.length > MAX_QUERY_LENGTH) return { kind: "too-long" };

  const coordinates = COORDINATES.exec(raw);
  if (coordinates) {
    const lat = Number(coordinates[1]);
    const lon = Number(coordinates[2]);
    // An out-of-range pair falls through to the geocoder as text.
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      return {
        kind: "coordinates",
        lat: roundCoordinate(lat),
        lon: roundCoordinate(lon),
      };
    }
  }

  const zip = ZIP.exec(raw);
  if (zip) return { kind: "zip", value: zip[1] };

  // The value is the geocode cache key, so spellings that differ only in
  // case, spacing, or Unicode form must collapse to one string.
  const value = raw.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
  return { kind: "text", value };
}
