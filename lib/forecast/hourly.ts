import type { HourlyPeriod } from "@/lib/nws/schemas";
import { timeParts } from "@/lib/time";
import { percent, unitSystem, type Units } from "@/lib/units";

/**
 * One hour of the chart, with every label already formatted in the location's
 * zone. The chart runs in the browser and must not format times itself.
 */
export type HourPoint = {
  /** "Sun 7 PM" */
  label: string;
  /** "7 PM" */
  hour: string;
  /** "Sun" */
  weekday: string;
  /** Clock hour in the location's zone, 0 to 23. */
  clock: number;
  /** Whole degrees in the chosen unit. */
  temp: number | null;
  /** Chance of precipitation, whole percent. */
  pop: number | null;
  night: boolean;
};

const whole = (value: number | null) =>
  value === null ? null : Math.round(value);

export function toHourPoints(
  periods: HourlyPeriod[],
  timeZone: string,
  units: Units,
): HourPoint[] {
  const { temperature } = unitSystem(units);
  return periods.map((period) => {
    const parts = timeParts(period.startTime, timeZone);
    const hour = `${parts.hour} ${parts.dayPeriod}`;
    return {
      label: `${parts.weekday} ${hour}`,
      hour,
      weekday: parts.weekday,
      clock: parts.hour24,
      temp: whole(temperature(period.temperature)),
      pop: whole(percent(period.probabilityOfPrecipitation)),
      night: !period.isDaytime,
    };
  });
}

/** Below this, the chance of precipitation is not worth a sentence. */
const NOTABLE_POP = 30;

/**
 * The chart's headline in words, which is also its text alternative: the
 * coldest and warmest hours, and when precipitation is most likely.
 */
export function summarizeHourly(points: HourPoint[]): string | null {
  let coldest: HourPoint | null = null;
  let warmest: HourPoint | null = null;
  let wettest: HourPoint | null = null;
  for (const point of points) {
    if (point.temp !== null) {
      if (coldest === null || point.temp < coldest.temp!) coldest = point;
      if (warmest === null || point.temp > warmest.temp!) warmest = point;
    }
    if (point.pop !== null && (wettest === null || point.pop > wettest.pop!)) {
      wettest = point;
    }
  }
  if (coldest === null || warmest === null) return null;

  const temperature =
    coldest.temp === warmest.temp
      ? `Steady at ${coldest.temp}°.`
      : `Coldest ${coldest.label} at ${coldest.temp}°, warmest ${warmest.label} at ${warmest.temp}°.`;
  return wettest !== null && wettest.pop! >= NOTABLE_POP
    ? `${temperature} Precipitation is most likely ${wettest.label}, at ${wettest.pop}%.`
    : temperature;
}
