/**
 * The calibration gate (control-room.md §5; spec §5, §8): the reference earns 3 stars on every
 * hidden night, on the variant and on the sample; each naive config misses the star §5 gives it,
 * for the reason §5 gives; one knob turned from the reference loses the star that knob is about;
 * and a grid of learner configs finds no cheap 3-star set that breaks a §2 lesson. Numbers
 * behind every row: task-2 report.
 */

import { beforeAll, describe, expect, it } from "vitest";

import {
  DAY,
  HIDDEN_SEEDS,
  INCIDENT_METRIC,
  METRICS,
  NAIVE,
  REFERENCE,
  SAMPLE_NORMAL,
  SAMPLE_PLAN,
  SAMPLE_SEED,
  STARTER,
  VARIANT_SEED,
  type Rule,
} from "./config";
import { STAR_RULES, grade, scoreNight, type Grade, type NightScore } from "./grade";
import { evaluate } from "./rules";
import { telemetry, type Series } from "./telemetry";
import { candidates, gridWhere, scoreAll, scoreRule, type Scored } from "./test-grid";

const hidden = (): Series[] => HIDDEN_SEEDS.map((s) => telemetry(s));
const nightsOf = (rules: readonly Rule[], series: Series[]): NightScore[] =>
  series.map((s) => scoreNight(s, evaluate(s, rules).episodes));
const gradeOn = (rules: readonly Rule[], series: Series[]): Grade => grade(nightsOf(rules, series));

const withRule = (i: number, patch: Partial<Rule>): Rule[] =>
  REFERENCE.map((r, j) => (j === i ? { ...r, ...patch } : r));

/** Review C1: lines at or under the normal, 1-day windows; the p95 one never stops paging. */
const ALWAYS_ON: Rule[] = [
  { metric: "p95_ms", kind: "nguong", threshold: 2_800, window: 1440, hold: 15 },
  { metric: "p95_ms", kind: "nguong", threshold: 3_100, window: 1440, hold: 0 },
  { metric: "tu_choi", kind: "nguong", threshold: 8, window: 1440, hold: 15 },
  { metric: "so_chuoi", kind: "nguong", threshold: 1_300, window: 1440, hold: 0 },
];

/** The best only-1-day set the grid finds once the per-incident caps are lifted. */
const ONLY_1D: Rule[] = [
  { metric: "p95_ms", kind: "nguong", threshold: 3_100, window: 1440, hold: 0 },
  { metric: "p95_ms", kind: "so_voi_nen", threshold: 1.05, window: 1440, hold: 0 },
  { metric: "tu_choi", kind: "so_voi_nen", threshold: 1.35, window: 1440, hold: 0 },
  { metric: "so_chuoi", kind: "so_voi_nen", threshold: 1.05, window: 1440, hold: 0 },
];

interface Row {
  name: string;
  rules: readonly Rule[];
  expected: Pick<Grade, "stars" | "s1"> & { raw: Partial<Grade["raw"]> };
  /** Why it misses, checked on the hidden nights (in HIDDEN_SEEDS order). */
  because?: (nights: NightScore[], series: Series[]) => boolean;
}

