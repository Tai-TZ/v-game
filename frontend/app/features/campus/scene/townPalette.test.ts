import { readFileSync } from "node:fs";

import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { ThemeManifestSchema } from "~/features/theme/schema";

const { campus } = v.parse(
  ThemeManifestSchema,
  JSON.parse(readFileSync("public/themes/town/manifest.json", "utf8")),
);

/** WCAG relative luminance (sRGB to linear), without the +0.05 of the contrast ratio. */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const s = parseInt(hex.slice(i, i + 2), 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const buildings = Object.entries({
  ...campus.buildings,
  landmark: campus.landmark,
});

/** Every `#`-prefixed string under `value`, with its dotted key. */
function colours(value: unknown, key: string): [string, string][] {
  if (typeof value === "string") return value.startsWith("#") ? [[key, value]] : [];
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([k, v]) => colours(v, `${key}.${k}`));
}

describe("town campus palette", () => {
  it("paths read against grass", () => {
    expect(luminance(campus.path) / luminance(campus.ground)).toBeGreaterThanOrEqual(1.35);
  });

  it.each(buildings)("%s: the roof reads as a roof", (_, { wall, roof }) => {
    expect(luminance(wall) / luminance(roof)).toBeGreaterThanOrEqual(1.8);
  });

  it("foliage is darker than the grass", () => {
    expect(luminance(campus.foliage)).toBeLessThan(luminance(campus.ground));
  });

  it("writes every colour as lowercase #rrggbb", () => {
    const all = colours(campus, "campus");
    expect(all.length).toBeGreaterThan(20);
    for (const [key, value] of all) expect(value, key).toMatch(/^#[0-9a-f]{6}$/);
  });
});
