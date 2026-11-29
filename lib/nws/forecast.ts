import { cacheLife } from "next/cache";
import { getNwsClient, type NwsClient } from "./client";
import { lifetime } from "./lifetime";
import { gridPath, type Grid } from "./points";
import {
  forecastSchema,
  hourlyForecastSchema,
  type ForecastPeriod,
  type HourlyPeriod,
} from "./schemas";

export type Forecast = { updateTime: string; periods: ForecastPeriod[] };
export type HourlyForecast = { updateTime: string; periods: HourlyPeriod[] };

/** The hourly chart's span; upstream sends about 156 periods. */
const HOURLY_PERIODS = 72;

const FORECAST_SECONDS = 60 * 30;

export async function fetchForecast(
  client: NwsClient,
  grid: Grid,
): Promise<Forecast> {
  const { properties } = await client.get(
    `${gridPath(grid)}/forecast`,
    forecastSchema,
  );
  return properties;
}

export async function fetchHourlyForecast(
  client: NwsClient,
  grid: Grid,
): Promise<HourlyForecast> {
  const { properties } = await client.get(
    `${gridPath(grid)}/forecast/hourly`,
    hourlyForecastSchema,
  );
  return {
    updateTime: properties.updateTime,
    periods: properties.periods.slice(0, HOURLY_PERIODS),
  };
}

// The cached functions take primitives so the key is exactly office + x,y.
async function cachedForecast(wfo: string, x: number, y: number) {
  "use cache: remote";
  cacheLife(lifetime(FORECAST_SECONDS));
  return fetchForecast(getNwsClient(), { wfo, x, y });
}

async function cachedHourlyForecast(wfo: string, x: number, y: number) {
  "use cache: remote";
  cacheLife(lifetime(FORECAST_SECONDS));
  return fetchHourlyForecast(getNwsClient(), { wfo, x, y });
}

/** Server-only. 12 h periods, cached for 30 minutes per grid cell. */
export function getForecast({ wfo, x, y }: Grid): Promise<Forecast> {
  return cachedForecast(wfo, x, y);
}

/** Server-only. The next 72 hours, cached for 30 minutes per grid cell. */
export function getHourlyForecast({ wfo, x, y }: Grid): Promise<HourlyForecast> {
  return cachedHourlyForecast(wfo, x, y);
}
