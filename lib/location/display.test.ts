import { describe, expect, it } from "vitest";
import {
  coordinateLabel,
  coordinateQuery,
  geolocationQuery,
  placeHeading,
  queryHref,
  shortenQuery,
} from "./display";
import { parseQuery } from "./parse";

describe("geolocationQuery", () => {
  it("rounds a browser position to 3 decimals", () => {
    expect(geolocationQuery(42.88645, -78.87837)).toBe("42.886,-78.878");
  });

  it("never writes a negative zero", () => {
    expect(geolocationQuery(-0.0001, 0.0004)).toBe("0,0");
  });

  it("produces a value parseQuery reads back as coordinates", () => {
    expect(parseQuery(geolocationQuery(61.21806, -149.90028))).toEqual({
      kind: "coordinates",
      lat: 61.218,
      lon: -149.9,
    });
  });
});

describe("coordinateQuery", () => {
  it("joins the pair without a space, so it round-trips through ?q=", () => {
    expect(coordinateQuery(42.8864, -78.8784)).toBe("42.8864,-78.8784");
    expect(parseQuery(coordinateQuery(42.8864, -78.8784))).toEqual({
      kind: "coordinates",
      lat: 42.8864,
      lon: -78.8784,
    });
  });
});

describe("coordinateLabel", () => {
  it("formats the pair for display", () => {
    expect(coordinateLabel(42.8864, -78.8784)).toBe("42.8864, -78.8784");
  });
});

describe("placeHeading", () => {
  const at = { lat: 42.8864, lon: -78.8784 };

  it("splits a geocoder display name into a title and the rest", () => {
    expect(
      placeHeading(
        { ...at, name: "Buffalo, Erie County, New York, United States" },
        null,
      ),
    ).toEqual({
      title: "Buffalo",
      detail: "Erie County, New York, United States",
    });
  });

  it("returns no detail for a one-part name", () => {
    expect(placeHeading({ ...at, name: "Guam" }, null)).toEqual({
      title: "Guam",
      detail: null,
    });
  });

  it("prefers the geocoder name over the /points place", () => {
    expect(
      placeHeading(
        { ...at, name: "Buffalo, New York" },
        { city: "Cheektowaga", state: "NY" },
      ).title,
    ).toBe("Buffalo");
  });

  it("uses the /points place for coordinate input", () => {
    expect(
      placeHeading({ ...at, name: null }, { city: "Buffalo", state: "NY" }),
    ).toEqual({ title: "Buffalo, NY", detail: null });
  });

  it("falls back to the coordinates when there is no place", () => {
    expect(placeHeading({ ...at, name: null }, null)).toEqual({
      title: "42.8864, -78.8784",
      detail: null,
    });
  });
});

describe("shortenQuery", () => {
  it("trims and collapses whitespace", () => {
    expect(shortenQuery("  qwertyville,   zz ")).toBe("qwertyville, zz");
  });

  it("uses the first value of a repeated param", () => {
    expect(shortenQuery(["first", "second"])).toBe("first");
  });

  it("cuts a long value and marks the cut", () => {
    const shown = shortenQuery("x".repeat(500));
    expect(shown).toBe(`${"x".repeat(80)}…`);
  });

  it("returns an empty string for a missing value", () => {
    expect(shortenQuery(undefined)).toBe("");
  });
});

describe("queryHref", () => {
  it("encodes the value into ?q=", () => {
    expect(queryHref("Buffalo, NY")).toBe("/?q=Buffalo%2C%20NY");
    expect(queryHref("a&b=c#d")).toBe("/?q=a%26b%3Dc%23d");
  });
});
