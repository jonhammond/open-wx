import type { Units } from "@/lib/units";

/** `+ 0` turns -0 into 0, which would otherwise print as "-0". */
const round = (value: number, decimals: number) =>
  Number(value.toFixed(decimals)) + 0;

/**
 * The `?q=` value for a browser position. 3 decimals (about 100 m), since the
 * value lands in the URL, browser history, and logs.
 */
export function geolocationQuery(latitude: number, longitude: number): string {
  return `${round(latitude, 3)},${round(longitude, 3)}`;
}

/** The `?q=` value for a known coordinate pair. */
export function coordinateQuery(lat: number, lon: number): string {
  return `${lat},${lon}`;
}

export function coordinateLabel(lat: number, lon: number): string {
  return `${lat}, ${lon}`;
}

export type PlaceHeading = { title: string; detail: string | null };

/**
 * The location header text. A geocoded query uses the geocoder's display name,
 * split at its first comma. Coordinate input has no name, so it uses the
 * nearest city from `/points`, or the coordinates when that is missing too.
 */
export function placeHeading(
  location: { name: string | null; lat: number; lon: number },
  place: { city: string; state: string } | null,
): PlaceHeading {
  if (location.name !== null) {
    const [title, ...rest] = location.name.split(", ");
    return { title, detail: rest.length > 0 ? rest.join(", ") : null };
  }
  if (place) return { title: `${place.city}, ${place.state}`, detail: null };
  return {
    title: coordinateLabel(location.lat, location.lon),
    detail: null,
  };
}

const MAX_SHOWN_QUERY = 80;

/** The `?q=` value as echoed back in a message: one line, bounded length. */
export function shortenQuery(q: string | string[] | undefined): string {
  const text = ((Array.isArray(q) ? q[0] : q) ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > MAX_SHOWN_QUERY
    ? `${text.slice(0, MAX_SHOWN_QUERY)}…`
    : text;
}

/**
 * The page URL for a location. `units: "us"` is the default and is omitted;
 * `vs` is an optional second location, omitted when empty.
 */
export function locationHref({
  q,
  units = "us",
  vs,
}: {
  q: string;
  units?: Units;
  vs?: string;
}): string {
  let href = `/?q=${encodeURIComponent(q)}`;
  if (units === "si") href += "&units=si";
  if (vs) href += `&vs=${encodeURIComponent(vs)}`;
  return href;
}
