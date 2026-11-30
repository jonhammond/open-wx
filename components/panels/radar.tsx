import { PanelNote, PanelSkeleton } from "@/components/panel";
import { radarSource } from "@/lib/radar/source";
import { RadarLoop } from "./radar-loop";
import { RadarMap } from "./radar-map.client";

/**
 * Picks the radar for a point: the interactive map inside an MRMS mosaic, the
 * NWS station loop elsewhere, or a note where NWS names no radar. Nothing is
 * fetched here; the browser gets tiles, frame times, and the loop from NOAA
 * directly.
 */
export function Radar({
  lat,
  lon,
  timeZone,
  radarStation,
  place,
}: {
  lat: number;
  lon: number;
  timeZone: string;
  /** From `/points`; null where NWS names no radar. */
  radarStation: string | null;
  /** The place name in the page heading. */
  place: string;
}) {
  const source = radarSource(lat, lon, radarStation);
  if (source.kind === "none") {
    return (
      <PanelNote>
        No radar for this point. The National Weather Service lists no radar
        station that covers it.
      </PanelNote>
    );
  }
  if (source.kind === "loop") {
    return <RadarLoop station={source.station} place={place} />;
  }
  return (
    <RadarMap
      lat={lat}
      lon={lon}
      timeZone={timeZone}
      place={place}
      mosaic={source.mosaic}
      fallbackStation={source.fallbackStation}
    />
  );
}

export function RadarSkeleton() {
  return (
    <PanelSkeleton label="Loading the radar">
      <div className="h-[440px] rounded-[10px] bg-surface-2" />
    </PanelSkeleton>
  );
}
