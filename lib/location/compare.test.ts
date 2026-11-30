import { describe, expect, it } from "vitest";
import { compareQueries } from "./compare";

describe("compareQueries", () => {
  it("passes both queries through", () => {
    expect(compareQueries("Buffalo, NY", "80202")).toEqual({
      q: "Buffalo, NY",
      vs: "80202",
    });
  });
  it("uses the first value of an array", () => {
    expect(compareQueries(["a", "b"], ["c", "d"])).toEqual({ q: "a", vs: "c" });
  });
  it("has no compare when vs is missing or blank", () => {
    expect(compareQueries("a", undefined).vs).toBeNull();
    expect(compareQueries("a", "").vs).toBeNull();
    expect(compareQueries("a", "  \t").vs).toBeNull();
    expect(compareQueries("a", []).vs).toBeNull();
  });
  it("has no compare when q is missing or blank", () => {
    expect(compareQueries(undefined, "b")).toEqual({ q: undefined, vs: null });
    expect(compareQueries("  ", "b")).toEqual({ q: "  ", vs: null });
  });
  it("has no compare when vs equals q ignoring case and whitespace", () => {
    expect(compareQueries("Buffalo, NY", "  buffalo, ny ").vs).toBeNull();
  });
  it("keeps vs as given", () => {
    expect(compareQueries("a", " B ").vs).toBe(" B ");
  });
});
