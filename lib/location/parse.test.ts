import { describe, expect, it } from "vitest";
import { MAX_QUERY_LENGTH, parseQuery } from "./parse";

describe("parseQuery", () => {
  describe("empty input", () => {
    it.each([undefined, "", "   ", "\t\n"])("treats %j as empty", (input) => {
      expect(parseQuery(input)).toEqual({ kind: "empty" });
    });

    it("treats an empty repeated param as empty", () => {
      expect(parseQuery([])).toEqual({ kind: "empty" });
    });
  });

  describe("coordinates", () => {
    it("parses lat,lon", () => {
      expect(parseQuery("42.8864,-78.8784")).toEqual({
        kind: "coordinates",
        lat: 42.8864,
        lon: -78.8784,
      });
    });

    it("allows whitespace around the values and the comma", () => {
      expect(parseQuery("  42.8864 ,  -78.8784 ")).toEqual({
        kind: "coordinates",
        lat: 42.8864,
        lon: -78.8784,
      });
    });

    it("parses integer coordinates", () => {
      expect(parseQuery("40,-105")).toEqual({
        kind: "coordinates",
        lat: 40,
        lon: -105,
      });
    });

    it("rounds to 4 decimals, the precision /points accepts", () => {
      expect(parseQuery("42.886449,-78.878369")).toEqual({
        kind: "coordinates",
        lat: 42.8864,
        lon: -78.8784,
      });
    });

    it("never produces negative zero", () => {
      const parsed = parseQuery("-0.00001,-0.00001");
      expect(parsed).toEqual({ kind: "coordinates", lat: 0, lon: 0 });
    });

    it("accepts the range limits", () => {
      expect(parseQuery("90,-180")).toEqual({
        kind: "coordinates",
        lat: 90,
        lon: -180,
      });
      expect(parseQuery("-90,180")).toEqual({
        kind: "coordinates",
        lat: -90,
        lon: 180,
      });
    });

    it.each(["90.0001,0", "-91,0", "0,180.0001", "0,-181"])(
      "sends the out-of-range pair %j to the geocoder as text",
      (input) => {
        expect(parseQuery(input)).toEqual({ kind: "text", value: input });
      },
    );

    it.each(["42.88;-78.87", "42.88 -78.87", "42.,-78", "+42,-78", "1,2,3"])(
      "does not treat %j as coordinates",
      (input) => {
        expect(parseQuery(input).kind).toBe("text");
      },
    );
  });

  describe("ZIP codes", () => {
    it("parses a 5-digit ZIP", () => {
      expect(parseQuery("14201")).toEqual({ kind: "zip", value: "14201" });
    });

    it("trims surrounding whitespace", () => {
      expect(parseQuery(" 14201 ")).toEqual({ kind: "zip", value: "14201" });
    });

    it("keeps leading zeros", () => {
      expect(parseQuery("00601")).toEqual({ kind: "zip", value: "00601" });
    });

    it("reduces ZIP+4 to the 5-digit ZIP", () => {
      expect(parseQuery("14201-1234")).toEqual({ kind: "zip", value: "14201" });
    });

    it.each(["1420", "142011", "14201-12", "14201 1234"])(
      "does not treat %j as a ZIP",
      (input) => {
        expect(parseQuery(input).kind).toBe("text");
      },
    );
  });

  describe("free text", () => {
    it("lowercases and collapses whitespace, so equal queries share a cache key", () => {
      expect(parseQuery("  Buffalo,   NY ")).toEqual({
        kind: "text",
        value: "buffalo, ny",
      });
      expect(parseQuery("buffalo,\tny")).toEqual({
        kind: "text",
        value: "buffalo, ny",
      });
    });

    it("applies Unicode compatibility normalization", () => {
      // Full-width letters and a non-breaking space.
      expect(parseQuery("Ｂｕｆｆａｌｏ NY")).toEqual({
        kind: "text",
        value: "buffalo ny",
      });
    });

    it("keeps a street address intact", () => {
      expect(parseQuery("1 Niagara Sq, Buffalo, NY 14202")).toEqual({
        kind: "text",
        value: "1 niagara sq, buffalo, ny 14202",
      });
    });

    it("uses the first value of a repeated param", () => {
      expect(parseQuery(["Denver", "Boston"])).toEqual({
        kind: "text",
        value: "denver",
      });
    });
  });

  describe("length cap", () => {
    it("accepts input at the cap", () => {
      const input = "a".repeat(MAX_QUERY_LENGTH);
      expect(parseQuery(input)).toEqual({ kind: "text", value: input });
    });

    it("rejects input over the cap", () => {
      expect(parseQuery("a".repeat(MAX_QUERY_LENGTH + 1))).toEqual({
        kind: "too-long",
      });
    });

    it("measures the cap after trimming", () => {
      const input = `  ${"a".repeat(MAX_QUERY_LENGTH)}  `;
      expect(parseQuery(input).kind).toBe("text");
    });

    it("caps at 200 characters", () => {
      expect(MAX_QUERY_LENGTH).toBe(200);
    });
  });
});
