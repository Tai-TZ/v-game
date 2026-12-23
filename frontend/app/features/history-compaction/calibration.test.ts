import { describe, expect, it } from "vitest";

import { FIELDS, KEEP_MAX, STARTER, WORKED_EXAMPLE, type HistoryConfig } from "./config";
import { gradeHistory, gradeVariant, SAMPLE } from "./grade";
import { play } from "./simulate";

/** The gate the numbers of the level must hold (history-compaction.md §7). */
const like = (change: Partial<HistoryConfig>): HistoryConfig => ({ ...WORKED_EXAMPLE, ...change });
const stars = (change: Partial<HistoryConfig>) => gradeHistory(like(change)).grade.stars;

describe("the calibration of Lịch sử phình to", () => {
  it("gives the worked example 3 stars, on the hidden conversations and the variant", () => {
    expect(gradeHistory(WORKED_EXAMPLE).grade.stars).toBe(3);
    expect(gradeVariant(WORKED_EXAMPLE).grade.stars).toBe(3);
  });

  it("has a second way to 3 stars, so the answer is not one exact number", () => {
    expect(stars({ keep: 4 })).toBe(3);
    expect(gradeVariant(like({ keep: 4 })).grade.stars).toBe(3);
  });

  it("starts on the story's incident: the crew is sent to the old yard", () => {
    const view = gradeHistory(STARTER);
    expect(view.grade.stars).toBe(0);
    expect(view.diagnosis.map((d) => d.kind)).toEqual(["field", "file", "old"]);
    expect(play(SAMPLE, STARTER).answers.find((a) => a.turn === 27)?.outcome).toBe("cu");
  });

  it("fails star 1 by sending everything: the box overflows and the oldest turns go", () => {
    const view = gradeHistory(like({ strategy: "noi_het" }));
    expect(view.grade.stars).toBe(0);
    expect(view.diagnosis.map((d) => d.kind)).toEqual(["cut", "full"]);
    expect(play(SAMPLE, like({ strategy: "noi_het" })).answers[4]?.outcome).toBe("quen");
  });

  it("never passes star 1 by only keeping the last turns, however many", () => {
    for (let keep = 0; keep <= KEEP_MAX; keep += 1)
      for (const trigger of ["moi_luot", 50, 70, 90] as const)
        expect(stars({ strategy: "giu_cuoi", keep, trigger }), `${keep} ${trigger}`).toBe(0);
  });

  it("fails star 1 without any one of the four kinds of note", () => {
    for (const field of WORKED_EXAMPLE.fields) {
      const view = gradeHistory(like({ fields: WORKED_EXAMPLE.fields.filter((f) => f !== field) }));
      expect(view.grade.s1, field).toBe(false);
      expect(view.diagnosis[0], field).toEqual({ kind: "field", fields: [field] });
    }
  });

  it("answers with old news when only the correction is left out", () => {
    const view = gradeHistory(like({ fields: ["quyet_dinh", "rang_buoc", "cau_hoi_mo"] }));
    expect(view.totals.old).toBeGreaterThan(0);
    expect(view.diagnosis.map((d) => d.kind)).toContain("old");
  });

  it("needs three turns word for word, for the files asked about again", () => {
    for (const keep of [0, 1, 2]) {
      const view = gradeHistory(like({ keep }));
      expect(view.grade.s1, String(keep)).toBe(false);
      expect(view.totals.lostFiles, String(keep)).toBeGreaterThan(0);
      expect(view.totals.lostFacts, String(keep)).toBe(0);
    }
  });

  it("says when only the sample passes: two turns are enough there, not on the hidden ones", () => {
    expect(gradeHistory(like({ keep: 2 })).sampleOnly).toEqual([1]);
    expect(gradeHistory(WORKED_EXAMPLE).sampleOnly).toEqual([]);
  });

  it("misses star 2 when it compacts too often, keeps too much, or keeps the small talk", () => {
    for (const change of [
      { trigger: "moi_luot" },
      { trigger: 50 },
      { keep: 6 },
      { fields: FIELDS },
    ] as const) {
      const { grade } = gradeHistory(like(change));
      expect([grade.s1, grade.s2], JSON.stringify(change)).toEqual([true, false]);
    }
  });

  it("misses star 3 when it waits until the box is 90 % full, though that is the cheapest", () => {
    const late = gradeHistory(like({ trigger: 90 }));
    expect([late.grade.s1, late.grade.s2, late.grade.s3]).toEqual([true, true, false]);
    expect(late.totals.cost).toBeLessThan(gradeHistory(WORKED_EXAMPLE).totals.cost);
  });
});
