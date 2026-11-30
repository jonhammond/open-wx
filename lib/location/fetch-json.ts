import { setTimeout as sleep } from "node:timers/promises";

/**
 * An upstream failure, as opposed to a miss. Messages never contain the query
 * or the response body, since a query can be a street address and errors are
 * logged.
 */
export class GeocodeError extends Error {
  override name = "GeocodeError";
}

export type FetchJsonOptions = {
  /** Sent as `User-Agent`. The NWS API key is never passed in here. */
  userAgent: string;
  timeoutMs?: number;
  /** Off for a lookup the caller can do without. Default: one retry. */
  retry?: boolean;
  /** Pause before the single retry. */
  retryDelayMs?: number;
  /**
   * Decides when each request is sent, the retry included. A rate-limited
   * provider passes its queue; the default sends at once.
   */
  schedule?: Schedule;
};

export type Schedule = <T>(send: () => Promise<T>) => Promise<T>;

/** One retry on 5xx or timeout, unless `retry` is off; every other failure throws at once. */
export async function fetchJson(
  url: URL,
  {
    userAgent,
    timeoutMs = 8000,
    retry = true,
    retryDelayMs = 1000,
    schedule = (send) => send(),
  }: FetchJsonOptions,
  provider: string,
): Promise<unknown> {
  let failure = "";
  for (let attempt = 0; attempt < (retry ? 2 : 1); attempt++) {
    if (attempt > 0 && retryDelayMs > 0) await sleep(retryDelayMs);
    try {
      // The timeout starts when the request is sent, not while it is queued.
      const response = await schedule(() =>
        fetch(url, {
          headers: { "User-Agent": userAgent, Accept: "application/json" },
          signal: AbortSignal.timeout(timeoutMs),
        }),
      );
      if (response.status >= 500) {
        failure = `status ${response.status}`;
        await response.body?.cancel();
        continue;
      }
      if (!response.ok) {
        throw new GeocodeError(
          `${provider} responded with status ${response.status}`,
        );
      }
      // Inside the try: the timeout signal also covers reading the body.
      return await response.json();
    } catch (error) {
      if (error instanceof GeocodeError) throw error;
      const name = error instanceof Error ? error.name : "unknown error";
      if (name === "TimeoutError") {
        failure = "timeout";
        continue;
      }
      if (name === "SyntaxError") {
        // No `cause`: a JSON parse error quotes the body.
        throw new GeocodeError(`${provider} response was not JSON`);
      }
      throw new GeocodeError(`${provider} request failed: ${name}`, {
        cause: error,
      });
    }
  }
  throw new GeocodeError(
    `${provider} request failed${retry ? " after a retry" : ""}: ${failure}`,
  );
}
