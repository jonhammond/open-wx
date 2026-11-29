import { describe, expect, it } from "vitest";
import type { Geocoder, GeocodeQuery, GeocodeResult } from "./geocode";
import { resolveLocation } from "./resolve";

const buffalo = { lat: 42.8867, lon: -78.8784, name: "Buffalo, New York" };
const springfield = {
  lat: 39.799,
  lon: -89.644,
  name: "Springfield, Illinois",
};

/** A hand-written Geocoder that records what it was asked. */
function fakeGeocoder(result: GeocodeResult | Error) {
  const queries: GeocodeQuery[] = [];
  const geocoder: Geocoder = {
    async geocode(query) {
      queries.push(query);
      if (result instanceof Error) throw result;
      return result;
    },
  };
  return { geocoder, queries };
}

const ok: GeocodeResult = {
  status: "ok",
  place: buffalo,
  alternatives: [springfield],
};

describe("resolveLocation", () => {
  it("returns empty for a missing query without geocoding", async () => {
    const { geocoder, queries } = fakeGeocoder(ok);

    expect(await resolveLocation(undefined, geocoder)).toEqual({
      status: "empty",
    });
    expect(await resolveLocation("   ", geocoder)).toEqual({ status: "empty" });
    expect(queries).toEqual([]);
  });

  it("returns no-match for an over-long query without geocoding", async () => {
    const { geocoder, queries } = fakeGeocoder(ok);

    expect(await resolveLocation("a".repeat(201), geocoder)).toEqual({
      status: "no-match",
    });
    expect(queries).toEqual([]);
  });

  it("uses coordinates directly, with no name and no geocoder call", async () => {
    const { geocoder, queries } = fakeGeocoder(ok);

    expect(await resolveLocation("42.886449, -78.878369", geocoder)).toEqual({
      status: "ok",
      lat: 42.8864,
      lon: -78.8784,
      name: null,
      alternatives: [],
    });
    expect(queries).toEqual([]);
  });

  it("geocodes a ZIP as a ZIP query", async () => {
    const { geocoder, queries } = fakeGeocoder(ok);

    await resolveLocation("14201-1234", geocoder);

    expect(queries).toEqual([{ kind: "zip", value: "14201" }]);
  });

  it("geocodes free text with the normalized query", async () => {
    const { geocoder, queries } = fakeGeocoder(ok);

    await resolveLocation("  Buffalo,   NY ", geocoder);

    expect(queries).toEqual([{ kind: "text", value: "buffalo, ny" }]);
  });

  it("returns the top place and the alternatives", async () => {
    const { geocoder } = fakeGeocoder(ok);

    expect(await resolveLocation("buffalo", geocoder)).toEqual({
      status: "ok",
      lat: 42.8867,
      lon: -78.8784,
      name: "Buffalo, New York",
      alternatives: [springfield],
    });
  });

  it("returns no-match when the geocoder finds nothing", async () => {
    const { geocoder } = fakeGeocoder({ status: "no-match" });

    expect(await resolveLocation("zzzzqqqq", geocoder)).toEqual({
      status: "no-match",
    });
  });

  it("lets a geocoder failure throw, so it reaches the error boundary", async () => {
    const failure = new Error("upstream down");
    const { geocoder } = fakeGeocoder(failure);

    await expect(resolveLocation("buffalo", geocoder)).rejects.toBe(failure);
  });
});
