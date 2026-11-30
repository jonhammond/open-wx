"use client";

import { useSyncExternalStore } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
  type XAxisTickContentProps,
} from "recharts";
import type { HourPoint } from "@/lib/forecast/hourly";
import { unitSystem, type Units } from "@/lib/units";

// Two plots on one time axis instead of one plot with two y-axes. Both use
// the same margins and y-axis width, so their hours line up.
const SYNC_ID = "hourly";
const MARGIN = { top: 22, right: 12, bottom: 0, left: 0 };
const Y_AXIS_WIDTH = 44;
const AXIS_TEXT = { fill: "var(--muted)", fontSize: 12 };

const NARROW = "(max-width: 640px)";

function subscribeNarrow(notify: () => void) {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/** Narrow charts label every 12 hours instead of every 6. */
function useNarrow() {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

/** Runs of consecutive night hours, as [first label, last label]. */
function nightSpans(points: HourPoint[]): [string, string][] {
  const spans: [string, string][] = [];
  let open = false;
  for (const point of points) {
    if (!point.night) {
      open = false;
    } else if (open) {
      spans[spans.length - 1][1] = point.label;
    } else {
      spans.push([point.label, point.label]);
      open = true;
    }
  }
  return spans;
}

/** A temperature axis in steps of `step` degrees, with room above and below the line. */
function temperatureAxis(temps: number[], step: number) {
  const pad = step * 0.4;
  const low = Math.floor((Math.min(...temps) - pad) / step) * step;
  const high = Math.ceil((Math.max(...temps) + pad) / step) * step;
  const ticks: number[] = [];
  for (let value = low; value <= high; value += step) ticks.push(value);
  return { low, high, ticks };
}

function HourTooltip({ active, payload }: TooltipContentProps) {
  const point = payload?.[0]?.payload as HourPoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="min-w-[150px] rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-[0_6px_20px_rgba(10,20,30,0.18)]">
      <strong className="mb-0.5 block font-semibold">{point.label}</strong>
      <span className="flex items-center gap-2">
        <i className="inline-block h-0.5 w-[18px] bg-temp" />
        Temperature
        <b className="ml-auto pl-3 font-semibold">
          {point.temp === null ? "--" : `${point.temp}°`}
        </b>
      </span>
      <span className="flex items-center gap-2">
        <i className="inline-block h-3 w-1.5 rounded-t-sm bg-precip" />
        Precipitation
        <b className="ml-auto pl-3 font-semibold">
          {point.pop === null ? "--" : `${point.pop}%`}
        </b>
      </span>
    </div>
  );
}

const NoTooltip = () => null;

/**
 * Every label arrives formatted in the location's zone; nothing here reads a
 * clock or a time zone.
 */
export function HourlyChartClient({
  points,
  units,
}: {
  points: HourPoint[];
  units: Units;
}) {
  const { freezing, axisStep, labels } = unitSystem(units);
  const narrow = useNarrow();
  const every = narrow ? 12 : 6;
  const byLabel = new Map(points.map((point) => [point.label, point]));
  const first = points[0];

  const nights = nightSpans(points);
  const midnights = points.filter(
    (point, index) => index > 0 && point.clock === 0,
  );
  // The first day gets its name at the left edge when there is room for it
  // before the first midnight, where the next day's name goes.
  const firstMidnight = points.findIndex(
    (point, index) => index > 0 && point.clock === 0,
  );
  const nameFirstDay =
    firstMidnight === -1 || firstMidnight >= (narrow ? 12 : 5);
  const ticks = points
    .filter(
      (point, index) =>
        point.clock % every === 0 || (index === 0 && nameFirstDay),
    )
    .map((point) => point.label);

  const measured = points.filter(
    (point): point is HourPoint & { temp: number } => point.temp !== null,
  );
  const axis = temperatureAxis(
    measured.length > 0 ? measured.map((point) => point.temp) : [freezing],
    axisStep,
  );
  const coldest = measured.reduce<(typeof measured)[number] | null>(
    (low, point) => (low === null || point.temp < low.temp ? point : low),
    null,
  );
  const warmest = measured.reduce<(typeof measured)[number] | null>(
    (high, point) => (high === null || point.temp > high.temp ? point : high),
    null,
  );
  const extremes =
    coldest && warmest && coldest.temp !== warmest.temp
      ? ([
          [coldest, "bottom"],
          [warmest, "top"],
        ] as const)
      : [];

  const shading = (
    <>
      {nights.map(([from, to]) => (
        <ReferenceArea
          key={from}
          x1={from}
          x2={to}
          fill="var(--night)"
          fillOpacity={1}
          stroke="none"
          zIndex={-150}
        />
      ))}
      {midnights.map((point) => (
        <ReferenceLine
          key={point.label}
          x={point.label}
          position="start"
          stroke="var(--muted)"
          strokeOpacity={0.6}
        />
      ))}
    </>
  );

  function HourTick({ x, y, payload }: XAxisTickContentProps) {
    const point = byLabel.get(String(payload.value));
    if (!point) return null;
    const onTheHour = point.clock % every === 0;
    const named = point.clock === 0 || (point === first && nameFirstDay);
    return (
      <g transform={`translate(${x},${y})`}>
        {onTheHour && (
          <text dy={12} textAnchor="middle" {...AXIS_TEXT}>
            {point.hour}
          </text>
        )}
        {named && (
          <text
            dy={30}
            textAnchor={onTheHour ? "middle" : "start"}
            fill="var(--text)"
            fontSize={12}
            fontWeight={600}
          >
            {point.weekday}
          </text>
        )}
      </g>
    );
  }

  return (
    <div>
      <p className="text-[0.8125rem] font-semibold">Temperature, {labels.temperature}</p>
      <LineChart
        responsive
        data={points}
        syncId={SYNC_ID}
        margin={{ ...MARGIN, bottom: 18 }}
        style={{ width: "100%", height: 208 }}
        title="Hourly temperature for the next 72 hours. Use the left and right arrow keys to read each hour."
      >
        <CartesianGrid vertical={false} stroke="var(--line)" />
        {shading}
        <XAxis dataKey="label" scale="band" hide />
        <YAxis
          width={Y_AXIS_WIDTH}
          domain={[axis.low, axis.high]}
          ticks={axis.ticks}
          tickFormatter={(value) => `${value}°`}
          tick={AXIS_TEXT}
          axisLine={false}
          tickLine={false}
        />
        {axis.low < freezing && freezing < axis.high && (
          <ReferenceLine
            y={freezing}
            stroke="var(--muted)"
            strokeDasharray="3 4"
            label={{
              value: `Freezing, ${freezing}°`,
              position: "insideTopRight",
              ...AXIS_TEXT,
            }}
          />
        )}
        <Tooltip
          content={HourTooltip}
          cursor={{ stroke: "var(--text)", strokeOpacity: 0.5 }}
          isAnimationActive={false}
        />
        <Line
          dataKey="temp"
          name="Temperature"
          type="monotone"
          stroke="var(--temp)"
          strokeWidth={2}
          dot={false}
          activeDot={{
            r: 5,
            fill: "var(--temp)",
            stroke: "var(--bg)",
            strokeWidth: 2,
          }}
          connectNulls
          isAnimationActive={false}
        />
        {extremes.map(([point, side]) => (
          <ReferenceDot
            key={side}
            x={point.label}
            y={point.temp}
            r={4.5}
            fill="var(--temp)"
            stroke="var(--bg)"
            strokeWidth={2}
            label={{
              value: `${point.temp}°`,
              position: side,
              // Clear of the y-axis labels when the extreme is the first hour.
              dx: point === first ? 14 : 0,
              fill: "var(--text)",
              fontSize: 13,
              fontWeight: 600,
            }}
          />
        ))}
      </LineChart>

      <p className="mt-3 text-[0.8125rem] font-semibold">Chance of precipitation</p>
      <BarChart
        responsive
        data={points}
        syncId={SYNC_ID}
        margin={{ ...MARGIN, top: 8 }}
        barCategoryGap={1}
        style={{ width: "100%", height: 128 }}
        title="Hourly chance of precipitation for the next 72 hours. Use the left and right arrow keys to read each hour."
      >
        <CartesianGrid vertical={false} stroke="var(--line)" />
        {shading}
        <XAxis
          dataKey="label"
          ticks={ticks}
          interval={0}
          height={46}
          tick={HourTick}
          tickLine={false}
          axisLine={{ stroke: "var(--line)" }}
        />
        <YAxis
          width={Y_AXIS_WIDTH}
          domain={[0, 100]}
          ticks={[0, 50, 100]}
          tickFormatter={(value) => `${value}%`}
          tick={AXIS_TEXT}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          content={NoTooltip}
          cursor={{ fill: "var(--text)", fillOpacity: 0.12 }}
          isAnimationActive={false}
        />
        <Bar
          dataKey="pop"
          name="Chance of precipitation"
          fill="var(--precip)"
          radius={[2, 2, 0, 0]}
          isAnimationActive={false}
        />
      </BarChart>
    </div>
  );
}
