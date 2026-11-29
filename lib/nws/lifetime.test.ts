import { describe, expect, it } from "vitest";
import { lifetime } from "./lifetime";

describe("lifetime", () => {
  it("expires an entry at the lifetime and refreshes it from the halfway point", () => {
    expect(lifetime(60)).toEqual({ stale: 60, revalidate: 30, expire: 60 });
  });

  it("caps the client-side stale time at 5 minutes", () => {
    expect(lifetime(86400)).toEqual({
      stale: 300,
      revalidate: 43200,
      expire: 86400,
    });
  });
});