const TABLE: Row[] = [
  {
    // Clean, not lucky: no false alarm on any hidden night.
    name: "REFERENCE",
    rules: REFERENCE,
    expected: { stars: 3, s1: true, raw: { s2: true, s3: true } },
    because: (ns) => ns.every((n) => n.falseAlarms === 0),
  },
  {
    // "Đặt ngưỡng 4 giây là đủ": nothing watches B or C. A 4 s line means a different thing on
    // each night's normal: on the night with the lowest normal it finds A more than twice as late
    // as the reference does on its slowest night (or never).
    name: "CR-N1",
    rules: NAIVE["CR-N1"],
    expected: { stars: 0, s1: false, raw: { s2: false } },
    because: (ns, series) => {
      const ref = nightsOf(REFERENCE, series);
      const refWorst = Math.max(...ref.map((n) => n.ttdMinutes.A ?? Infinity));
      const low = series.reduce((a, b) => (b.normal.p95BaseMs < a.normal.p95BaseMs ? b : a));
      const atLow = ns[series.indexOf(low)];
      return (
        ns.every((n) => !n.caught.B && !n.caught.C) &&
        (atLow?.ttdMinutes.A ?? Infinity) > 2 * refWorst
      );
    },
  },
  {
    // "Không có lỗi 500 là ổn": catches nothing; it pages, and every page is a provider blip.
    name: "CR-N2",
    rules: NAIVE["CR-N2"],
    expected: { stars: 0, s1: false, raw: { s3: false } },
    because: (ns, series) =>
      ns.every((n, i) => {
        const s = series[i];
        if (!s) return false;
        const eps = evaluate(s, NAIVE["CR-N2"]).episodes;
        return (
          !n.caught.A &&
          !n.caught.B &&
          !n.caught.C &&
          eps.length > STAR_RULES.s3MaxFalse &&
          eps.every((e) =>
            s.blips.some((b) => b.start <= e.end && b.start + b.length - 1 >= e.start),
          )
        );
      }),
  },
  {
    // 5 minutes, no hold, lines near normal: catches all three, fast, but the night alone pages
    // more than star 3 allows. The same lines with the reference's windows and holds stay within
    // star 3, so the window and hold are the cause, not the lines.
    name: "CR-N3",
    rules: NAIVE["CR-N3"],
    expected: { stars: 2, s1: true, raw: { s2: true, s3: false } },
    because: (ns, series) => {
      const steadied = NAIVE["CR-N3"].map((r, i) => ({
        ...r,
        window: REFERENCE[i]?.window ?? r.window,
        hold: REFERENCE[i]?.hold ?? r.hold,
      }));
      return (
        ns.every((n) => n.nightFalse > STAR_RULES.s3MaxFalse) &&
        nightsOf(steadied, series).every((n) => n.falseAlarms <= STAR_RULES.s3MaxFalse)
      );
    },
  },
  {
    // 1-day windows: quiet (within star 3) and complete, but late. Every incident is caught no sooner than the
    // reference's 1-hour rules catch it, and every night's mean is past the target.
    name: "CR-N4",
    rules: NAIVE["CR-N4"],
    expected: { stars: 2, s1: true, raw: { s2: false, s3: true } },
    because: (ns, series) =>
      ns.every((n, i) => {
        const ref = series[i] && nightsOf(REFERENCE, [series[i]])[0];
        return (
          n.falseAlarms <= STAR_RULES.s3MaxFalse &&
          (n.meanTtd ?? 0) > STAR_RULES.s2MaxMeanTtdMinutes &&
          (["A", "B", "C"] as const).every(
            (id) => (n.ttdMinutes[id] ?? Infinity) >= (ref?.ttdMinutes[id] ?? Infinity),
          )
        );
      }),
  },
  {
    // No rule on tu_choi: B goes unseen on every night, while A and C are caught.
    name: "CR-N5",
    rules: NAIVE["CR-N5"],
    expected: { stars: 0, s1: false, raw: { s3: true } },
    because: (ns) => ns.every((n) => !n.caught.B && n.caught.A === true && n.caught.C === true),
  },
  {
    // Review C1: a line under the normal pages all 14 days as one episode. It overlaps A, but it
    // started before A, so it is a false alarm, not a free pass: star 3 is lost.
    name: "ALWAYS-ON (review C1)",
    rules: ALWAYS_ON,
    expected: { stars: 1, s1: true, raw: { s3: false } },
    because: (ns) =>
      ns.some((n) =>
        n.falseEpisodes.some(
          (e) => e.metric === "p95_ms" && e.end - e.start >= 12 * DAY && e.start < DAY,
        ),
      ),
  },
  {
    // Lesson 3 with tight ratios: four 1-day rules catch all three quietly, and B's 3× and C's
    // 7× steps show within hours even in a day's average. Only B's own cap (2 h, the 1-hour
    // window's job) separates it: without the per-incident caps it grades 3 stars.
    name: "ONLY-1D (review, lesson 3)",
    rules: ONLY_1D,
    expected: { stars: 2, s1: true, raw: { s2: false, s3: true } },
    because: (ns) =>
      ns.every((n) => (n.meanTtd ?? Infinity) <= STAR_RULES.s2MaxMeanTtdMinutes) &&
      ns.some((n) => (n.ttdMinutes.B ?? Infinity) > STAR_RULES.s2MaxTtdMinutes.B),
  },
  {
    // The opening rules fail star 1, so the learner has something to fix.
    name: "STARTER",
    rules: STARTER,
    expected: { stars: 0, s1: false, raw: { s3: false } },
    because: (ns) => ns.every((n) => !n.caught.B && !n.caught.C),
  },
];

