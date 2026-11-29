import { z } from "zod";

const required = z.string().trim().min(1);

const schema = z.object({
  // Identifies this app to NWS and Nominatim: "(app-domain, contact-address)".
  NWS_USER_AGENT: required.refine((value) => !/[<>]/.test(value)),
  // Sent as the `API-Key` header on NWS requests. Secret: never log it.
  NWS_API_KEY: required,
  // "1" serves upstream requests from MSW fixtures (E2E runs only).
  MOCK_UPSTREAM: z
    .string()
    .optional()
    .transform((value) => value === "1"),
});

export type Env = z.infer<typeof schema>;

/**
 * Validates server environment variables. The error names the offending
 * variables only; values never appear in it, since one of them is a secret.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  const names = [
    ...new Set(result.error.issues.map((issue) => String(issue.path[0]))),
  ];
  throw new Error(
    `Missing or invalid environment variables: ${names.join(", ")}. ` +
      "See .env.example.",
  );
}

let cached: Env | undefined;

/** Server-only. Validated once per process; instrumentation.ts calls it at startup. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
