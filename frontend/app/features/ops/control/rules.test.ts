import { describe, expect, it } from "vitest";

import {
  BUCKETS,
  DAY,
  HIDDEN_SEEDS,
  HOLDS,
  KINDS,
  METRICS,
  NAIVE,
  REFERENCE,
  SAMPLE_SEED,
  STARTER,
  THRESHOLD_DOMAINS,
  WINDOWS,
  type Rule,
} from "./config";
import { grade, scoreNight } from "./grade";
import {
  MERGE_SILENT_BUCKETS,
  baseline,
  condition,
  episodesOf,
  evaluate,
  firingOf,
  windowed,
} from "./rules";
import { generate, telemetry } from "./telemetry";
import { flatSeries } from "./test-fixtures";

const rule = (patch: Partial<Rule>): Rule => ({
  metric: "p95_ms",
  kind: "nguong",
  threshold: 3_000,
  window: 5,
  hold: 0,
  ...patch,
});

describe("windows", () => {
  it("weights the rate metrics by lượt hỏi, never as a mean of rates", () => {
    const s = flatSeries(10, [], (x) => {
      // Bucket 8: 1 question, refused, and 1 of 1 a 5xx (100 %); bucket 9: 99 questions, none.
      x.counts.requests[8] = 1;
      x.counts.refusals[8] = 1;
      x.counts.errors[8] = 1;
      x.counts.requests[9] = 99;
      x.counts.refusals[9] = 0;
      x.counts.errors[9] = 0;
    });
    // A 1 h window at bucket 9 holds buckets 0–9: (8 × 6 + 1) refusals of 8 × 100 + 100 questions.
    expect(windowed(s, "tu_choi", 60)[9]).toBeCloseTo((100 * 49) / 900, 9);
    expect(windowed(s, "loi_5xx", 60)[9]).toBeCloseTo((100 * (8 * 0.5 + 1)) / 900, 9);
    // The 5-minute window is the bucket's own rate.
    expect(windowed(s, "tu_choi", 5)[8]).toBe(100);
    expect(windowed(s, "tu_choi", 5)[9]).toBe(0);
  });

  it("reads 0 % when nobody asked", () => {
    const s = flatSeries(3, [], (x) => {
      x.counts.requests.fill(0);
      x.counts.refusals.fill(0);
      x.counts.errors.fill(0);
    });
    expect(Array.from(windowed(s, "tu_choi", 60))).toEqual([0, 0, 0]);
  });

  it("averages the buckets it has near the series start", () => {
    const s = flatSeries(300, [], (x) => {
      x.values.p95_ms[0] = 4_000;
      x.values.p95_ms[1] = 2_000;
    });
    const day = windowed(s, "p95_ms", 1440);
    expect(day[0]).toBe(4_000);
    expect(day[1]).toBe(3_000);
    expect(day[287]).toBeCloseTo((4_000 + 2_000 + 286 * 2_800) / 288, 9);
    // From bucket 288 on, the window has slid past bucket 0.
    expect(day[288]).toBeCloseTo((2_000 + 287 * 2_800) / 288, 9);
    expect(windowed(s, "p95_ms", 60)[11]).toBeCloseTo((4_000 + 2_000 + 10 * 2_800) / 12, 9);
  });
});

