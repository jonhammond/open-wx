// Milestone 0 diagnostics. Proves what the plan's caching and testing depend on:
//   1. a server-side upstream fetch is served by MSW under `next start`,
//   2. a live NWS call with User-Agent and API-Key returns 200 from the host,
//   3. a 'use cache: remote' entry outlives the instance that wrote it,
//   4. `unstable_cache` and `fetch` cache entries outlive the instance and the
//      deployment (the candidate stores for the 30 d geocode cache).
// Served on preview deployments, in development, and in E2E runs only.
// Delete once milestone 3 lands the real page.
import { Suspense } from "react";
import { cacheLife, unstable_cache } from "next/cache";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getEnv } from "@/lib/env";

// An allowlist, so the page stays hidden if a platform variable is missing.
const enabled =
  process.env.VERCEL_ENV === "preview" ||
  process.env.NODE_ENV !== "production" ||
  process.env.MOCK_UPSTREAM === "1";

// Regenerated whenever the module loads, so it changes on a cold start.
const instanceId = crypto.randomUUID().slice(0, 8);

const nwsHeaders = () => {
  const env = getEnv();
  return {
    "User-Agent": env.NWS_USER_AGENT,
    "API-Key": env.NWS_API_KEY,
    Accept: "application/geo+json",
  };
};

async function getRemoteStamp() {
  "use cache: remote";
  cacheLife("hours");
  return { cachedAt: new Date().toISOString(), cachedBy: instanceId };
}

const getUnstableStamp = unstable_cache(
  async () => new Date().toISOString(),
  ["probe-unstable-stamp"],
  { revalidate: 60 * 60 * 24 },
);

async function getUpstream() {
  try {
    const response = await fetch(
      "https://api.weather.gov/points/39.7456,-97.0892",
      { headers: nwsHeaders(), signal: AbortSignal.timeout(8000) },
    );
    const body = response.ok ? await response.json() : null;
    return {
      status: String(response.status),
      gridId: String(body?.properties?.gridId ?? "n/a"),
    };
  } catch (error) {
    return { status: `failed: ${(error as Error).name}`, gridId: "n/a" };
  }
}

// The fetch cache stores response headers, so a cached entry keeps reporting
// the `date` of the response that filled it.
async function getFetchCachedDate() {
  try {
    const response = await fetch(
      "https://api.weather.gov/points/38.8894,-77.0352",
      {
        headers: nwsHeaders(),
        cache: "force-cache",
        next: { revalidate: 60 * 60 * 24 },
        signal: AbortSignal.timeout(8000),
      },
    );
    return (
      response.headers.get("date") ?? `no date header (${response.status})`
    );
  } catch (error) {
    return `failed: ${(error as Error).name}`;
  }
}

async function Probe() {
  await connection();
  const [remote, unstableCachedAt, upstream, fetchCachedDate] =
    await Promise.all([
      getRemoteStamp(),
      getUnstableStamp(),
      getUpstream(),
      getFetchCachedDate(),
    ]);
  const rows = {
    "instance-id": instanceId,
    deployment: process.env.VERCEL_DEPLOYMENT_ID ?? "local",
    "cached-by": remote.cachedBy,
    "cached-at": remote.cachedAt,
    "unstable-cached-at": unstableCachedAt,
    "fetch-cached-date": fetchCachedDate,
    "upstream-status": upstream.status,
    "upstream-grid": upstream.gridId,
  };
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 font-mono text-sm">
      {Object.entries(rows).map(([name, value]) => (
        <div key={name} className="contents">
          <dt>{name}</dt>
          <dd data-testid={name}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function ProbePage() {
  if (!enabled) notFound();
  return (
    <main className="mx-auto w-full max-w-2xl p-6">
      <h1 className="mb-4 text-xl font-semibold">Milestone 0 probe</h1>
      <Suspense fallback={<p>Probing…</p>}>
        <Probe />
      </Suspense>
    </main>
  );
}
