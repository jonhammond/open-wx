export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Fail fast: a missing NWS_USER_AGENT or NWS_API_KEY stops the server here.
  const { getEnv } = await import("./lib/env");
  const env = getEnv();

  if (env.MOCK_UPSTREAM) {
    if (process.env.VERCEL) {
      throw new Error(
        "MOCK_UPSTREAM must not be set on a deployed environment.",
      );
    }
    const { server } = await import("./e2e/mocks/server");
    // "error": an E2E run can never reach live NWS or Nominatim.
    server.listen({ onUnhandledFrame: "error" });
  }
}