describe("the baseline", () => {
  const s = generate(SAMPLE_SEED);

  it("has nothing on day 1, so a so_voi_nen rule is silent there", () => {
    const b = baseline(s, "p95_ms", 60);
    for (let t = 0; t < DAY; t++) expect(Number.isNaN(b[t])).toBe(true);
    const twitchy = rule({
      kind: "so_voi_nen",
      threshold: THRESHOLD_DOMAINS.p95_ms.so_voi_nen.min,
    });
    const cond = condition(s, twitchy);
    for (let t = 0; t < DAY; t++) expect(cond[t]).toBe(0);
    // It does fire as soon as day 2 has a day 1 to compare with.
    expect(cond.slice(DAY, 2 * DAY).some((x) => x === 1)).toBe(true);
  });

  it("uses only previous days whose window was full, never the current day", () => {
    // 5 min and 1 h: day 2 is day 1 alone (from the first bucket whose day-1 window is full),
    // day 3 the mean of days 1–2.
    for (const window of [5, 60] as const) {
      const span = window / 5;
      const w = windowed(s, "p95_ms", window);
      const b = baseline(s, "p95_ms", window);
      for (let t = DAY; t < DAY + span - 1; t++) expect(Number.isNaN(b[t])).toBe(true);
      for (const t of [DAY + span - 1, DAY + 120, 2 * DAY - 1]) expect(b[t]).toBe(w[t - DAY]);
      for (const t of [2 * DAY + span - 1, 2 * DAY + 120, 3 * DAY - 1]) {
        expect(b[t]).toBeCloseTo(((w[t - DAY] ?? 0) + (w[t - 2 * DAY] ?? 0)) / 2, 9);
      }
    }
  });

  it("gives a 6-hour window its first baseline at day 2 05:55, and a 1-day one at day 2 23:55", () => {
    for (const [window, first] of [
      [360, DAY + 71],
      [1440, 2 * DAY - 1],
    ] as const) {
      const w = windowed(s, "p95_ms", window);
      const b = baseline(s, "p95_ms", window);
      for (let t = 0; t < first; t++) expect(Number.isNaN(b[t]), `${window} at ${t}`).toBe(true);
      expect(b[first]).toBe(w[first - DAY]);
      // Day 3 for a 1-day window: day 2 only until day 1's window is full again at 23:55.
      if (window === 1440) {
        expect(b[2 * DAY]).toBe(w[DAY]);
        expect(b[3 * DAY - 1]).toBeCloseTo(((w[2 * DAY - 1] ?? 0) + (w[DAY - 1] ?? 0)) / 2, 9);
      }
    }
  });

  it("keeps the lowest 1-day and 6-hour ratio rules quiet on day 2 of every graded night", () => {
    // Before (review I2) the day-2 baseline was day 1's window cut short by the series start,
    // night only, against a full 24 h: ×1,05 paged at day 2 00:00 on every hidden night.
    const nights = [telemetry(SAMPLE_SEED), ...HIDDEN_SEEDS.map((x) => telemetry(x))];
    for (const night of nights)
      for (const metric of ["p95_ms", "luot_hoi", "tu_choi"] as const)
        for (const window of [360, 1440] as const) {
          const f = firingOf(night, rule({ metric, kind: "so_voi_nen", threshold: 1.05, window }));
          const day2 = Array.from(f.slice(DAY, DAY + 6 * 12));
          expect(
            day2.every((x) => x === 0),
            `${night.seed} ${metric} ${window}`,
          ).toBe(true);
        }
  });

  it("is the median of the same bucket on the 7 previous days from day 8 on", () => {
    const w = windowed(s, "tu_choi", 60);
    const b = baseline(s, "tu_choi", 60);
    for (const t of [7 * DAY + 100, 10 * DAY + 5, BUCKETS - 1]) {
      const prev = [1, 2, 3, 4, 5, 6, 7].map((j) => w[t - j * DAY] ?? 0).sort((x, y) => x - y);
      expect(b[t]).toBe(prev[3]);
    }
    // Day 5 has four previous days: the mean of the middle two.
    const t = 4 * DAY + 50;
    const prev = [1, 2, 3, 4].map((j) => w[t - j * DAY] ?? 0).sort((x, y) => x - y);
    expect(b[t]).toBeCloseTo(((prev[1] ?? 0) + (prev[2] ?? 0)) / 2, 9);
  });

  it("compares by product, so a zero baseline needs only a positive value", () => {
    const flat = flatSeries(2 * DAY, [], (x) => {
      x.values.so_chuoi.fill(0);
      x.values.so_chuoi[DAY + 5] = 1;
    });
    const cond = condition(flat, rule({ metric: "so_chuoi", kind: "so_voi_nen", threshold: 3 }));
    expect(cond[DAY + 4]).toBe(0);
    expect(cond[DAY + 5]).toBe(1);
  });
});

