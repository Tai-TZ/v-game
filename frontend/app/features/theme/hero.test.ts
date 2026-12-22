import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Read by path: the town pack is the brand-free default, so no brand theme id is spelled out here.
const town = join(process.cwd(), "public/themes/town");
const heroPath = join(town, "images/hero.svg");
const svg = readFileSync(heroPath, "utf8");

/** Every #rrggbb in a JSON value, at any depth. */
function hexes(value: unknown): string[] {
  if (typeof value === "string") return /^#[0-9a-f]{6}$/i.test(value) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(hexes);
  if (value && typeof value === "object") return Object.values(value).flatMap(hexes);
  return [];
}

function allowedColours(): Set<string> {
  const css = readFileSync(join(town, "theme.css"), "utf8");
  const ui = Array.from(css.matchAll(/--vg-[a-z-]+:\s*(#[0-9a-f]{6})\s*;/gi), (m) => String(m[1]));
  const manifest = JSON.parse(readFileSync(join(town, "manifest.json"), "utf8")) as {
    campus: unknown;
  };
  return new Set([...ui, ...hexes(manifest.campus)].map((hex) => hex.toLowerCase()));
}

describe("town hero", () => {
  it("stays small", () => {
    expect(statSync(heroPath).size).toBeLessThanOrEqual(12_000);
  });

  it.each([
    "<linearGradient",
    "<radialGradient",
    "<filter",
    "<image",
    "<script",
    "<style",
    "style=",
    "opacity",
  ])("has no %s", (needle) => {
    expect(svg).not.toContain(needle);
  });

  it("keeps the 1600 by 900 frame and stays presentational", () => {
    expect(svg).toMatch(/viewBox="0 0 1600 900"/);
    expect(svg).toContain('role="presentation"');
  });

  it("paints only with town palette colours", () => {
    const allowed = allowedColours();
    // Every paint value, not only hex ones, so a named colour or rgb() cannot slip past.
    const used = Array.from(svg.matchAll(/\b(?:fill|stroke)="([^"]*)"/g), (m) => String(m[1]));
    expect(used.length).toBeGreaterThan(0);
    // Lowercase hex only, matched exactly; "none" and pattern references are the exceptions.
    const stray = used.filter(
      (v) => v !== "none" && !/^url\(#[a-z]+\)$/.test(v) && !allowed.has(v),
    );
    expect(stray).toEqual([]);
  });
});
