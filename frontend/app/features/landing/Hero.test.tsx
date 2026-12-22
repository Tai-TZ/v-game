import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { ThemeProvider } from "~/features/theme/context";
import { parseThemeIndex, parseThemeManifest } from "~/features/theme/schema";

import { Hero } from "./Hero";

const read = (...parts: string[]): unknown =>
  JSON.parse(readFileSync(path.resolve(process.cwd(), ...parts), "utf8"));

const themes = parseThemeIndex(read("public", "themes", "index.json"));
const catalog = {
  themes,
  defaultId: themes[0]?.id ?? "",
  manifests: Object.fromEntries(
    themes.map(({ id }) => [id, parseThemeManifest(read("public", "themes", id, "manifest.json"))]),
  ),
};

function show() {
  const router = createMemoryRouter([{ path: "*", element: <Hero zones={[]} /> }]);
  const { container } = render(
    <ThemeProvider catalog={catalog}>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
  return container;
}

/** The text column ends at most 59 % across: max-w-xl inside max-w-6xl at the lg minimum, 1024 px. */
const COLUMN_END = 0.59;

/**
 * Ink opacity of a `from-ink from-A% via-ink/B via-C% to-transparent` scrim at position x (0..1).
 * Throws when the classes do not spell that shape, so a rewrite cannot pass unread.
 */
function inkAt(classes: string[], x: number): number {
  const pick = (re: RegExp) => {
    const found = classes.map((c) => re.exec(c)).find(Boolean);
    if (!found) throw new Error(`scrim class ${re.source} is missing`);
    return Number(found[1]);
  };
  if (!classes.includes("from-ink") || !classes.includes("to-transparent")) {
    throw new Error("scrim must run from solid ink to clear");
  }
  const fromAt = pick(/^from-(\d+)%$/) / 100;
  const via = pick(/^via-ink\/(\d+)$/) / 100;
  const viaAt = pick(/^via-(\d+)%$/) / 100;
  if (x <= fromAt) return 1;
  if (x <= viaAt) return 1 - ((1 - via) * (x - fromAt)) / (viaAt - fromAt);
  return via * (1 - (x - viaAt) / (1 - viaAt));
}

afterEach(cleanup);

describe("Hero", () => {
  it("keeps the theme's alt text and loads the art first", () => {
    const container = show();
    const art = container.querySelector("img[data-hero-art]");
    expect(art?.getAttribute("alt")).toBe(catalog.manifests[catalog.defaultId]?.hero.alt);
    expect(art?.getAttribute("fetchpriority")).toBe("high");
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  });

  it("shows the art as an unscrimmed band below lg", () => {
    const container = show();
    const classes = container.querySelector("[data-hero-scrim]")?.className.split(/\s+/) ?? [];
    // Hidden by default, shown only from lg: the narrow layout puts the text on solid ink.
    expect(classes).toContain("hidden");
    expect(classes).toContain("lg:block");
    const art = container.querySelector("img[data-hero-art]")?.className.split(/\s+/) ?? [];
    expect(art).toContain("aspect-video");
    expect(art).toContain("lg:size-full");
  });

  it("keeps the whole text column on at least 85 % ink from lg", () => {
    const container = show();
    const classes = container.querySelector("[data-hero-scrim]")?.className.split(/\s+/) ?? [];
    const lowest = Math.min(
      ...Array.from({ length: 60 }, (_, i) => inkAt(classes, (i / 59) * COLUMN_END)),
    );
    expect(lowest).toBeGreaterThanOrEqual(0.85);
    // And it does clear past the column, so the art on the right reads.
    expect(inkAt(classes, 0.85)).toBeLessThan(0.4);
  });
});
