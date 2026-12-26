import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { SIM_LEVELS } from "./levels";
import { isSimRoute, loadSimLevel, SIM_ROUTES } from "./sim-routes";

interface SeedLevel {
  id: string;
  title: string;
  brief: string;
  concepts: string[];
  kind?: string;
}

/** zones.json, the one source of zone content (CLAUDE.md). */
const zones = (
  JSON.parse(
    readFileSync(
      path.resolve(process.cwd(), "..", "backend", "src", "vgame", "content", "data", "zones.json"),
      "utf8",
    ),
  ) as { zones: { id: string; levels: SeedLevel[] }[] }
).zones;

const seedSimulations = zones.flatMap((zone) =>
  zone.levels
    .filter((level) => level.kind === "simulation")
    .map((level) => ({
      id: level.id,
      zoneId: zone.id,
      title: level.title,
      brief: level.brief,
      concepts: level.concepts,
    })),
);

describe("the static simulation levels", () => {
  it("are exactly zones.json's simulation levels, field for field", () => {
    expect(seedSimulations.length).toBeGreaterThan(0);
    const mine = Object.entries(SIM_LEVELS).map(([id, level]) => ({ id, ...level }));
    expect(mine).toEqual(seedSimulations);
    expect(Object.entries(SIM_ROUTES).map(([id, route]) => ({ id, ...route }))).toEqual(
      seedSimulations.map(({ id, zoneId, title }) => ({ id, zoneId, title })),
    );
  });

  it("list every zone's simulations, in zones.json's order", () => {
    expect(Object.keys(SIM_LEVELS)).toEqual([
      "library-intake",
      "history-compaction",
      "context-packing",
      "model-routing",
      "ops-rush-hour",
      "ops-control-room",
    ]);
  });

  it("open a known simulation in its own zone only", async () => {
    for (const [id, { zoneId, title }] of Object.entries(SIM_ROUTES)) {
      const level = await loadSimLevel(zoneId, id);
      expect(level).toEqual({ id, ...SIM_LEVELS[id] });
      expect(level?.title).toBe(title);
      expect(isSimRoute("watchtower", id)).toBe(false);
    }
    expect(isSimRoute("operations", "grounded-citation")).toBe(false);
    expect(isSimRoute("operations", "constructor")).toBe(false);
    expect(isSimRoute(undefined, "ops-rush-hour")).toBe(false);
    expect(await loadSimLevel("operations", "library-intake")).toBeNull();
    expect(await loadSimLevel("market", "grounded-citation")).toBeNull();
  });
});
