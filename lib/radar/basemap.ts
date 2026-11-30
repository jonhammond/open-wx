import type { StyleSpecification } from "maplibre-gl";

// OpenFreeMap's `dark` style asks for the town and city dot as `circle-11`,
// but the sprite it ships names that icon `circle_11` (seen 2026-11-29).
// MapLibre then logs a missing-image warning and draws no dot.
const RENAMED_ICONS: Record<string, string> = { "circle-11": "circle_11" };

/** The same `icon-image` value with each misnamed icon renamed. */
function renameIcons(value: unknown): unknown {
  if (typeof value === "string") return RENAMED_ICONS[value] ?? value;
  if (Array.isArray(value)) return value.map(renameIcons);
  return value;
}

/** The basemap style with icon names that exist in its sprite. */
export function withSpriteIconNames(
  style: StyleSpecification,
): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) => {
      if (layer.type !== "symbol") return layer;
      const icon = layer.layout?.["icon-image"];
      if (icon === undefined) return layer;
      return {
        ...layer,
        layout: {
          ...layer.layout,
          "icon-image": renameIcons(icon) as typeof icon,
        },
      };
    }),
  };
}
