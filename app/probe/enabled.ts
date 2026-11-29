// Diagnostics pages are served on preview deployments, in development, and in
// E2E runs only. An allowlist, so they stay hidden if a platform variable is
// missing.
export const probeEnabled =
  process.env.VERCEL_ENV === "preview" ||
  process.env.NODE_ENV !== "production" ||
  process.env.MOCK_UPSTREAM === "1";