describe("hold and episodes", () => {
  it("fires only after the condition held for the whole hold, then while it holds", () => {
    const s = flatSeries(40, [], (x) => {
      for (let t = 10; t < 13; t++) x.values.p95_ms[t] = 5_000; // 3 buckets: 10 minutes
      for (let t = 20; t < 30; t++) x.values.p95_ms[t] = 5_000; // 10 buckets
    });
    const fire = (hold: Rule["hold"]) => Array.from(firingOf(s, rule({ hold, threshold: 4_000 })));
    const on = (xs: number[]) => xs.flatMap((x, t) => (x ? [t] : []));
    expect(on(fire(0))).toEqual([10, 11, 12, ...Array.from({ length: 10 }, (_, i) => 20 + i)]);
    // Held 15 minutes: 4 buckets in a row, so the 3-bucket run never fires.
    expect(on(fire(15))).toEqual([23, 24, 25, 26, 27, 28, 29]);
    expect(on(fire(60))).toEqual([]);
  });

  it("merges firing points while the silence is shorter than 1 h", () => {
    const firing = new Uint8Array(100);
    firing[0] = 1;
    firing[MERGE_SILENT_BUCKETS] = 1; // 11 silent buckets (55 min): same episode
    firing[2 * MERGE_SILENT_BUCKETS + 1] = 1; // 12 silent buckets (1 h): a new one
    expect(MERGE_SILENT_BUCKETS).toBe(12);
    expect(episodesOf(firing, 2, "tu_choi")).toEqual([
      { start: 0, end: MERGE_SILENT_BUCKETS, rule: 2, metric: "tu_choi" },
      {
        start: 2 * MERGE_SILENT_BUCKETS + 1,
        end: 2 * MERGE_SILENT_BUCKETS + 1,
        rule: 2,
        metric: "tu_choi",
      },
    ]);
  });

  it("pages per rule: two rules firing together are two episodes, by start", () => {
    const s = flatSeries(40, [], (x) => {
      for (let t = 5; t < 8; t++) x.values.p95_ms[t] = 5_000;
      x.values.so_chuoi[2] = 9_000;
    });
    const { episodes, firing } = evaluate(s, [
      rule({ threshold: 4_000 }),
      rule({ threshold: 4_500 }),
      rule({ metric: "so_chuoi", threshold: 3_000 }),
    ]);
    expect(firing).toHaveLength(3);
    expect(episodes).toEqual([
      { start: 2, end: 2, rule: 2, metric: "so_chuoi" },
      { start: 5, end: 7, rule: 0, metric: "p95_ms" },
      { start: 5, end: 7, rule: 1, metric: "p95_ms" },
    ]);
  });
});

describe("the first days, on real nights", () => {
  // Seed 3 draws A on day 2 at 10:20: the baseline there is day 1 alone.
  it("catches an A that starts on day 2, with no P95 alarm before it", () => {
    const s = generate(3);
    expect(Math.floor(s.plan.A.start / DAY)).toBe(1);
    const { episodes } = evaluate(s, REFERENCE);
    const p95 = episodes.filter((e) => e.metric === "p95_ms");
    expect(p95.every((e) => e.start >= s.plan.A.start)).toBe(true);
    const night = scoreNight(s, episodes);
    expect(night.caught.A).toBe(true);
    expect(night.ttdMinutes.A).toBeLessThan(12 * 60);
  });

  it("catches the sample's A (day 3, a 2-day baseline) the same day, with no P95 alarm before", () => {
    const s = generate(SAMPLE_SEED);
    const { episodes } = evaluate(s, REFERENCE);
    const first = episodes.find((e) => e.metric === "p95_ms");
    expect(first?.start).toBeGreaterThanOrEqual(s.plan.A.start);
    expect(Math.floor((first?.start ?? 0) / DAY)).toBe(2); // day 3
    expect(scoreNight(s, episodes).falseAlarms).toBe(0);
  });
});

