import { describe, expect, it } from "vitest";

import type { LevelPageData } from "~/features/workbench/api";
import { starterBench } from "~/features/workbench/bench";
import { testEnv } from "~/features/workbench/test-fixtures";

import { meta } from "./play-level";

/** The tab's title for each thing `/play/:zoneId/:levelId` can show. */
const titleOf = (loaderData: LevelPageData) => {
  const tags = meta({ loaderData } as Parameters<typeof meta>[0]);
  return tags.find((tag): tag is { title: string } => "title" in tag)?.title;
};

describe("the level page's tab title", () => {
  it("is the level's own for a level that is ready", () => {
    const env = testEnv("grounded-citation");
    const starter = starterBench(env);
    if (!starter) throw new Error("L1 starter is not drawable");
    expect(titleOf({ kind: "ready", zoneId: "library", env, starter })).toBe(
      `${env.level.title} · V-Game`,
    );
  });

  it("is the level's own for a level that is still coming, not the generic one", () => {
    expect(
      titleOf({
        kind: "coming-soon",
        zoneId: "watchtower",
        level: { id: "poisoned-documents", title: "Tài liệu nhiễm độc", brief: "Sắp mở." },
      }),
    ).toBe("Tài liệu nhiễm độc · V-Game");
  });

  it("is the level's own for a simulation level", () => {
    expect(
      titleOf({
        kind: "simulation",
        level: {
          id: "ops-rush-hour",
          zoneId: "operations",
          title: "Giờ cao điểm",
          brief: "",
          concepts: [],
        },
      }),
    ).toBe("Giờ cao điểm · V-Game");
  });

  it("stays generic when there is no level to name", () => {
    expect(titleOf({ kind: "not-found", zoneId: "library" })).toBe("Màn chơi · V-Game");
    expect(titleOf({ kind: "error", zoneId: null })).toBe("Màn chơi · V-Game");
  });
});
