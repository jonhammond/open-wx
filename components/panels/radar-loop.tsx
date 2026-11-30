import { loopUrl } from "@/lib/radar/source";

/**
 * The NWS single-station loop, for a location the map layer does not cover
 * and for a browser that cannot draw the map. NWS prints the frame time (UTC
 * and local), the scale, and the station on the image, so it gets no label
 * from the app. Shared by the server panel and the client map's fallback.
 */
export function RadarLoop({ station, place }: { station: string; place: string }) {
  return (
    <>
      {/* A plain <img>: next/image would spend the image-optimization quota
          on a GIF it passes through unchanged. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={loopUrl(station)}
        alt={`Animated radar loop around ${place} from NWS radar ${station}. Each frame shows its time.`}
        width={600}
        height={550}
        loading="lazy"
        decoding="async"
        className="h-auto w-full max-w-[600px] rounded-[10px] border border-line bg-surface-2"
      />
      <p className="mt-2.5 text-sm text-muted">
        NWS radar loop from station {station}. The hourly table below lists
        precipitation chances as text.
      </p>
    </>
  );
}
