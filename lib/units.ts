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

export const celsius = (reading: Reading) =>
  convert(reading, { degC: same, degF: (f) => ((f - 32) * 5) / 9 });

export const kmh = (reading: Reading) =>
  convert(reading, {
    "km_h-1": same,
    "m_s-1": (ms) => ms * 3.6,
    "mi_h-1": (mi) => mi * 1.609344,
  });

export const kilometers = (reading: Reading) =>
  convert(reading, { m: (m) => m / 1000 });

export const hectopascals = (reading: Reading) =>
  convert(reading, { Pa: (pa) => pa / 100 });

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

export type Units = "us" | "si";

/** Only the exact string `si` selects metric; anything else is US customary. */
export function parseUnits(value: string | string[] | undefined): Units {
  return value === "si" ? "si" : "us";
}

export type UnitSystem = {
  temperature: (reading: Reading) => number | null;
  speed: (reading: Reading) => number | null;
  distance: (reading: Reading) => number | null;
  pressure: (reading: Reading) => number | null;
  labels: {
    temperature: string;
    speed: string;
    distance: string;
    pressure: string;
  };
  /** Freezing point in the system's temperature unit. */
  freezing: number;
  /** Chart temperature axis step. */
  axisStep: number;
  pressureDecimals: number;
};

const US: UnitSystem = {
  temperature: fahrenheit,
  speed: mph,
  distance: miles,
  pressure: inchesOfMercury,
  labels: { temperature: "°F", speed: "mph", distance: "mi", pressure: "inHg" },
  freezing: 32,
  axisStep: 10,
  pressureDecimals: 2,
};

const SI: UnitSystem = {
  temperature: celsius,
  speed: kmh,
  distance: kilometers,
  pressure: hectopascals,
  labels: {
    temperature: "°C",
    speed: "km/h",
    distance: "km",
    pressure: "hPa",
  },
  freezing: 0,
  axisStep: 5,
  pressureDecimals: 0,
};

export const unitSystem = (units: Units): UnitSystem =>
  units === "si" ? SI : US;

const MPH_TEXT = /^(\d+(?: to \d+)?) mph$/i;

/**
 * Wind as one phrase, such as "NW 9 to 18 mph". The forecast sends the speed
 * as its own wording or, in the newer form, as a quantity. Metric converts
 * "N mph" and "N to M mph" wording; any other wording passes through.
 */
export function windText(
  direction: string | null,
  speed: string | Quantity | null,
  units: Units,
): string | null {
  let text: string;
  if (typeof speed === "string") {
    text = speed.trim();
    if (text === "") return null;
    if (/^0 mph$/i.test(text)) return "Calm";
    const match = units === "si" ? MPH_TEXT.exec(text) : null;
    if (match) {
      const converted = match[1].replace(/\d+/g, (n) =>
        String(Math.round(Number(n) * 1.609344)),
      );
      text = `${converted} km/h`;
    }
  } else {
    const system = unitSystem(units);
    const value = system.speed(speed);
    if (value === null) return null;
    if (Math.round(value) === 0) return "Calm";
    text = `${Math.round(value)} ${system.labels.speed}`;
  }
  return direction ? `${direction} ${text}` : text;
}
