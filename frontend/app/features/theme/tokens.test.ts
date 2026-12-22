import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Packs are found on disk, so no brand theme id is spelled out in app/ (CI greps for it).
const root = join(process.cwd(), "public/themes");
const packs = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

function tokens(pack: string): Map<string, string> {
  const css = readFileSync(join(root, pack, "theme.css"), "utf8");
  return new Map(
    Array.from(css.matchAll(/(--vg-[a-z-]+):\s*([^;]+);/g), (m) => [
      String(m[1]),
      String(m[2]).trim(),
    ]),
  );
}

/** WCAG 2.x relative luminance of #rrggbb. */
function luminance(hex: string): number {
  const channel = (at: number) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function ratio(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const HEX = /^#[0-9a-f]{6}$/i;

/** [foreground, background, minimum]: 4.5 for text, 3 for the edges of UI components. */
const PAIRS: [string, string, number][] = [];
function pairs(fgs: string[], bgs: string[], min: number) {
  for (const fg of fgs) for (const bg of bgs) PAIRS.push([fg, bg, min]);
}
pairs(["text", "text-muted"], ["canvas", "surface", "subtle"], 4.5);
pairs(["on-brand"], ["brand", "brand-strong"], 4.5);
pairs(["brand", "accent"], ["canvas", "surface"], 4.5);
pairs(["text"], ["highlight"], 4.5);
pairs(["edge", "border-strong"], ["canvas", "surface"], 3);
for (const status of ["success", "warning", "danger"]) {
  pairs([status], ["canvas", `${status}-tint`], 4.5);
}

describe("theme tokens", () => {
  it("finds the town pack and at least one other", () => {
    expect(packs).toContain("town");
    expect(packs.length).toBeGreaterThan(1);
  });

  it("declares the same tokens in every pack", () => {
    const town = [...tokens("town").keys()].sort();
    for (const pack of packs) expect([...tokens(pack).keys()].sort(), pack).toEqual(town);
  });

  it.each(packs)("meets WCAG AA contrast in %s", (pack) => {
    const values = tokens(pack);
    const failures: string[] = [];
    for (const [fg, bg, min] of PAIRS) {
      const a = values.get(`--vg-${fg}`);
      const b = values.get(`--vg-${bg}`);
      if (a === undefined || b === undefined) {
        failures.push(`${fg} on ${bg}: token missing`);
        continue;
      }
      // var() and rgb(... / a) have no contrast of their own to check.
      if (!HEX.test(a) || !HEX.test(b)) continue;
      const got = ratio(a, b);
      if (got < min) failures.push(`${fg} ${a} on ${bg} ${b}: ${got.toFixed(2)} < ${min}`);
    }
    expect(failures).toEqual([]);
  });
});
