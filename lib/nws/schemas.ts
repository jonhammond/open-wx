// Shapes of the api.weather.gov responses this app reads (OpenAPI 3.12.2).
// Each schema names only the fields in use; Zod drops the rest, which also
// keeps cached entries small. Fields the spec allows to be null or absent
// parse to null.
import { z } from "zod";

const orNull = <T extends z.ZodType>(schema: T) =>
  schema.nullable().default(null);

const dateTime = z.iso.datetime({ offset: true });

/** `unitCode` is a WMO unit such as `wmoUnit:degC`. */
const quantity = z.object({
  unitCode: z.string(),
  value: orNull(z.number()),
});

export type Quantity = z.infer<typeof quantity>;

const timeZone = z.string().refine((value) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
});

export const pointSchema = z.object({
  properties: z.object({
    // All three are null for a marine point.
    gridId: orNull(z.string().min(1)),
    gridX: orNull(z.number().int()),
    gridY: orNull(z.number().int()),
    timeZone,
    radarStation: orNull(z.string().min(1)),
    relativeLocation: orNull(
      z.object({
        properties: z.object({ city: z.string(), state: z.string() }),
      }),
    ),
  }),
});

const periodFields = {
  startTime: dateTime,
  endTime: dateTime,
  isDaytime: z.boolean(),
  // The spec deprecates the integer form, `temperatureUnit`, the string form
  // of `windSpeed`, and `icon`, so each also parses in its successor form or
  // when absent.
  temperature: z.union([z.number(), quantity]).nullable(),
  temperatureUnit: z.enum(["F", "C"]).nullish(),
  probabilityOfPrecipitation: orNull(quantity),
  windSpeed: orNull(z.union([z.string(), quantity])),
  windDirection: orNull(z.string()),
  icon: orNull(z.string()),
  shortForecast: z.string(),
};

/** Folds the integer form and its unit into one quantity. */
function withTemperature<
  T extends {
    temperature: number | Quantity | null;
    temperatureUnit?: "F" | "C" | null;
  },
>({ temperature, temperatureUnit, ...rest }: T) {
  const folded: Quantity =
    temperature !== null && typeof temperature === "object"
      ? temperature
      : {
          unitCode: temperatureUnit === "C" ? "wmoUnit:degC" : "wmoUnit:degF",
          value: temperature,
        };
  return { ...rest, temperature: folded };
}

const forecastPeriod = z
  .object({
    ...periodFields,
    number: z.number().int(),
    name: z.string(),
    detailedForecast: z.string(),
  })
  .transform(withTemperature);

const hourlyPeriod = z.object(periodFields).transform(withTemperature);

export type ForecastPeriod = z.infer<typeof forecastPeriod>;
export type HourlyPeriod = z.infer<typeof hourlyPeriod>;

export const forecastSchema = z.object({
  properties: z.object({
    updateTime: dateTime,
    periods: z.array(forecastPeriod),
  }),
});

export const hourlyForecastSchema = z.object({
  properties: z.object({
    updateTime: dateTime,
    periods: z.array(hourlyPeriod),
  }),
});

export const stationsSchema = z.object({
  features: z.array(
    z.object({
      properties: z.object({
        stationIdentifier: z.string().min(1),
        name: z.string(),
      }),
    }),
  ),
});

export const observationSchema = z.object({
  properties: z.object({
    timestamp: dateTime,
    textDescription: orNull(z.string()),
    // Deprecated upstream; read only for its day or night path segment.
    icon: orNull(z.string()),
    temperature: orNull(quantity),
    dewpoint: orNull(quantity),
    windDirection: orNull(quantity),
    windSpeed: orNull(quantity),
    windGust: orNull(quantity),
    barometricPressure: orNull(quantity),
    visibility: orNull(quantity),
    relativeHumidity: orNull(quantity),
    windChill: orNull(quantity),
    heatIndex: orNull(quantity),
  }),
});

const SEVERITIES = ["Extreme", "Severe", "Moderate", "Minor", "Unknown"] as const;

export type AlertSeverity = (typeof SEVERITIES)[number];

export const alertsSchema = z.object({
  features: z.array(
    z.object({
      properties: z.object({
        id: z.string().min(1),
        event: z.string(),
        severity: z.enum(SEVERITIES).catch("Unknown"),
        headline: orNull(z.string()),
        description: orNull(z.string()),
        instruction: orNull(z.string()),
        areaDesc: orNull(z.string()),
        senderName: orNull(z.string()),
        effective: orNull(dateTime),
        onset: orNull(dateTime),
        expires: orNull(dateTime),
        ends: orNull(dateTime),
      }),
    }),
  ),
});
