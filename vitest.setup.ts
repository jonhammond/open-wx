// Next's server bootstrap (node-environment-baseline) exposes AsyncLocalStorage
// as a global before any app code loads. `next/cache` reads it from there, so
// tests that call `unstable_cache` need the same global.
import { AsyncLocalStorage } from "node:async_hooks";

Object.assign(globalThis, { AsyncLocalStorage });
