import { PanelNote, PanelSkeleton } from "@/components/panel";
import { summarizeHourly, toHourPoints } from "@/lib/forecast/hourly";
import { getHourlyForecast } from "@/lib/nws/forecast";
import type { Grid } from "@/lib/nws/points";
import type { Units } from "@/lib/units";
import { HourlyChartClient } from "./hourly-chart.client";

/**
 * Formats every label in the location's zone here, on the server, and hands
 * the chart plain strings. The table below the chart is its text alternative.
 */
export async function HourlyChart({
  grid,
  timeZone,
  units,
}: {
  grid: Grid;
  timeZone: string;
  units: Units;
}) {
  const { periods } = await getHourlyForecast(grid);
  const points = toHourPoints(periods, timeZone, units);
  if (points.length === 0) {
    return (
      <PanelNote>The hourly forecast is not available for this location.</PanelNote>
    );
  }
  const summary = summarizeHourly(points);

  return (
    <>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        {summary && <p className="max-w-[70ch]">{summary}</p>}
        <p
          aria-hidden="true"
          className="flex flex-wrap gap-x-[18px] gap-y-1 text-sm text-muted"
        >
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-0.5 w-[18px] bg-temp" />
            Temperature
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-3 w-1.5 rounded-t-sm bg-precip" />
            Chance of precipitation
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-3 w-3.5 border border-line bg-night" />
            Night
          </span>
        </p>
      </div>
      <HourlyChartClient points={points} units={units} />
      <details className="mt-3">
        <summary className="w-fit cursor-pointer text-accent underline underline-offset-[0.18em]">
          Show the hourly data as a table
        </summary>
        <div className="mt-3 max-h-80 max-w-[520px] overflow-auto rounded-lg border border-line">
          <table className="w-full border-collapse text-[0.9375rem]">
            <thead>
              <tr>
                {["Time", "Temperature", "Chance of precipitation"].map(
                  (heading, column) => (
                    <th
                      key={heading}
                      scope="col"
                      className={`sticky top-0 border-b border-line bg-surface px-3.5 py-1.5 font-semibold ${column === 0 ? "text-left" : "text-right"}`}
                    >
                      {heading}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.label}>
                  <th
                    scope="row"
                    className="border-b border-line px-3.5 py-1.5 text-left font-normal"
                  >
                    {point.label}
                  </th>
                  <td className="border-b border-line px-3.5 py-1.5 text-right">
                    {point.temp === null ? "--" : `${point.temp}°`}
                  </td>
                  <td className="border-b border-line px-3.5 py-1.5 text-right">
                    {point.pop === null ? "--" : `${point.pop}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

export function HourlyChartSkeleton() {
  return (
    <PanelSkeleton label="Loading the hourly forecast">
      <div className="h-[290px] rounded-md bg-surface-2" />
    </PanelSkeleton>
  );
}
