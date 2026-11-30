import type { Observation, Station } from "@/lib/nws/observations";
import { fahrenheit } from "@/lib/units";

/** A reading older than this is not "now". */
const MAX_AGE_MS = 90 * 60 * 1000;

/** Stations to ask before falling back to the forecast. */
const MAX_STATIONS = 3;

/** True for a reading with a temperature that is under 90 minutes old. */
export function isUsable(
  observation: Observation | null,
  now: number,
): observation is Observation {
  if (!observation || fahrenheit(observation.temperature) === null) {
    return false;
  }
  return now - Date.parse(observation.timestamp) < MAX_AGE_MS;
}

/**
 * The first usable reading among the nearest stations, asked one at a time so
 * the usual case costs one upstream call. Null when none of the first 3 has
 * one. An upstream failure is not caught here.
 */
export async function pickObservation(
  stations: Station[],
  latest: (stationId: string) => Promise<Observation | null>,
  now: () => number,
): Promise<{ station: Station; observation: Observation } | null> {
  for (const station of stations.slice(0, MAX_STATIONS)) {
    const observation = await latest(station.id);
    if (isUsable(observation, now())) return { station, observation };
  }
  return null;
}

/**
 * Wind chill or heat index in °F, when the station reports one and it differs
 * from the air temperature by a whole degree or more.
 */
export function feelsLike(observation: Observation): number | null {
  const air = fahrenheit(observation.temperature);
  const felt =
    fahrenheit(observation.windChill) ?? fahrenheit(observation.heatIndex);
  if (air === null || felt === null) return null;
  return Math.round(felt) === Math.round(air) ? null : felt;
}
