import { cacheLife } from "next/cache";
import type { z } from "zod";
import { getNwsClient, NwsError, type NwsClient } from "./client";
import { lifetime } from "./lifetime";
import { gridPath, type Grid } from "./points";
import { observationSchema, stationsSchema } from "./schemas";

export type Station = { id: string; name: string };

/** Measurements are SI, as sent; a missing reading has a null `value`. */
export type Observation = z.infer<typeof observationSchema>["properties"];

/** The current-conditions panel tries this many stations for a fresh reading. */
const STATION_LIMIT = 3;

/** Nearest first. */
export async function fetchStations(
  client: NwsClient,
  grid: Grid,
): Promise<Station[]> {
  const { features } = await client.get(
    `${gridPath(grid)}/stations?limit=${STATION_LIMIT}`,
    stationsSchema,
  );
  return features.map(({ properties }) => ({
    id: properties.stationIdentifier,
    name: properties.name,
  }));
}

/** Null when the station has no observation to report. */
export async function fetchLatestObservation(
  client: NwsClient,
  stationId: string,
): Promise<Observation | null> {
  try {
    const { properties } = await client.get(
      `/stations/${encodeURIComponent(stationId)}/observations/latest`,
      observationSchema,
    );
    return properties;
  } catch (error) {
    if (error instanceof NwsError && error.status === 404) return null;
    throw error;
  }
}

async function cachedStations(wfo: string, x: number, y: number) {
  "use cache: remote";
  cacheLife(lifetime(60 * 60 * 24));
  return fetchStations(getNwsClient(), { wfo, x, y });
}

/** Server-only. Cached for 1 day per grid cell. */
export function getStations({ wfo, x, y }: Grid): Promise<Station[]> {
  return cachedStations(wfo, x, y);
}

/** Server-only. Cached for 5 minutes per station. */
export async function getLatestObservation(
  stationId: string,
): Promise<Observation | null> {
  "use cache: remote";
  cacheLife(lifetime(60 * 5));
  return fetchLatestObservation(getNwsClient(), stationId);
}
