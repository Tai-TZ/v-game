import { describe, expect, it } from "vitest";

import { HIDDEN_SEEDS, NAIVE, REFERENCE, SAMPLE_SEED, STARTER } from "./config";
import { configKey } from "./ladder";
import { gradeNights, runVariant, totalsOf, totalsPass } from "./nights";
import { simulate } from "./simulate";
import { fakeResult } from "./test-fixtures";

const sample = (config = STARTER) => simulate(config, SAMPLE_SEED);

describe("totals over the nights", () => {
  it("sums the counts and takes the worst minute of any night", () => {
    const totals = totalsOf([
      fakeResult({
        regularQuestions: 80,
        answeredIn20Pct: 50,
        providerCalls: 100,
        answered: 90,
        maxRetriesPerMinute: 2,
        riderMaxPerMinute: 4,
        regularsBlockedByLimit: 1,
      }),
      fakeResult({
        regularQuestions: 20,
        answeredIn20Pct: 100,
        providerCalls: 30,
        answered: 25,
        maxRetriesPerMinute: 7,
        riderMaxPerMinute: 1,
        regularsBlockedByLimit: 0,
      }),
    ]);
    expect(totals).toEqual({
      nights: 2,
      regular: 100,
      inTime: 60,
      calls: 130,
      answered: 115,
      worstRetryMinute: 7,
      riderWorstMinute: 4,
      regularsBlocked: 1,
    });
    expect(totalsPass(totals, 1)).toBe(false);
    expect(totalsPass(totals, 2)).toBe(false);
    expect(totalsPass(totals, 3)).toBe(false);
  });
});

describe("gradeNights", () => {
  it("fails the starter on the hidden nights and reads anh Tùng's lines off the sample", () => {
    const g = gradeNights(STARTER, sample());
    expect(g.key).toBe(configKey(STARTER));
    expect(g.grade.stars).toBe(0);
    expect(g.totals.nights).toBe(HIDDEN_SEEDS.length);
    expect(g.totals.calls).toBe(
      HIDDEN_SEEDS.reduce((s, seed) => s + simulate(STARTER, seed).stats.providerCalls, 0),
    );
    expect(g.diagnosis.map((l) => l.kind)).toContain("retry_storm");
    expect(g.sampleOnly).toEqual([]);
  });

  it("gives the reference 3 stars", () => {
    const g = gradeNights(REFERENCE, sample(REFERENCE));
    expect(g.grade.stars).toBe(3);
    expect(g.sampleOnly).toEqual([]);
  });

  it("says when the sample passes a star the hidden nights fail (G-N4: the first 503 lands late)", () => {
    const g = gradeNights(NAIVE["G-N4"], sample(NAIVE["G-N4"]));
    expect(g.grade.stars).toBe(0);
    expect(g.sampleOnly).toEqual([1, 2, 3]);
  });

  it("keeps the late fallback line for G-N3, which costs no star", () => {
    const g = gradeNights(NAIVE["G-N3"], sample(NAIVE["G-N3"]));
    expect(g.grade.stars).toBe(3);
    expect(g.diagnosis.map((l) => l.kind)).toContain("late_fallback");
  });
});

describe("the variant night", () => {
  it("asks for one star on its own seed, as it counts", () => {
    expect(runVariant(REFERENCE, 1)).toMatchObject({ star: 1, passed: true });
    expect(runVariant(STARTER, 1)).toMatchObject({ star: 1, passed: false });
    // Star 2 needs star 1: G-N1 keeps star 1 but its retry storm fails star 2.
    expect(runVariant(NAIVE["G-N1"], 2).passed).toBe(false);
    expect(runVariant(STARTER, 3).totals.nights).toBe(1);
  });
});
