import { cacheLife } from "next/cache";
import { roundCoordinate } from "@/lib/location/parse";
import { getNwsClient, NwsError, type NwsClient } from "./client";
import { lifetime } from "./lifetime";
import { pointSchema } from "./schemas";

/** A forecast grid cell: office code plus x,y. */
export type Grid = { wfo: string; x: number; y: number };

export const gridPath = ({ wfo, x, y }: Grid) =>
  `/gridpoints/${encodeURIComponent(wfo)}/${x},${y}`;

export type Point = {
  /** Null for a marine point, which has no forecast or stations. */
  grid: Grid | null;
  /** IANA zone; every time shown for the location is formatted in it. */
  timeZone: string;
  radarStation: string | null;
  /** Nearest city, for input that skipped the geocoder. */
  place: { city: string; state: string } | null;
};

export type PointResult =
  | { status: "ok"; point: Point }
  | { status: "outside-coverage" };

export async function fetchPoint(
  client: NwsClient,
  lat: number,
  lon: number,
): Promise<PointResult> {
  try {
    const { properties } = await client.get(
      `/points/${roundCoordinate(lat)},${roundCoordinate(lon)}`,
      pointSchema,
    );
    const { gridId, gridX, gridY } = properties;
    return {
      status: "ok",
      point: {
        grid:
          gridId !== null && gridX !== null && gridY !== null
            ? { wfo: gridId, x: gridX, y: gridY }
            : null,
        timeZone: properties.timeZone,
        radarStation: properties.radarStation,
        place: properties.relativeLocation?.properties ?? null,
      },
    };
  } catch (error) {
    // NWS covers the US and its territories; anywhere else is a 404.
    if (error instanceof NwsError && error.status === 404) {
      return { status: "outside-coverage" };
    }
    throw error;
  }
}

async function cachedPoint(lat: number, lon: number): Promise<PointResult> {
  "use cache: remote";
  cacheLife(lifetime(60 * 60 * 24));
  return fetchPoint(getNwsClient(), lat, lon);
}

/** Server-only. Cached for 1 day per rounded coordinate pair. */
export function getPoint(lat: number, lon: number): Promise<PointResult> {
  return cachedPoint(roundCoordinate(lat), roundCoordinate(lon));
}
