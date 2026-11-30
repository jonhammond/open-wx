import { firstQuery } from "./resolve";

type Param = string | string[] | undefined;

const norm = (text: string) => text.trim().toLowerCase();

/**
 * The two queries of a comparison. `vs` is `null` unless both are non-blank
 * and differ. `generateMetadata` and the page both call this, so they pass
 * identical strings to `resolveLocationOnce`.
 */
export function compareQueries(
  q: Param,
  vs: Param,
): { q: string | undefined; vs: string | null } {
  const first = firstQuery(q);
  const second = firstQuery(vs);
  if (
    first === undefined ||
    second === undefined ||
    norm(first) === "" ||
    norm(second) === "" ||
    norm(first) === norm(second)
  ) {
    return { q: first, vs: null };
  }
  return { q: first, vs: second };
}
