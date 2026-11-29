import { cacheLife } from "next/cache";
import type { z } from "zod";
import { roundCoordinate } from "@/lib/location/parse";
import { getNwsClient, type NwsClient } from "./client";
import { lifetime } from "./lifetime";
import { alertsSchema } from "./schemas";

export type Alert = z.infer<
  typeof alertsSchema
>["features"][number]["properties"];

/** Alerts in effect at the point, in upstream order. */
export async function fetchAlerts(
  client: NwsClient,
  lat: number,
  lon: number,
): Promise<Alert[]> {
  const { features } = await client.get(
    `/alerts/active?point=${roundCoordinate(lat)},${roundCoordinate(lon)}`,
    alertsSchema,
  );
  return features.map((feature) => feature.properties);
}

async function cachedAlerts(lat: number, lon: number): Promise<Alert[]> {
  "use cache: remote";
  cacheLife(lifetime(60));
  return fetchAlerts(getNwsClient(), lat, lon);
}

/** Server-only. Cached for 60 seconds per rounded coordinate pair. */
export function getAlerts(lat: number, lon: number): Promise<Alert[]> {
  return cachedAlerts(roundCoordinate(lat), roundCoordinate(lon));
}
