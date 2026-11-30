// SI -> US customary conversion for NWS quantities. Every function returns an
// unrounded number, or null for a missing reading or a unit it does not know:
// a wrong number is worse than no number.
import type { Quantity } from "@/lib/nws/schemas";

type Reading = Quantity | null | undefined;

/** `wmoUnit:degC`, `unit:degC`, and `degC` all name the same unit. */
const unitOf = (unitCode: string) => unitCode.slice(unitCode.indexOf(":") + 1);

function convert(
  reading: Reading,
  factors: Record<string, (value: number) => number>,
): number | null {
  if (!reading || reading.value === null) return null;
  const toUnit = factors[unitOf(reading.unitCode)];
  return toUnit ? toUnit(reading.value) : null;
}

const same = (value: number) => value;

export const fahrenheit = (reading: Reading) =>
  convert(reading, { degC: (c) => (c * 9) / 5 + 32, degF: same });

export const mph = (reading: Reading) =>
  convert(reading, {
    "km_h-1": (kmh) => kmh / 1.609344,
    "m_s-1": (ms) => ms / 0.44704,
    "mi_h-1": same,
  });

export const miles = (reading: Reading) =>
  convert(reading, { m: (m) => m / 1609.344 });

export const inchesOfMercury = (reading: Reading) =>
  convert(reading, { Pa: (pa) => pa / 3386.389 });

export const percent = (reading: Reading) =>
  convert(reading, { percent: same });

/** Degrees clockwise from north, as NWS reports wind direction. */
export const degrees = (reading: Reading) =>
  convert(reading, { "degree_(angle)": same });

const POINTS = [
  "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
] as const;

/** The 16-point compass name for a direction in degrees. */
export function compass(direction: number): string {
  const turn = ((direction % 360) + 360) % 360;
  return POINTS[Math.round(turn / 22.5) % 16];
}

/**
 * Wind as one phrase, such as "NW 9 to 18 mph". The forecast sends the speed
 * as its own wording or, in the newer form, as a quantity.
 */
export function windText(
  direction: string | null,
  speed: string | Quantity | null,
): string | null {
  let text: string;
  if (typeof speed === "string") {
    text = speed.trim();
    if (text === "") return null;
    if (/^0 mph$/i.test(text)) return "Calm";
  } else {
    const value = mph(speed);
    if (value === null) return null;
    if (Math.round(value) === 0) return "Calm";
    text = `${Math.round(value)} mph`;
  }
  return direction ? `${direction} ${text}` : text;
}
