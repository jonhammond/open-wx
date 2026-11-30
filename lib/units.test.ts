import { describe, expect, it } from "vitest";
import {
  compass,
  fahrenheit,
  inchesOfMercury,
  miles,
  mph,
  percent,
  windText,
} from "./units";

const q = (unitCode: string, value: number | null) => ({ unitCode, value });

describe("fahrenheit", () => {
  it("converts Celsius", () => {
    expect(fahrenheit(q("wmoUnit:degC", 0))).toBe(32);
    expect(fahrenheit(q("wmoUnit:degC", 9))).toBeCloseTo(48.2);
    expect(fahrenheit(q("wmoUnit:degC", -40))).toBe(-40);
  });

  it("passes Fahrenheit through", () => {
    expect(fahrenheit(q("wmoUnit:degF", 52))).toBe(52);
  });

  it("accepts the older unit prefixes", () => {
    expect(fahrenheit(q("unit:degC", 100))).toBe(212);
    expect(fahrenheit(q("degC", 100))).toBe(212);
  });

  it("is null for a missing reading, a missing quantity, or another unit", () => {
    expect(fahrenheit(q("wmoUnit:degC", null))).toBeNull();
    expect(fahrenheit(null)).toBeNull();
    expect(fahrenheit(q("wmoUnit:K", 280))).toBeNull();
  });
});

describe("mph", () => {
  it("converts km/h and m/s", () => {
    expect(mph(q("wmoUnit:km_h-1", 11.124))).toBeCloseTo(6.912, 3);
    expect(mph(q("wmoUnit:m_s-1", 10))).toBeCloseTo(22.369, 3);
  });

  it("is null for a missing reading or another unit", () => {
    expect(mph(q("wmoUnit:km_h-1", null))).toBeNull();
    expect(mph(q("wmoUnit:kn", 10))).toBeNull();
  });
});

describe("miles", () => {
  it("converts meters", () => {
    expect(miles(q("wmoUnit:m", 16093.44))).toBeCloseTo(10);
  });

  it("is null for another unit", () => {
    expect(miles(q("wmoUnit:km", 16))).toBeNull();
  });
});

describe("inchesOfMercury", () => {
  it("converts pascals", () => {
    expect(inchesOfMercury(q("wmoUnit:Pa", 100812.79))).toBeCloseTo(29.77, 2);
  });

  it("is null for another unit", () => {
    expect(inchesOfMercury(q("wmoUnit:hPa", 1008))).toBeNull();
  });
});

describe("percent", () => {
  it("passes a percentage through", () => {
    expect(percent(q("wmoUnit:percent", 66.07))).toBe(66.07);
  });

  it("is null for a missing reading or another unit", () => {
    expect(percent(q("wmoUnit:percent", null))).toBeNull();
    expect(percent(q("wmoUnit:m", 3))).toBeNull();
  });
});

describe("compass", () => {
  it.each([
    [0, "N"],
    [360, "N"],
    [11, "N"],
    [12, "NNE"],
    [45, "NE"],
    [90, "E"],
    [120, "ESE"],
    [180, "S"],
    [225, "SW"],
    [270, "W"],
    [315, "NW"],
    [349, "N"],
    [-90, "W"],
  ])("%d degrees is %s", (degrees, point) => {
    expect(compass(degrees)).toBe(point);
  });
});

describe("windText", () => {
  it("keeps the forecast's own wording", () => {
    expect(windText("NW", "9 to 18 mph")).toBe("NW 9 to 18 mph");
  });

  it("converts a quantity", () => {
    expect(windText("S", q("wmoUnit:km_h-1", 16.0934))).toBe("S 10 mph");
  });

  it("reads as calm at zero", () => {
    expect(windText("", q("wmoUnit:km_h-1", 0))).toBe("Calm");
    expect(windText(null, "0 mph")).toBe("Calm");
  });

  it("omits a missing direction", () => {
    expect(windText(null, "5 mph")).toBe("5 mph");
  });

  it("is null without a speed", () => {
    expect(windText("N", null)).toBeNull();
    expect(windText("N", q("wmoUnit:km_h-1", null))).toBeNull();
  });
});
