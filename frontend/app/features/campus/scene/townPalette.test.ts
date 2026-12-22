import { readFileSync } from "node:fs";

import { type Color, Vector3 } from "three";
import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { ThemeManifestSchema } from "~/features/theme/schema";

import { palette, shade } from "./palette";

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

  it("town night stays readable", () => {
    // The baked top face of each wall colour, as the scene draws it (linear luminance).
    const walls = (["day", "dusk", "night"] as const).map((time) => {
      const pal = palette(campus, time);
      const top = shade(new Vector3(0, 1, 0), pal.light);
      const lum = (c: Color) => {
        const b = c.clone().multiply(top);
        return 0.2126 * b.r + 0.7152 * b.g + 0.0722 * b.b;
      };
      return { lib: lum(pal.lib.wall), mk: lum(pal.mk.wall) };
    });
    for (const id of ["lib", "mk"] as const) {
      const [day = 0, dusk = 0, night = 0] = walls.map((w) => w[id]);
      // Capped by scene.test.ts: darkness must be 1 at night, so the night top face stays at
      // luminance 0.2 or less, and a cool light on these warm walls lands just under that.
      expect(night / day, id).toBeGreaterThanOrEqual(0.19);
      expect(day, id).toBeGreaterThan(dusk);
      expect(dusk, id).toBeGreaterThan(night);
    }
  });
});