describe("the edges", () => {
  const s = generate(SAMPLE_SEED);
  const clean = (rules: Rule[]) => {
    const { episodes, firing } = evaluate(s, rules);
    expect(firing).toHaveLength(rules.length);
    for (const e of episodes) {
      expect(Number.isInteger(e.start) && Number.isInteger(e.end)).toBe(true);
      expect(e.start).toBeLessThanOrEqual(e.end);
    }
    const night = scoreNight(s, episodes);
    for (const v of Object.values(night.ttdMinutes)) {
      if (v != null) expect(Number.isFinite(v)).toBe(true);
    }
    if (night.meanTtd !== null) expect(Number.isFinite(night.meanTtd)).toBe(true);
    expect(Number.isFinite(night.falseAlarms) && Number.isFinite(night.nightFalse)).toBe(true);
    const g = grade([night]);
    expect(g.meanTtd === null || Number.isFinite(g.meanTtd)).toBe(true);
    expect(Number.isFinite(g.maxFalse)).toBe(true);
  };

  it("grades 0 to 4 rules, duplicates and one metric twice without NaN or a throw", () => {
    clean([]);
    expect(evaluate(s, []).episodes).toEqual([]);
    expect(grade([scoreNight(s, [])])).toMatchObject({
      stars: 0,
      s1: false,
      meanTtd: null,
      maxFalse: 0,
    });
    for (let n = 1; n <= 4; n++) clean(REFERENCE.slice(0, n));
    clean([...STARTER, ...STARTER]);
    clean([REFERENCE[1], REFERENCE[1]]);
    clean([...NAIVE["CR-N3"], REFERENCE[0]]);
  });

  it("evaluates every metric, kind, window and hold at both ends of its slider", () => {
    let runs = 0;
    for (const metric of METRICS)
      for (const kind of KINDS)
        for (const window of WINDOWS)
          for (const hold of HOLDS) {
            const d = THRESHOLD_DOMAINS[metric][kind];
            for (const threshold of [d.min, d.max]) {
              clean([{ metric, kind, threshold, window, hold }]);
              runs++;
            }
          }
    expect(runs).toBe(5 * 2 * 4 * 3 * 2);
  });

  it("keeps a 1-day window finite from bucket 0, and its baseline from its first full day", () => {
    for (const metric of METRICS) {
      const w = windowed(s, metric, 1440);
      expect(w.every((x) => Number.isFinite(x))).toBe(true);
      const b = baseline(s, metric, 1440);
      for (let t = 2 * DAY - 1; t < BUCKETS; t++) expect(Number.isFinite(b[t])).toBe(true);
    }
  });
});

describe("the time budget", () => {
  const BUDGET_MS = 30;
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

  it("generates 14 days and evaluates 4 rules in under 30 ms (median of 5, cold caches)", () => {
    const time = (seed: number, rules: readonly Rule[]) => {
      const t0 = performance.now();
      const series = generate(seed); // uncached, so the windows and baselines are cold too
      evaluate(series, rules);
      return performance.now() - t0;
    };
    time(SAMPLE_SEED, REFERENCE); // warm the JIT
    const fourWindows: Rule[] = WINDOWS.map((window) => ({
      metric: "p95_ms",
      kind: "so_voi_nen",
      threshold: 1.2,
      window,
      hold: 15,
    }));
    for (const rules of [REFERENCE, fourWindows]) {
      expect(
        median(Array.from({ length: 5 }, (_, i) => time(SAMPLE_SEED + i, rules))),
      ).toBeLessThan(BUDGET_MS);
    }
  });
});
