import type { ForecastPeriod } from "@/lib/nws/schemas";

/** One row of the 3-day panel. At least one of the two periods is set. */
export type DayCard = {
  day: ForecastPeriod | null;
  night: ForecastPeriod | null;
};

const DAYS = 3;

/**
 * Folds 12 h periods into day cards. Each daytime period starts a card and the
 * night after it joins that card. A forecast issued in the evening starts with
 * a night ("Tonight", "Overnight"), which becomes a night-only card ahead of
 * the 3 day cards.
 */
export function groupDays(periods: ForecastPeriod[]): DayCard[] {
  const cards: DayCard[] = [];
  for (const period of periods) {
    const last = cards.at(-1);
    if (period.isDaytime) {
      cards.push({ day: period, night: null });
    } else if (last && last.day && !last.night) {
      last.night = period;
    } else if (cards.length === 0) {
      cards.push({ day: null, night: period });
    }
    // Two nights in a row do not occur upstream; a second one is dropped.
  }
  const leading = cards[0]?.day === null ? 1 : 0;
  return cards.slice(0, leading + DAYS);
}
