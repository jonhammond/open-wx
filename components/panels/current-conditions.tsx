import { connection } from "next/server";
import type { ReactNode } from "react";
import { ConditionIcon } from "@/components/condition-icon";
import { PanelNote, PanelSkeleton } from "@/components/panel";
import { feelsLike, pickObservation } from "@/lib/conditions/current";
import { conditionKind, isNightIcon } from "@/lib/forecast/icon";
import { getHourlyForecast } from "@/lib/nws/forecast";
import {
  getLatestObservation,
  getStations,
  type Observation,
  type Station,
} from "@/lib/nws/observations";
import type { Grid } from "@/lib/nws/points";
import type { HourlyPeriod } from "@/lib/nws/schemas";
import { formatDayClock, formatDayHour, zoneAbbreviation } from "@/lib/time";
import {
  compass,
  degrees,
  percent,
  unitSystem,
  windText,
  type Units,
} from "@/lib/units";

export async function CurrentConditions({
  grid,
  timeZone,
  units,
}: {
  grid: Grid;
  timeZone: string;
  units: Units;
}) {
  // "Recent" is measured against the clock at request time.
  await connection();
  const stations = await getStations(grid);
  const picked = await pickObservation(stations, getLatestObservation, Date.now);
  if (picked) return <Observed {...picked} timeZone={timeZone} units={units} />;

  // No station has a recent reading: show this hour's forecast, labeled as one.
  const { periods } = await getHourlyForecast(grid);
  if (periods.length === 0) {
    return (
      <PanelNote>Current conditions are not available for this location.</PanelNote>
    );
  }
  return <Forecasted period={periods[0]} timeZone={timeZone} units={units} />;
}

function Observed({
  station,
  observation,
  timeZone,
  units,
}: {
  station: Station;
  observation: Observation;
  timeZone: string;
  units: Units;
}) {
  const system = unitSystem(units);
  // `feelsLike` works in °F; the reading is converted for display.
  const feltF = feelsLike(observation);
  const felt =
    feltF === null
      ? null
      : system.temperature({ unitCode: "wmoUnit:degF", value: feltF });
  const speed = system.speed(observation.windSpeed);
  const gust = system.speed(observation.windGust);
  const direction = degrees(observation.windDirection);
  const visibility = system.distance(observation.visibility);
  const humidity = percent(observation.relativeHumidity);
  const dewPoint = system.temperature(observation.dewpoint);
  const pressure = system.pressure(observation.barometricPressure);
  const calm = speed !== null && Math.round(speed) === 0;

  return (
    <>
      <Headline
        temperature={system.temperature(observation.temperature)}
        unit={system.labels.temperature}
        text={observation.textDescription}
        icon={observation.icon}
        night={isNightIcon(observation.icon)}
        detail={felt === null ? null : `Feels like ${Math.round(felt)}°`}
      />
      <dl className="mt-7 grid grid-cols-[repeat(auto-fit,minmax(128px,1fr))] gap-x-6 gap-y-4">
        {speed !== null && (
          <Stat label="Wind">
            <span className="flex items-center gap-2.5">
              {!calm && direction !== null && <WindDial direction={direction} />}
              <span className="whitespace-nowrap">
                {calm
                  ? "Calm"
                  : `${direction === null ? "" : `${compass(direction)} `}${Math.round(speed)} ${system.labels.speed}`}
                {gust !== null && (
                  <small className="block text-sm font-normal text-muted">
                    gusts {Math.round(gust)}
                  </small>
                )}
              </span>
            </span>
          </Stat>
        )}
        {visibility !== null && (
          <Stat label="Visibility">
            {visibility < 10 ? Number(visibility.toFixed(1)) : Math.round(visibility)}{" "}
            {system.labels.distance}
          </Stat>
        )}
        {humidity !== null && <Stat label="Humidity">{Math.round(humidity)}%</Stat>}
        {dewPoint !== null && <Stat label="Dew point">{Math.round(dewPoint)}°</Stat>}
        {pressure !== null && (
          <Stat label="Pressure">
            {pressure.toFixed(system.pressureDecimals)}{" "}
            <small className="text-sm font-normal text-muted">
              {system.labels.pressure}
            </small>
          </Stat>
        )}
      </dl>
      <p className="mt-5 text-sm text-muted">
        Observed at {station.name} ({station.id}),{" "}
        {formatDayClock(observation.timestamp, timeZone)}
      </p>
    </>
  );
}

function Forecasted({
  period,
  timeZone,
  units,
}: {
  period: HourlyPeriod;
  timeZone: string;
  units: Units;
}) {
  const system = unitSystem(units);
  const wind = windText(period.windDirection, period.windSpeed, units);
  const chance = percent(period.probabilityOfPrecipitation);
  return (
    <>
      <Headline
        temperature={system.temperature(period.temperature)}
        unit={system.labels.temperature}
        text={period.shortForecast}
        icon={period.icon}
        night={!period.isDaytime}
        detail="Forecast"
      />
      <dl className="mt-7 grid grid-cols-[repeat(auto-fit,minmax(128px,1fr))] gap-x-6 gap-y-4">
        {wind !== null && <Stat label="Wind">{wind}</Stat>}
        {chance !== null && (
          <Stat label="Chance of precipitation">{Math.round(chance)}%</Stat>
        )}
      </dl>
      <p className="mt-5 text-sm text-muted">
        Forecast for {formatDayHour(period.startTime, timeZone)}{" "}
        {zoneAbbreviation(timeZone, period.startTime)}. No nearby station has
        reported in the last 90 minutes.
      </p>
    </>
  );
}

function Headline({
  temperature,
  unit,
  text,
  icon,
  night,
  detail,
}: {
  temperature: number | null;
  unit: string;
  text: string | null;
  icon: string | null;
  night: boolean;
  detail: string | null;
}) {
  return (
    <div className="flex flex-wrap items-end gap-5">
      <p className="font-display text-[clamp(7rem,17vw,10.5rem)] leading-[0.78] font-bold tracking-[-0.02em]">
        {temperature === null ? "--" : Math.round(temperature)}
        <span className="relative -top-[0.12em] ml-[0.08em] align-top text-[0.28em] font-semibold tracking-normal text-muted">
          {unit}
        </span>
      </p>
      <p className="grid gap-0.5 pb-1">
        <ConditionIcon
          kind={conditionKind(text, icon)}
          night={night}
          className="size-9"
        />
        {text && (
          <strong className="text-2xl leading-[1.15] font-semibold">{text}</strong>
        )}
        {detail && <span className="text-muted">{detail}</span>}
      </p>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-lg font-semibold">{children}</dd>
    </div>
  );
}

/** A compass ring with an arrow pointing the way the wind is blowing. */
function WindDial({ direction }: { direction: number }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className="size-[38px] flex-none">
      <circle cx="20" cy="20" r="18" fill="none" stroke="var(--line)" strokeWidth="1.5" />
      <path d="M20 2v5M20 33v5M2 20h5M33 20h5" stroke="var(--muted)" strokeWidth="1.5" />
      <g
        transform={`rotate(${(direction + 180) % 360} 20 20)`}
        stroke="var(--text)"
        strokeWidth="2.25"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M20 30V11" />
        <path d="m14 17 6-6 6 6" />
      </g>
    </svg>
  );
}

export function CurrentConditionsSkeleton() {
  return (
    <PanelSkeleton label="Loading current conditions">
      <div className="h-[132px] w-60 max-w-full rounded-md bg-surface-2" />
      <div className="h-14 rounded-md bg-surface-2" />
      <div className="h-14 rounded-md bg-surface-2" />
    </PanelSkeleton>
  );
}
