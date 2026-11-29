// Milestone 2 diagnostics. Runs the cached `getPoint` for `?lat=&lon=` so E2E
// can check what `'use cache: remote'` stores: nothing when the call throws,
// the result when it succeeds. Delete with the rest of /probe at milestone 3,
// when the real page calls `getPoint`.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getPoint } from "@/lib/nws/points";
import { probeEnabled } from "../enabled";

async function describePoint(lat: number, lon: number): Promise<string> {
  try {
    const result = await getPoint(lat, lon);
    return result.status === "ok"
      ? `ok grid-x=${result.point.grid?.x ?? "none"}`
      : result.status;
  } catch {
    return "threw";
  }
}

async function PointProbe({
  searchParams,
}: Pick<PageProps<"/probe/point">, "searchParams">) {
  const { lat, lon } = await searchParams;
  return (
    <p data-testid="point" className="font-mono text-sm">
      {await describePoint(Number(lat), Number(lon))}
    </p>
  );
}

export default function PointProbePage({
  searchParams,
}: PageProps<"/probe/point">) {
  if (!probeEnabled) notFound();
  return (
    <main className="mx-auto w-full max-w-2xl p-6">
      <h1 className="mb-4 text-xl font-semibold">Milestone 2 probe</h1>
      <Suspense fallback={<p>Probing…</p>}>
        <PointProbe searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
