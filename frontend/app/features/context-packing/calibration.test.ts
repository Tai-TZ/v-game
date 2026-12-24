import { describe, expect, it } from "vitest";

import { FRESH, STARTER, TAKE_MAX, WORKED_EXAMPLE, type PackingConfig } from "./config";
import { gradePacking, gradeVariant, SAMPLE } from "./grade";
import { packAll } from "./simulate";

/** The gate the numbers of the level must hold (context-packing.md §7). */
const like = (change: Partial<PackingConfig>): PackingConfig => ({ ...WORKED_EXAMPLE, ...change });
const view = (change: Partial<PackingConfig>) => gradePacking(like(change));
const kinds = (change: Partial<PackingConfig>) => view(change).diagnosis.map((d) => d.kind);

describe("the calibration of Đóng thùng context", () => {
  it("gives the worked example 3 stars, and so does a little more room for the answer", () => {
    expect(view({}).grade.stars).toBe(3);
    expect(view({ reserve: 600 }).grade.stars).toBe(3);
  });

  it("starts on the story's incident: only the 2024 fees are in the box", () => {
    const [first] = packAll(SAMPLE, STARTER).boxes;
    expect(first?.question.id).toBe("gia");
    expect(first?.outcome).toBe("cu");
    const { grade, diagnosis } = gradePacking(STARTER);
    expect(grade.stars).toBe(0);
    expect(diagnosis.map((d) => d.kind)).toEqual(["replaced", "overflow", "short"]);
  });

  it("fails star 1 without the right filter, each for its own reason", () => {
    expect(view({ fresh: "khong_loc" }).totals.by.lan).toBeGreaterThan(0);
    expect(kinds({ fresh: "khong_loc" })).toEqual(["replaced"]);
    // Nothing outdated gets in, but neither do the old sheets that still hold.
    expect(view({ fresh: "nam_nay" }).totals.by.lan).toBe(0);
    expect(kinds({ fresh: "nam_nay" })).toEqual(["this-year"]);
    expect(kinds({ dedupe: false })).toEqual(["copies"]);
  });

  it("never passes star 1 with the matched section alone, however many sheets", () => {
    for (let take = 1; take <= TAKE_MAX; take += 1)
      for (const fresh of FRESH)
        expect(view({ piece: "muc_khop", take, fresh }).grade.s1, `${take} ${fresh}`).toBe(false);
    expect(kinds({ piece: "muc_khop" })).toEqual(["neighbour"]);
  });

  it("never passes star 1 with whole sheets: the box is full before the last one needed", () => {
    for (let take = 1; take <= TAKE_MAX; take += 1)
      for (const reserve of [500, 600, 700])
        expect(view({ piece: "nguyen_to", take, reserve }).grade.s1, `${take}`).toBe(false);
    expect(kinds({ piece: "nguyen_to" })).toEqual(["overflow", "whole"]);
  });

  it("needs four sheets: three do for the sample and not for the hidden shelves", () => {
    expect(view({ take: 3 }).grade.s1).toBe(false);
    expect(view({ take: 3 }).sampleOnly).toEqual([1]);
    expect(kinds({ take: 3 })).toEqual(["few"]);
  });

  it("misses star 2 from the fifth sheet on, though every box is still right", () => {
    for (const take of [5, 6, 7, 8]) {
      const { grade } = view({ take });
      expect([grade.s1, grade.s2], String(take)).toEqual([true, false]);
    }
  });

  it("misses star 3 with too little room for the answer, and with too much", () => {
    for (const reserve of [300, 400]) {
      const { grade } = view({ reserve });
      expect([grade.s1, grade.s2, grade.s3], String(reserve)).toEqual([true, true, false]);
      expect(kinds({ reserve })).toEqual(["short"]);
    }
    expect(view({ reserve: 800 }).grade).toMatchObject({ s1: true, s2: true, s3: false });
    expect(kinds({ reserve: 800 })).toEqual(["overflow"]);
    expect(view({ reserve: 1000 }).grade.s1).toBe(false);
  });

  it("does not reward taking everything and letting the box cut the rest", () => {
    expect(view({ take: 8, reserve: 800 }).grade.s3).toBe(false);
  });

  it("asks the variant for more room, not for the worked example again", () => {
    expect(gradeVariant(WORKED_EXAMPLE).grade).toMatchObject({ s1: true, s2: true, s3: false });
    expect(gradeVariant(like({ reserve: 700 })).grade.stars).toBe(3);
    expect(gradeVariant(like({ reserve: 800 })).grade.stars).toBe(3);
    expect(gradeVariant(like({ reserve: 700, take: 3 })).grade.s1).toBe(false);
  });
});
