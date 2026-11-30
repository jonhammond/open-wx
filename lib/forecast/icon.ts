// Picks the icon for a forecast period or an observation. The NWS `icon` URL
// is deprecated, so the wording (`shortForecast`, `textDescription`) is the
// primary source and the URL's condition code is the fallback.

export type ConditionKind =
  | "clear"
  | "partly"
  | "cloudy"
  | "rain"
  | "snow"
  | "sleet"
  | "thunder"
  | "fog"
  | "wind"
  | "tornado"
  | "hot"
  | "cold"
  | "unknown";

// Most disruptive first, so "Rain Showers then Mostly Cloudy" reads as rain.
// "Partly" precedes "cloudy" and "clear" because its phrases contain them.
const WORDS: [RegExp, ConditionKind][] = [
  [/tornado|hurricane|tropical storm|funnel|waterspout/, "tornado"],
  [/thunder|t-?storm/, "thunder"],
  [/sleet|freezing (rain|drizzle)|wintry|\bice\b|rain and snow|snow and rain|rain\/snow/, "sleet"],
  [/snow|blizzard|flurr/, "snow"],
  [/rain|shower|drizzle/, "rain"],
  [/fog|haze|smoke|dust|mist|sand/, "fog"],
  [/wind|breezy|blustery/, "wind"],
  [/partly|mostly (sunny|clear)/, "partly"],
  [/cloud|overcast/, "cloudy"],
  [/sunny|clear|fair/, "clear"],
  [/\bhot\b/, "hot"],
  [/cold|frost|freeze/, "cold"],
];

/** Condition codes of the `/icons` endpoint. */
const CODES: Record<string, ConditionKind> = {
  skc: "clear",
  few: "partly",
  sct: "partly",
  bkn: "cloudy",
  ovc: "cloudy",
  wind_skc: "wind",
  wind_few: "wind",
  wind_sct: "wind",
  wind_bkn: "wind",
  wind_ovc: "wind",
  snow: "snow",
  blizzard: "snow",
  rain_snow: "sleet",
  rain_sleet: "sleet",
  snow_sleet: "sleet",
  fzra: "sleet",
  rain_fzra: "sleet",
  snow_fzra: "sleet",
  sleet: "sleet",
  rain: "rain",
  rain_showers: "rain",
  rain_showers_hi: "rain",
  tsra: "thunder",
  tsra_sct: "thunder",
  tsra_hi: "thunder",
  tornado: "tornado",
  hurricane: "tornado",
  tropical_storm: "tornado",
  dust: "fog",
  smoke: "fog",
  haze: "fog",
  fog: "fog",
  hot: "hot",
  cold: "cold",
};

// `/icons/land/day/rain_showers,30/bkn?size=medium`: the first code after
// day or night, without its probability.
const ICON_CODE = /\/icons\/[^/]+\/(?:day|night)\/([a-z_]+)/;

export function conditionKind(
  text: string | null,
  iconUrl: string | null,
): ConditionKind {
  const words = text?.toLowerCase() ?? "";
  for (const [pattern, kind] of WORDS) {
    if (pattern.test(words)) return kind;
  }
  const code = iconUrl?.match(ICON_CODE)?.[1];
  return (code && CODES[code]) || "unknown";
}

/** An observation has no `isDaytime`; its icon path says day or night. */
export function isNightIcon(iconUrl: string | null): boolean {
  return iconUrl?.includes("/night/") ?? false;
}
