import { setupServer } from "msw/node";
import { handlers } from "./handlers";

// Runs inside the Next server process (started from instrumentation.ts when
// MOCK_UPSTREAM=1), because server-side fetches are invisible to page.route.
export const server = setupServer(...handlers);
