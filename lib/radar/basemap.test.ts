import type { StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { withSpriteIconNames } from "./basemap";

const style = (layers: StyleSpecification["layers"]): StyleSpecification => ({
  version: 8,
  sources: { openmaptiles: { type: "vector", url: "https://example.test" } },
  layers,
});

describe("withSpriteIconNames", () => {
  it("renames the misnamed dot inside an expression", () => {
    // The `place_town` layer of OpenFreeMap's dark style.
    const result = withSpriteIconNames(
      style([
        {
          id: "place_town",
          type: "symbol",
          source: "openmaptiles",
          layout: {
            "icon-image": ["step", ["zoom"], "circle-11", 9, ""],
            "text-field": "{name}",
          },
        },
      ]),
    );
    expect(result.layers[0].layout).toEqual({
      "icon-image": ["step", ["zoom"], "circle_11", 9, ""],
      "text-field": "{name}",
    });
  });

  it("renames a plain icon name", () => {
    const result = withSpriteIconNames(
      style([
        {
          id: "dot",
          type: "symbol",
          source: "openmaptiles",
          layout: { "icon-image": "circle-11" },
        },
      ]),
    );
    expect(result.layers[0].layout).toEqual({ "icon-image": "circle_11" });
  });

  it("leaves other icons, layers without an icon, and other layer types", () => {
    const layers: StyleSpecification["layers"] = [
      { id: "background", type: "background" },
      {
        id: "label",
        type: "symbol",
        source: "openmaptiles",
        layout: { "text-field": "{name}" },
      },
      {
        id: "city",
        type: "symbol",
        source: "openmaptiles",
        layout: { "icon-image": ["step", ["zoom"], "circle_11_black", 9, ""] },
      },
    ];
    expect(withSpriteIconNames(style(layers)).layers).toEqual(layers);
  });

  it("accepts a style with no layers", () => {
    expect(withSpriteIconNames(style([])).layers).toEqual([]);
  });
});
