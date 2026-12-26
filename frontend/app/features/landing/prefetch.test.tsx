import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import * as v from "valibot";
import { afterEach, expect, it } from "vitest";

import { recordVisit } from "~/features/progress/visit";
import { ThemeProvider } from "~/features/theme/context";
import { parseThemeIndex, parseThemeManifest } from "~/features/theme/schema";
import { ZoneContentSchema } from "~/features/zones/schema";

import { CallToAction } from "./CallToAction";
import { Hero } from "./Hero";
import { InstructorsSection } from "./InstructorsSection";
import { LearningLoop } from "./LearningLoop";
import { ShiftDemo } from "./ShiftDemo";
import { ZonesSection } from "./ZonesSection";

const read = (...parts: string[]): unknown =>
  JSON.parse(readFileSync(path.resolve(process.cwd(), ...parts), "utf8"));

const { zones } = v.parse(
  ZoneContentSchema,
  read("..", "backend", "src", "vgame", "content", "data", "zones.json"),
);
const themes = parseThemeIndex(read("public", "themes", "index.json"));
const catalog = {
  themes,
  defaultId: themes[0]?.id ?? "",
  manifests: Object.fromEntries(
    themes.map(({ id }) => [id, parseThemeManifest(read("public", "themes", id, "manifest.json"))]),
  ),
};

const Site = createRoutesStub([
  {
    path: "/",
    Component: () => (
      <ThemeProvider catalog={catalog}>
        <Hero zones={zones} />
        <ShiftDemo />
        <ZonesSection zones={zones} />
        <LearningLoop />
        <InstructorsSection />
        <CallToAction />
      </ThemeProvider>
    ),
  },
  { path: "/play", Component: () => null },
  { path: "/play/so-on", Component: () => null },
  { path: "/play/:zoneId/:levelId", Component: () => null },
]);

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const preloads = () => document.querySelectorAll('link[rel="modulepreload"]').length;

it("fetches the page behind every link into the game as soon as a visitor means to open it", async () => {
  recordVisit("library", "chunk-tuning"); // brings out "Tiếp tục" in the hero
  render(<Site />);
  const links = screen
    .getAllByRole("link")
    .filter((link) => link.getAttribute("href")?.startsWith("/play"));
  // Hero 2, the notebook, the projector, the closing call 2, and each level open now.
  const open = zones
    .filter((zone) => zone.status === "open")
    .flatMap((zone) => zone.levels.filter((level) => level.status === "open"));
  expect(open.length).toBeGreaterThan(0);
  expect(links.map((link) => link.textContent)).toHaveLength(6 + open.length);

  const cold: (string | null)[] = [];
  for (const link of links) {
    expect(preloads()).toBe(0);
    fireEvent.focus(link);
    await waitFor(() => expect(preloads()).toBeGreaterThan(0), { timeout: 400 }).catch(() =>
      cold.push(link.textContent),
    );
    fireEvent.blur(link);
    await waitFor(() => expect(preloads()).toBe(0));
  }
  expect(cold).toEqual([]);
});
