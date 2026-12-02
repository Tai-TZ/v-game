import { describe, expect, it } from "vitest";

import {
  HIDDEN_SEEDS,
  MAX_RULES,
  NAIVE,
  REFERENCE,
  SAMPLE_SEED,
  STARTER,
  THRESHOLD_DOMAINS,
  VARIANT_SEED,
  WORKED_EXAMPLE,
  type Rule,
} from "./config";
import { gradeNights, nightOf, ruleSetKey, runVariant, totalsOf } from "./controlNights";
import { grade } from "./grade";
import { telemetry } from "./telemetry";

const sample = telemetry(SAMPLE_SEED);
const graded = (rules: readonly Rule[]) => gradeNights(rules, sample, nightOf(sample, rules));
const hiddenNights = (rules: readonly Rule[]) =>
  HIDDEN_SEEDS.map((seed) => nightOf(telemetry(seed), rules));

/** The reference's three rules and a lượt hỏi rule: 3 stars on the sample, not on the hidden. */
const LOAD: Rule = { metric: "luot_hoi", kind: "nguong", threshold: 400, window: 5, hold: 0 };
const WITH_LOAD: readonly Rule[] = [...REFERENCE.slice(0, 3), LOAD];

describe("the rule set's key", () => {
  it("is the same for the same rules in any order, and the scores agree", () => {
    // A noisy set, so the false alarms are there to compare.
    const noisy = NAIVE["CR-N3"];
    const reversed = [...noisy].reverse();
    expect(ruleSetKey(reversed)).toBe(ruleSetKey(noisy));
    expect(ruleSetKey([...REFERENCE].reverse())).toBe(ruleSetKey(REFERENCE));
    // Order-free is sound: every score reads an episode's metric and start, not its rule index.
    const strip = (rules: readonly Rule[]) =>
      hiddenNights(rules).map((n) => ({
        ...n,
        falseEpisodes: n.falseEpisodes
          .map(({ start, end, metric }) => ({ start, end, metric }))
          .sort((a, b) => a.start - b.start || a.metric.localeCompare(b.metric)),
      }));
    expect(strip(reversed)).toEqual(strip(noisy));
    expect(strip(noisy)[0]?.falseAlarms).toBeGreaterThan(0);
    expect(graded(reversed).grade).toEqual(graded(noisy).grade);
    expect(graded(reversed).diagnosis).toEqual(graded(noisy).diagnosis);
  });

  it("tells apart every field, keeps duplicates, and has a key for no rule", () => {
    const base = REFERENCE[1];
    const keys = [
      [base],
      [{ ...base, metric: "loi_5xx" as const }],
      [{ ...base, kind: "so_voi_nen" as const }],
      [{ ...base, threshold: 13 }],
      [{ ...base, window: 360 as const }],
      [{ ...base, hold: 60 as const }],
      [base, base],
      [],
    ].map(ruleSetKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(ruleSetKey([])).toBe("-");
  });

  it("fits the stored record's 80 characters with the longest 4 rules", () => {
    const longest: Rule = {
      metric: "so_chuoi",
      kind: "nguong",
      threshold: THRESHOLD_DOMAINS.so_chuoi.nguong.max,
      window: 1440,
      hold: 60,
    };
    const key = ruleSetKey(Array.from({ length: MAX_RULES }, () => longest));
    expect(key.length).toBeLessThanOrEqual(80);
    // A ratio off the slider's float grid reads as its snapped value.
    expect(ruleSetKey([{ ...REFERENCE[0], threshold: 1.1000000000000001 }])).toBe(
      ruleSetKey([REFERENCE[0]]),
    );
  });
});

describe("the hidden nights' totals", () => {
  it("sums false alarms, keeps the worst night, and never a single night's own number", () => {
    const nights = hiddenNights(STARTER);
    const t = totalsOf(nights, grade(nights));
    const perNight = nights.map((n) => n.falseAlarms);
    expect(t.nights).toBe(3);
    expect(t.falseAlarms).toBe(perNight.reduce((s, x) => s + x, 0));
    expect(t.worstFalse).toBe(Math.max(...perNight));
    expect(t.incidents).toBe(9);
    expect(t.caught).toBe(
      nights.reduce((s, n) => s + Object.values(n.caught).filter(Boolean).length, 0),
    );
    expect(t.missed).toEqual(["B", "C"]);
    // Each incident's slowest night; null when some night missed it.
    expect(t.worstTtd.A).toBe(Math.max(...nights.map((n) => n.ttdMinutes.A ?? 0)));
    expect(t.worstTtd.B).toBeNull();
    // The grade view holds the totals, never the per-night scores.
    const view = graded(STARTER);
    expect(Object.keys(view)).toEqual([
      "key",
      "grade",
      "totals",
      "sampleOnly",
      "diagnosis",
      "praise",
    ]);
    expect(JSON.stringify(view)).not.toContain("falseEpisodes");
  });

  it("gives the reference 3 stars and fails the starter", () => {
    expect(graded(REFERENCE).grade.stars).toBe(3);
    expect(graded(STARTER).grade.stars).toBe(0);
  });
});

describe("the sample against the hidden nights", () => {
  it("names the stars the sample passes and the hidden nights fail", () => {
    // The lượt hỏi rule pages twice on one hidden night, never on the sample.
    expect(graded(WITH_LOAD).sampleOnly).toEqual([3]);
    expect(graded(REFERENCE).sampleOnly).toEqual([]);
    expect(graded(STARTER).sampleOnly).toEqual([]);
  });

  it("reads the diagnosis off the sample night, with the lượt hỏi line", () => {
    const lines = graded(WITH_LOAD).diagnosis.map((l) => l.kind);
    expect(lines).toEqual(["load_rule"]);
    expect(graded(NAIVE["CR-N5"]).diagnosis.map((l) => l.kind)).toEqual(["no_refusal_rule"]);
  });
});

describe("the praise's facts", () => {
  it("credits the baseline only when its own rule saw A within the cap on every night", () => {
    expect(graded(REFERENCE).praise.baselineP95).toBe(true);
    expect(graded(STARTER).praise.baselineP95).toBe(false);
    // A ratio on another metric is not a baseline P95 rule.
    const other: Rule[] = [{ ...REFERENCE[1], kind: "so_voi_nen", threshold: 2 }];
    expect(graded(other).praise.baselineP95).toBe(false);

    // Static and baseline P95 rules side by side: whichever caught A, only the baseline's own
    // episodes count. A ×3 baseline never fires, so the static rule is all that saw A.
    const staticP95: Rule = {
      metric: "p95_ms",
      kind: "nguong",
      threshold: 4_000,
      window: 60,
      hold: 60,
    };
    const deafBaseline: Rule = { ...REFERENCE[0], threshold: 3 };
    const loudStatic = graded([staticP95, deafBaseline, REFERENCE[1], REFERENCE[2]]);
    expect(loudStatic.grade.worstTtd.A).not.toBeNull(); // A was caught, by the static rule
    expect(loudStatic.praise.baselineP95).toBe(false);
    // The reference's baseline beside a static line that never fires: the baseline saw A.
    const quietStatic = { ...staticP95, threshold: 8_000 };
    expect(graded([quietStatic, REFERENCE[0], REFERENCE[1], REFERENCE[2]]).praise.baselineP95).toBe(
      true,
    );
    // A baseline that sees A only past its 16 h cap on some night earns no credit either.
    const lateBaseline: Rule = { ...REFERENCE[0], threshold: 1.3 };
    const late = graded([lateBaseline, REFERENCE[1], REFERENCE[2]]);
    expect(late.grade.s2).toBe(false);
    expect(late.praise.baselineP95).toBe(false);
  });

  it("can say each hidden night has its own P95 normal: the three differ", () => {
    const bases = HIDDEN_SEEDS.map((seed) => telemetry(seed).normal.p95BaseMs);
    expect(new Set(bases).size).toBe(3);
  });
});

describe("hint 3's worked example", () => {
  it("is the reference without its 5xx rule: 3 stars on the hidden nights, the variant left open", () => {
    expect(WORKED_EXAMPLE).toEqual(REFERENCE.slice(0, 3));
    expect(WORKED_EXAMPLE.some((r) => r.metric === "loi_5xx")).toBe(false);
    expect(graded(WORKED_EXAMPLE).grade.stars).toBe(3);
    for (const star of [1, 2, 3] as const) {
      expect(runVariant(WORKED_EXAMPLE, star).passed).toBe(false);
    }
  });
});

describe("the variant night", () => {
  it("has the 4th incident D and is judged on the star asked for, totals only", () => {
    expect(
      telemetry(VARIANT_SEED, "variant")
        .incidents.map((i) => i.id)
        .sort(),
    ).toEqual(["A", "B", "C", "D"]);
    const ref = runVariant(REFERENCE, 1);
    expect(ref).toMatchObject({ star: 1, passed: true });
    expect(ref.totals).toMatchObject({ nights: 1, incidents: 4, caught: 4, missed: [] });
    // Without the 5xx rule, D goes unseen: star 1 fails, though star 3's own condition holds.
    const three = runVariant(REFERENCE.slice(0, 3), 1);
    expect(three.passed).toBe(false);
    expect(three.totals.missed).toEqual(["D"]);
    expect(runVariant(REFERENCE.slice(0, 3), 3).passed).toBe(false);
    expect(runVariant(REFERENCE, 3).passed).toBe(true);
    // The star asked for, not another: an unheld 5-minute refusal rule catches all four
    // incidents (star 1) and pages all night (no star 3).
    const noisy: Rule[] = [
      REFERENCE[0],
      { ...REFERENCE[1], window: 5, hold: 0 },
      REFERENCE[2],
      REFERENCE[3],
    ];
    expect(runVariant(noisy, 1)).toMatchObject({ star: 1, passed: true });
    expect(runVariant(noisy, 3)).toMatchObject({ star: 3, passed: false });
    expect(runVariant(noisy, 1).totals.falseAlarms).toBeGreaterThan(1);
  });
});
