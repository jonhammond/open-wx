// Time formatting in a location's zone. Isomorphic: the server formats every
// time on the page, and the radar label calls this in the browser with the
// same explicit zone. Nothing here reads the runtime's own zone.

export type Instant = string | number | Date;

export type TimeParts = {
  /** "Sun" */
  weekday: string;
  /** "Sunday" */
  weekdayLong: string;
  /** "Nov" */
  month: string;
  /** "29" */
  day: string;
  /** 12-hour clock, "1" to "12" */
  hour: string;
  /** "05" */
  minute: string;
  dayPeriod: "AM" | "PM";
  /** "EST"; a zone with no English abbreviation reads like "GMT+10" */
  zone: string;
  /** 0 to 23 */
  hour24: number;
};

type Formatters = { short: Intl.DateTimeFormat; long: Intl.DateTimeFormat };

// Building a formatter costs far more than using one, and a page formats
// about a hundred times in one zone.
const formatters = new Map<string, Formatters>();

function formattersFor(timeZone: string): Formatters {
  let entry = formatters.get(timeZone);
  if (!entry) {
    entry = {
      short: new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZoneName: "short",
      }),
      long: new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long" }),
    };
    formatters.set(timeZone, entry);
  }
  return entry;
}

/**
 * The pieces of an instant in `timeZone`. Callers join them with plain
 * spaces; `Intl` itself puts a narrow no-break space before AM/PM.
 */
export function timeParts(instant: Instant, timeZone: string): TimeParts {
  const date = instant instanceof Date ? instant : new Date(instant);
  const { short, long } = formattersFor(timeZone);
  const found: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const { type, value } of short.formatToParts(date)) found[type] = value;

  const hour = found.hour ?? "";
  const dayPeriod = found.dayPeriod?.toUpperCase() === "PM" ? "PM" : "AM";
  return {
    weekday: found.weekday ?? "",
    weekdayLong: long.format(date),
    month: found.month ?? "",
    day: found.day ?? "",
    hour,
    minute: found.minute ?? "",
    dayPeriod,
    zone: found.timeZoneName ?? "",
    hour24: (Number(hour) % 12) + (dayPeriod === "PM" ? 12 : 0),
  };
}

/** "4:55 PM CST" */
export function formatClock(instant: Instant, timeZone: string): string {
  const p = timeParts(instant, timeZone);
  return `${p.hour}:${p.minute} ${p.dayPeriod} ${p.zone}`;
}

/** "Sun 4:55 PM CST" */
export function formatDayClock(instant: Instant, timeZone: string): string {
  return `${timeParts(instant, timeZone).weekday} ${formatClock(instant, timeZone)}`;
}

/** "4 PM" */
export function formatHour(instant: Instant, timeZone: string): string {
  const p = timeParts(instant, timeZone);
  return `${p.hour} ${p.dayPeriod}`;
}

/** "Sun 4 PM" */
export function formatDayHour(instant: Instant, timeZone: string): string {
  const p = timeParts(instant, timeZone);
  return `${p.weekday} ${p.hour} ${p.dayPeriod}`;
}

/** "Nov 29" */
export function formatDate(instant: Instant, timeZone: string): string {
  const p = timeParts(instant, timeZone);
  return `${p.month} ${p.day}`;
}

/** The zone's abbreviation at that instant: "EST" in winter, "EDT" in summer. */
export function zoneAbbreviation(timeZone: string, instant: Instant): string {
  return timeParts(instant, timeZone).zone;
}
