import { describe, expect, it } from "vitest";
import {
  celsius,
  compass,
  fahrenheit,
  hectopascals,
  inchesOfMercury,
  kilometers,
  kmh,
  miles,
  mph,
  parseUnits,
  percent,
  unitSystem,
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
    expect(windText("NW", "9 to 18 mph", "us")).toBe("NW 9 to 18 mph");
  });

  it("converts a quantity", () => {
    expect(windText("S", q("wmoUnit:km_h-1", 16.0934), "us")).toBe("S 10 mph");
  });

  it("reads as calm at zero", () => {
    expect(windText("", q("wmoUnit:km_h-1", 0), "us")).toBe("Calm");
    expect(windText(null, "0 mph", "us")).toBe("Calm");
  });

  it("omits a missing direction", () => {
    expect(windText(null, "5 mph", "us")).toBe("5 mph");
  });

  it("is null without a speed", () => {
    expect(windText("N", null, "us")).toBeNull();
    expect(windText("N", q("wmoUnit:km_h-1", null), "us")).toBeNull();
  });
});

describe("metric converters", () => {
  it("celsius", () => {
    expect(celsius(q("wmoUnit:degF", 32))).toBe(0);
    expect(celsius(q("wmoUnit:degC", 7))).toBe(7);
    expect(celsius(q("wmoUnit:K", 7))).toBeNull();
    expect(celsius(null)).toBeNull();
  });
  it("kmh", () => {
    expect(kmh(q("wmoUnit:m_s-1", 10))).toBeCloseTo(36);
    expect(kmh(q("wmoUnit:km_h-1", 5))).toBe(5);
    expect(kmh(q("mi_h-1", 1))).toBeCloseTo(1.609344);
    expect(kmh(q("wmoUnit:K", 1))).toBeNull();
  });
  it("kilometers", () => {
    expect(kilometers(q("wmoUnit:m", 16093.44))).toBeCloseTo(16.09344);
    expect(kilometers(q("wmoUnit:K", 1))).toBeNull();
  });
  it("hectopascals", () => {
    expect(hectopascals(q("wmoUnit:Pa", 101325))).toBeCloseTo(1013.25);
    expect(hectopascals(q("wmoUnit:K", 1))).toBeNull();
  });
});

describe("parseUnits", () => {
  it("is si only for the exact string si", () => {
    expect(parseUnits("si")).toBe("si");
    expect(parseUnits("SI")).toBe("us");
    expect(parseUnits("us")).toBe("us");
    expect(parseUnits(undefined)).toBe("us");
    expect(parseUnits(["si", "us"])).toBe("us");
    expect(parseUnits("")).toBe("us");
  });
});

describe("unitSystem", () => {
  it("describes US customary", () => {
    const u = unitSystem("us");
    expect(u.labels).toEqual({
      temperature: "°F",
      speed: "mph",
      distance: "mi",
      pressure: "inHg",
    });
    expect(u.freezing).toBe(32);
    expect(u.axisStep).toBe(10);
    expect(u.pressureDecimals).toBe(2);
    expect(u.temperature(q("wmoUnit:degC", 0))).toBe(32);
  });
  it("describes metric", () => {
    const u = unitSystem("si");
    expect(u.labels).toEqual({
      temperature: "°C",
      speed: "km/h",
      distance: "km",
      pressure: "hPa",
    });
    expect(u.freezing).toBe(0);
    expect(u.axisStep).toBe(5);
    expect(u.pressureDecimals).toBe(0);
    expect(u.temperature(q("wmoUnit:degF", 32))).toBe(0);
  });
});

describe("windText metric", () => {
  it("converts a range and a single speed", () => {
    expect(windText("NW", "5 to 10 mph", "si")).toBe("NW 8 to 16 km/h");
    expect(windText("S", "10 mph", "si")).toBe("S 16 km/h");
  });
  it("keeps calm and unknown wording", () => {
    expect(windText(null, "0 mph", "si")).toBe("Calm");
    expect(windText("N", "Light and variable", "si")).toBe(
      "N Light and variable",
    );
  });
  it("converts a quantity", () => {
    expect(windText("S", q("wmoUnit:km_h-1", 16.4), "si")).toBe("S 16 km/h");
    expect(windText(null, q("wmoUnit:km_h-1", 0), "si")).toBe("Calm");
  });
});
