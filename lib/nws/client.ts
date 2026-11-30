import type { z } from "zod";
import { getEnv } from "@/lib/env";

const BASE_URL = "https://api.weather.gov";

/** The header name in the spec's `apiKeyAuth` scheme (OpenAPI 3.12.2). */
const API_KEY_HEADER = "API-Key";

/**
 * An unexpected upstream failure. Messages name the resource (`points`,
 * `gridpoints`, ...) and never the full path, the body, or the API key: a path
 * carries the visitor's coordinates and errors are logged.
 */
const HTTP_DIGEST = /^nws-http-(\d{3})-/;
let httpFailures = 0;

export class NwsError extends Error {
  override name = "NwsError";
  /** Status of the last response; unset for a timeout or a network failure. */
  readonly status?: number;
  /**
   * Set for an HTTP failure only, and unique per failure. An error thrown
   * inside a `'use cache'` function reaches the caller as a generic `Error`:
   * the class, `status`, and the message are gone and only `digest` is kept.
   * Next uses a digest it is given instead of generating one, so this carries
   * the status across that boundary. Read it with `httpStatusOf`.
   */
  readonly digest?: string;

  constructor(message: string, options?: { status?: number; cause?: unknown }) {
    super(message, { cause: options?.cause });
    this.status = options?.status;
    if (this.status !== undefined) {
      this.digest = `nws-http-${this.status}-${(httpFailures += 1)}`;
    }
  }
}

/**
 * The HTTP status behind an NWS failure, on either side of a `'use cache'`
 * boundary. Undefined for a timeout, a network failure, or any other error.
 */
export function httpStatusOf(error: unknown): number | undefined {
  if (error instanceof NwsError) return error.status;
  const digest =
    error instanceof Error ? (error as { digest?: unknown }).digest : undefined;
  const match = typeof digest === "string" ? HTTP_DIGEST.exec(digest) : null;
  return match ? Number(match[1]) : undefined;
}

export type NwsClientOptions = {
  userAgent: string;
  /** Secret. Sent as `API-Key`; never logged or put in an error. */
  apiKey: string;
  timeoutMs?: number;
  warn?: (message: string) => void;
};

export interface NwsClient {
  /** `path` starts with `/` and may carry a query string. */
  get<T>(path: string, schema: z.ZodType<T>): Promise<T>;
}

type Attempt =
  | { outcome: "ok"; body: unknown }
  // Worth one more try: a 5xx or a timeout.
  | { outcome: "transient"; reason: string; status?: number }
  // 401 or 403: the key may be what NWS is rejecting.
  | { outcome: "rejected"; status: number };

export function createNwsClient({
  userAgent,
  apiKey,
  timeoutMs = 8000,
  warn = console.warn,
}: NwsClientOptions): NwsClient {
  async function attempt(
    path: string,
    resource: string,
    withKey: boolean,
  ): Promise<Attempt> {
    try {
      const response = await fetch(BASE_URL + path, {
        headers: {
          "User-Agent": userAgent,
          Accept: "application/geo+json",
          ...(withKey ? { [API_KEY_HEADER]: apiKey } : {}),
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const { status } = response;
      if (status >= 500 || status === 401 || status === 403) {
        await response.body?.cancel();
        return status >= 500
          ? { outcome: "transient", reason: `status ${status}`, status }
          : { outcome: "rejected", status };
      }
      if (!response.ok) {
        throw new NwsError(`NWS ${resource} responded with status ${status}`, {
          status,
        });
      }
      // Inside the try: the timeout signal also covers reading the body.
      return { outcome: "ok", body: await response.json() };
    } catch (error) {
      if (error instanceof NwsError) throw error;
      const name = error instanceof Error ? error.name : "unknown error";
      if (name === "TimeoutError") {
        return { outcome: "transient", reason: "timeout" };
      }
      if (name === "SyntaxError") {
        // No `cause`: a JSON parse error quotes the body.
        throw new NwsError(`NWS ${resource} response was not JSON`);
      }
      throw new NwsError(`NWS ${resource} request failed: ${name}`, {
        cause: error,
      });
    }
  }

  /** At most one retry on 5xx or timeout, plus one keyless retry on 401/403. */
  async function request(path: string, resource: string): Promise<unknown> {
    let withKey = true;
    let retried = false;
    for (;;) {
      const result = await attempt(path, resource, withKey);
      if (result.outcome === "ok") return result.body;

      if (result.outcome === "rejected") {
        if (!withKey) {
          throw new NwsError(
            `NWS ${resource} responded with status ${result.status}`,
            { status: result.status },
          );
        }
        // NWS does not validate keys today. If it starts to, a self-chosen
        // value may be refused while a keyless request still passes.
        warn(
          `NWS ${resource} responded with status ${result.status}; retrying without the ${API_KEY_HEADER} header`,
        );
        withKey = false;
        continue;
      }

      if (retried) {
        throw new NwsError(
          `NWS ${resource} request failed after a retry: ${result.reason}`,
          { status: result.status },
        );
      }
      retried = true;
    }
  }

  return {
    async get(path, schema) {
      const resource = path.split(/[/?]/)[1] ?? "";
      const parsed = schema.safeParse(await request(path, resource));
      if (!parsed.success) {
        const paths = parsed.error.issues.map((issue) => issue.path.join("."));
        throw new NwsError(
          `NWS ${resource} response did not match the schema at: ${[...new Set(paths)].join(", ") || "(root)"}`,
        );
      }
      return parsed.data;
    },
  };
}

let defaultClient: NwsClient | undefined;

/** Server-only. The client identified by `NWS_USER_AGENT` and `NWS_API_KEY`. */
export function getNwsClient(): NwsClient {
  if (!defaultClient) {
    const env = getEnv();
    defaultClient = createNwsClient({
      userAgent: env.NWS_USER_AGENT,
      apiKey: env.NWS_API_KEY,
    });
  }
  return defaultClient;
}
