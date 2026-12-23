import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { SIM_LEVELS, simLevel } from "./levels";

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
  });

  it("list the intake, the market's and both of the operations zone's levels, in zones.json's order", () => {
    expect(Object.keys(SIM_LEVELS)).toEqual([
      "library-intake",
      "history-compaction",
      "ops-rush-hour",
      "ops-control-room",
    ]);
  });

  it("open a known simulation in its own zone only", () => {
    expect(simLevel("operations", "ops-rush-hour")?.title).toBe("Giờ cao điểm");
    expect(simLevel("operations", "ops-control-room")?.title).toBe("Phòng điều khiển");
    expect(simLevel("library", "ops-control-room")).toBeNull();
    expect(simLevel("library", "ops-rush-hour")).toBeNull();
    expect(simLevel("operations", "grounded-citation")).toBeNull();
    expect(simLevel("operations", "constructor")).toBeNull();
    expect(simLevel(undefined, "ops-rush-hour")).toBeNull();
    expect(simLevel("library", "library-intake")?.title).toBe("Cổng nạp liệu");
    expect(simLevel("operations", "library-intake")).toBeNull();
    expect(simLevel("market", "history-compaction")?.title).toBe("Lịch sử phình to");
    expect(simLevel("market", "context-packing")).toBeNull();
  });
});
