import { describe, expect, it } from "vitest";

import { caseTally } from "./caseCounts";
import { LEVEL_IDS, WATCHTOWER_IDS, testEnv } from "./test-fixtures";

describe("caseTally", () => {
  it("counts the star questions and the one that runs without a star", () => {
    expect(caseTally(testEnv("article-number-lookup").level)).toEqual({
      samples: 3,
      hidden: 7,
      trap: 2,
      stars: 12,
      unscored: 1,
      calls: 13,
    });
  });

  it("makes a call per question, scored or not, for every level the bench ships", () => {
    for (const id of [...LEVEL_IDS, ...WATCHTOWER_IDS]) {
      const { level } = testEnv(id);
      const counts = level.case_counts;
      const t = caseTally(level);
      expect(t.calls, id).toBe(counts.normal + counts.trap + counts.info);
      expect(t.samples + t.hidden + t.trap, id).toBe(t.stars);
      expect(t.stars + t.unscored, id).toBe(t.calls);
    }
  });
});
