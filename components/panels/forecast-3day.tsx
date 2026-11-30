import { ConditionIcon } from "@/components/condition-icon";
import { PanelNote, PanelSkeleton } from "@/components/panel";
import { groupDays, type DayCard } from "@/lib/forecast/group-days";
import { conditionKind } from "@/lib/forecast/icon";
import { getForecast } from "@/lib/nws/forecast";
import type { Grid } from "@/lib/nws/points";
import { timeParts } from "@/lib/time";
import { percent, unitSystem, windText, type Units } from "@/lib/units";

type Row = {
  card: DayCard;
  high: number | null;
  low: number | null;
};

const whole = (value: number | null) =>
  value === null ? null : Math.round(value);

/** The narrowest span the bars are drawn against, in degrees Fahrenheit (scaled for Celsius). */
const MIN_SPAN = 20;

export async function Forecast3Day({
  grid,
  timeZone,
  units,
}: {
  grid: Grid;
  timeZone: string;
  units: Units;
}) {
  const system = unitSystem(units);
  const { periods } = await getForecast(grid);
  const rows: Row[] = groupDays(periods).map((card) => ({
    card,
    high: whole(system.temperature(card.day?.temperature)),
    low: whole(system.temperature(card.night?.temperature)),
  }));
  if (rows.length === 0) {
    return <PanelNote>The forecast is not available for this location.</PanelNote>;
  }

  // Every row is drawn against one scale, so the bars compare across days.
  const temps = rows
    .flatMap(({ high, low }) => [high, low])
    .filter((value) => value !== null);
  const min = Math.min(...temps);
  const span = Math.max(
    Math.max(...temps) - min,
    units === "si" ? MIN_SPAN / 1.8 : MIN_SPAN,
  );

  return (
    <ol>
      {rows.map(({ card, high, low }) => {
        // The period the row is named after and described by.
        const lead = (card.day ?? card.night)!;
        const date = timeParts(lead.startTime, timeZone);
        const chance = percent(lead.probabilityOfPrecipitation);
        const wind = windText(lead.windDirection, lead.windSpeed, units);
        const from = low ?? high;
        const to = high ?? low;
        return (
          <li
            key={lead.startTime}
            className="grid grid-cols-[5.75rem_1.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 border-t border-line py-3.5 last:border-b min-[521px]:grid-cols-[5.75rem_1.75rem_minmax(0,1fr)_9.5rem]"
          >
            <p>
              <strong className="block font-semibold">{lead.name}</strong>
              <span className="text-sm whitespace-nowrap text-muted">
                {/* "Monday" already says the weekday; "Tonight" does not. */}
                {lead.name === date.weekdayLong ? "" : `${date.weekday}, `}
                {date.month} {date.day}
              </span>
            </p>
            <ConditionIcon
              kind={conditionKind(lead.shortForecast, lead.icon)}
              night={!lead.isDaytime}
              className="size-7"
            />
            <p>
              <strong className="block font-medium">{lead.shortForecast}</strong>
              <span className="text-sm text-muted">
                {[
                  chance !== null && `Precipitation ${Math.round(chance)}%.`,
                  wind !== null && `Wind ${wind}.`,
                ]
                  .filter(Boolean)
                  .join(" ")}
              </span>
            </p>
            <p className="col-span-full grid grid-cols-[2.25rem_1fr_2.25rem] items-center gap-1.5 font-semibold min-[521px]:col-span-1">
              <span className="text-right text-muted">
                {low !== null && (
                  <>
                    <span className="sr-only">Low </span>
                    {low}°
                  </>
                )}
              </span>
              <span className="relative h-1.5 rounded-[3px] bg-surface-2">
                {from !== null && to !== null && (
                  <i
                    className="absolute inset-y-0 min-w-1.5 rounded-[3px] bg-temp"
                    style={{
                      // Capped so a dot at the top of the scale stays inside.
                      left: `min(${((from - min) / span) * 100}%, calc(100% - 6px))`,
                      width: `${((to - from) / span) * 100}%`,
                    }}
                  />
                )}
              </span>
              <span>
                {high !== null && (
                  <>
                    <span className="sr-only">High </span>
                    {high}°
                  </>
                )}
              </span>
            </p>
          </li>
        );
      })}
    </ol>
  );
}

export function Forecast3DaySkeleton() {
  return (
    <PanelSkeleton label="Loading the 3-day forecast">
      <div className="h-[52px] rounded-md bg-surface-2" />
      <div className="h-[52px] rounded-md bg-surface-2" />
      <div className="h-[52px] rounded-md bg-surface-2" />
      <div className="h-[52px] rounded-md bg-surface-2" />
    </PanelSkeleton>
  );
}