describe("the calibration gate", () => {
  for (const row of TABLE) {
    it(`${row.name} grades ${row.expected.stars} stars on the hidden nights`, () => {
      const series = hidden();
      const nights = nightsOf(row.rules, series);
      expect(grade(nights)).toMatchObject(row.expected);
      if (row.because) expect(row.because(nights, series)).toBe(true);
    });
  }

  it("gives the reference 3 stars on each hidden night alone, on the variant and on the sample", () => {
    for (const s of [...hidden(), telemetry(VARIANT_SEED, "variant"), telemetry(SAMPLE_SEED)]) {
      expect(gradeOn(REFERENCE, [s]).stars, `seed ${s.seed} ${s.shape ?? ""}`).toBe(3);
    }
  });

  it("needs the 5xx rule for the variant's D, and that rule never pages on a blip", () => {
    const variant = telemetry(VARIANT_SEED, "variant");
    const night = nightsOf(REFERENCE, [variant])[0];
    expect(night?.caught.D).toBe(true);
    expect(gradeOn(REFERENCE.slice(0, 3), [variant]).s1).toBe(false);
    for (const s of [...hidden(), telemetry(SAMPLE_SEED)]) {
      expect(evaluate(s, [REFERENCE[3]]).episodes).toEqual([]);
    }
    // On the variant, its only episode is D's.
    const eps = evaluate(variant, [REFERENCE[3]]).episodes;
    const d = variant.incidents.find((i) => i.id === "D");
    expect(eps.length).toBe(1);
    expect(eps[0]?.start).toBeGreaterThanOrEqual(d?.start ?? Infinity);
    // CR-N2 still fails on the hidden nights (the table) and pages on blips on the variant too.
    expect(nightsOf(NAIVE["CR-N2"], [variant])[0]?.falseAlarms).toBeGreaterThan(1);
  });
});

describe("one knob from the reference", () => {
  // Each change grades the star its lesson is about away, and only that one.
  const KNOBS: { name: string; rules: Rule[]; expected: Partial<Grade> }[] = [
    // §5 tune: the scenario's 1,25 finds A a day late.
    {
      name: "P95 ratio 1,25 (the scenario's)",
      rules: withRule(0, { threshold: 1.25 }),
      expected: { stars: 2, s1: true, s2: false, s3: true },
    },
    // §2 lesson 4 against lesson 1's misconception: a static 4 s line is late on the same rule.
    {
      name: "P95 static 4 000 ms",
      rules: withRule(0, { kind: "nguong", threshold: 4_000 }),
      expected: { stars: 2, s2: false, s3: true },
    },
    // §2 lesson 3: 1-day windows are late; 5-minute windows without a hold are loud.
    {
      name: "P95 window 1 day",
      rules: withRule(0, { window: 1440 }),
      expected: { stars: 2, s2: false, s3: true },
    },
    {
      name: "tu_choi window 1 day",
      rules: withRule(1, { window: 1440 }),
      expected: { stars: 2, s2: false, s3: true },
    },
    {
      name: "so_chuoi window 1 day",
      rules: withRule(2, { window: 1440 }),
      expected: { stars: 2, s2: false, s3: true },
    },
    {
      name: "tu_choi 5 min, no hold",
      rules: withRule(1, { window: 5, hold: 0 }),
      expected: { stars: 2, s2: true, s3: false },
    },
    {
      name: "5xx 5 min, no hold",
      rules: withRule(3, { window: 5, hold: 0 }),
      expected: { stars: 2, s2: true, s3: false },
    },
    // §2 lesson 2: without tu_choi, B is missed.
    {
      name: "no tu_choi rule",
      rules: REFERENCE.filter((r) => r.metric !== "tu_choi"),
      expected: { stars: 0, s1: false },
    },
  ];
  for (const k of KNOBS) {
    it(k.name, () => {
      expect(gradeOn(k.rules, hidden())).toMatchObject(k.expected);
    });
  }

  it("keeps 3 stars when the hold moves within reason", () => {
    // (A 6-hour window on P95 now finds A in 16 h 10 min on one night, 10 minutes past A's cap:
    // task-2 report §9.)
    for (const rules of [withRule(0, { hold: 15 }), withRule(1, { hold: 0 })]) {
      expect(gradeOn(rules, hidden()).stars).toBe(3);
    }
  });
});

describe("the exploit grid", () => {
  let all: Record<"p95_ms" | "tu_choi" | "so_chuoi", Scored[]>;
  beforeAll(() => {
    all = scoreAll(hidden());
  }, 60_000);

  it("finds 3-star sets at all (the reference's neighbourhood)", () => {
    expect(gridWhere(all, () => true).count).toBeGreaterThan(0);
  });

  it("finds no 3-star set made only of 1-day windows (lesson 3)", () => {
    const r = gridWhere(all, (rule) => rule.window === 1440);
    expect(r.examples).toEqual([]);
    expect(r.count).toBe(0);
  });

  it("finds no 3-star set made only of 5-minute windows without a hold (lesson 3)", () => {
    expect(gridWhere(all, (rule) => rule.window === 5 && rule.hold === 0).count).toBe(0);
  });

  it("lets only a rule on an incident's metric catch it, so no set without tu_choi catches B (lessons 1, 2)", () => {
    // Every candidate on every metric, all graded nights: none ever catches another metric's
    // incident. So a set with no tu_choi rule, or four rules on one metric, misses star 1.
    const series = hidden();
    const scored: Scored[] = [
      ...all.p95_ms,
      ...all.tu_choi,
      ...all.so_chuoi,
      ...candidates("loi_5xx").map((r) => scoreRule(r, series)),
      ...candidates("luot_hoi").map((r) => scoreRule(r, series)),
    ];
    expect(scored.length).toBeGreaterThan(2_000);
    let caughtB = 0;
    for (const s of scored) {
      const metric = s.rules[0]?.metric;
      for (const night of s.caught) {
        for (const id of night) expect(INCIDENT_METRIC[id]).toBe(metric);
        if (night.includes("B")) caughtB++;
      }
    }
    expect(caughtB).toBeGreaterThan(0); // tu_choi rules do catch it
    expect(METRICS.filter((m) => m !== "tu_choi").length).toBe(4);
  });

  it("does not reward a line set at the sample's own incident level", () => {
    // The reference with its so_chuoi line just under the sample's C (9 000): 3 stars on the
    // sample, star 1 lost on the hidden nights, whose C is smaller. (Lines hugging the sample's A
    // or B still catch the hidden ones, late: A and B are 1-hour rates that wander, and their
    // hidden sizes sit around the sample's. Task-2 report.)
    const hug = withRule(2, { threshold: SAMPLE_PLAN.C.level - 100 });
    expect(gradeOn(hug, [telemetry(SAMPLE_SEED)]).stars).toBe(3);
    const nights = nightsOf(hug, hidden());
    expect(nights.some((n) => !n.caught.C)).toBe(true);
    expect(grade(nights).s1).toBe(false);
  });

  // Lesson 4 (sửa 2026-12-02): every night has its own normal P95 (telemetry normalFor), so no
  // fixed P95 line fits all three hidden nights; only so_voi_nen does. Before the per-night
  // normal, 6 sets with a static P95 line reached 3 stars here.
  it("finds no 3-star set whose P95 rule is a static line (lesson 4)", () => {
    const r = gridWhere(all, (rule) => rule.metric !== "p95_ms" || rule.kind === "nguong");
    expect(r.examples).toEqual([]);
    expect(r.count).toBe(0);
  });

  it("lets a static line fitted to the sample page all night where the normal is higher", () => {
    // 3 500 ms clears the sample's peak; the variant's normal (3 060 ms, +22 %) peaks above it.
    const line: Rule = { metric: "p95_ms", kind: "nguong", threshold: 3_500, window: 60, hold: 60 };
    const sample = nightsOf([line], [telemetry(SAMPLE_SEED)])[0];
    const variant = telemetry(VARIANT_SEED, "variant");
    expect(variant.normal.p95BaseMs).toBeGreaterThan(SAMPLE_NORMAL.p95BaseMs);
    expect(sample?.falseAlarms).toBeLessThanOrEqual(STAR_RULES.s3MaxFalse);
    expect(nightsOf([line], [variant])[0]?.falseAlarms).toBeGreaterThan(STAR_RULES.s3MaxFalse);
  });
});
