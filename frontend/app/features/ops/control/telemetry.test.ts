import { describe, expect, it, vi } from "vitest";

import {
  BUCKETS,
  DAY,
  HIDDEN_SEEDS,
  HOUR,
  JITTER,
  METRICS,
  MODEL,
  NORMAL_RANGE,
  SAMPLE_NORMAL,
  SAMPLE_PLAN,
  SAMPLE_SEED,
  VARIANT_SEED,
  at,
  dayOf,
  hourOf,
} from "./config";
import { STAR_RULES } from "./grade";
import { aFactor, drawPlan, generate, telemetry, type Series } from "./telemetry";

const graded = (): Series[] => [
  generate(SAMPLE_SEED),
  ...HIDDEN_SEEDS.map((s) => generate(s)),
  generate(VARIANT_SEED, "variant"),
];

/** Σ numerator / Σ requests over the buckets `keep` lets through, in %. */
function rate(s: Series, num: Float64Array, keep: (t: number) => boolean): number {
  let n = 0;
  let d = 0;
  for (let t = 0; t < s.buckets; t++) {
    if (!keep(t)) continue;
    n += num[t] ?? 0;
    d += s.counts.requests[t] ?? 0;
  }
  return (100 * n) / d;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const inIncident = (s: Series, t: number) => s.incidents.some((i) => t >= i.start && t <= i.end);

describe("telemetry", () => {
  it("is deterministic per seed and shape, and differs across seeds", () => {
    const a = generate(SAMPLE_SEED);
    const b = generate(SAMPLE_SEED);
    for (const m of METRICS) expect(Array.from(b.values[m])).toEqual(Array.from(a.values[m]));
    expect(b.blips).toEqual(a.blips);
    expect(b.incidents).toEqual(a.incidents);
    const other = generate(HIDDEN_SEEDS[0]);
    expect(Array.from(other.values.p95_ms)).not.toEqual(Array.from(a.values.p95_ms));
    // The variant is another night of the same seed, with D.
    expect(generate(VARIANT_SEED, "variant").incidents.map((i) => i.id)).toContain("D");
    expect(generate(VARIANT_SEED).incidents.map((i) => i.id)).not.toContain("D");
  });

  it("caches by seed and shape", () => {
    expect(telemetry(SAMPLE_SEED)).toBe(telemetry(SAMPLE_SEED));
    expect(telemetry(VARIANT_SEED, "variant")).not.toBe(telemetry(VARIANT_SEED));
  });

  it("freezes the cached series' wrappers; the typed arrays are read-only by contract", () => {
    const s = telemetry(SAMPLE_SEED);
    expect(Object.isFrozen(s)).toBe(true);
    expect(() => {
      (s as { buckets: number }).buckets = 1;
    }).toThrow(TypeError);
    expect(() => {
      (s.values as Record<string, Float64Array>).p95_ms = new Float64Array(1);
    }).toThrow(TypeError);
    expect(() => {
      (s.incidents as unknown[]).push({ id: "D", start: 0, end: 0 });
    }).toThrow(TypeError);
    expect(() => {
      (s.plan.A as { magnitude: number }).magnitude = 2;
    }).toThrow(TypeError);
    expect(Object.isFrozen(s.counts) && Object.isFrozen(s.blips) && Object.isFrozen(s.normal)).toBe(
      true,
    );
  });

  it("freezes its own copy of the plan and the normal, never config's exports", () => {
    // A test that patches SAMPLE_PLAN must not fail because another one generated the sample
    // night first.
    const s = generate(SAMPLE_SEED);
    expect(telemetry(SAMPLE_SEED).plan).toEqual(SAMPLE_PLAN);
    expect(Object.isFrozen(s.plan) && Object.isFrozen(s.plan.A) && Object.isFrozen(s.normal)).toBe(
      true,
    );
    expect(s.plan).not.toBe(SAMPLE_PLAN);
    expect(s.normal).not.toBe(SAMPLE_NORMAL);
    for (const part of [SAMPLE_PLAN, SAMPLE_PLAN.A, SAMPLE_PLAN.B, SAMPLE_PLAN.C, SAMPLE_NORMAL])
      expect(Object.isFrozen(part)).toBe(false);
    const magnitude = SAMPLE_PLAN.A.magnitude;
    try {
      SAMPLE_PLAN.A.magnitude = 0.7;
      expect(SAMPLE_PLAN.A.magnitude).toBe(0.7);
      // The night already generated keeps its own numbers.
      expect(s.plan.A.magnitude).toBe(magnitude);
    } finally {
      SAMPLE_PLAN.A.magnitude = magnitude;
    }
  });

  it("never touches Math.random or Date", () => {
    const random = vi.spyOn(Math, "random");
    const now = vi.spyOn(Date, "now");
    generate(HIDDEN_SEEDS[1], "variant");
    expect(random).not.toHaveBeenCalled();
    expect(now).not.toHaveBeenCalled();
  });

  it("has 4 032 finite buckets per metric, in range", () => {
    for (const s of graded()) {
      expect(s.buckets).toBe(BUCKETS);
      for (const m of METRICS) {
        const v = s.values[m];
        expect(v.length).toBe(BUCKETS);
        expect(v.every((x) => Number.isFinite(x) && x >= 0)).toBe(true);
      }
      expect(s.values.tu_choi.every((x) => x <= 100)).toBe(true);
      expect(s.values.loi_5xx.every((x) => x <= 100)).toBe(true);
      expect(s.values.luot_hoi.every((x) => Number.isInteger(x))).toBe(true);
      expect(s.counts.refusals.every((x, t) => x <= (s.counts.requests[t] ?? 0))).toBe(true);
    }
  });

  it("puts the sample's incidents where §4 says", () => {
    expect(SAMPLE_PLAN.A).toMatchObject({ start: at(3, 10), rampEnd: at(7, 0), magnitude: 0.6 });
    expect(SAMPLE_PLAN.A.end + 1).toBe(at(8, 18));
    expect(SAMPLE_PLAN.B).toMatchObject({ start: at(9, 14), levelPct: 18 });
    expect(SAMPLE_PLAN.B.end + 1).toBe(at(10, 10));
    expect(SAMPLE_PLAN.C).toMatchObject({ start: at(11, 8), level: 9_000 });
    const s = generate(SAMPLE_SEED);
    expect(s.plan).toEqual(SAMPLE_PLAN);
    expect(s.incidents).toEqual([
      { id: "A", start: at(3, 10), end: at(8, 18) - 1 },
      { id: "B", start: at(9, 14), end: at(10, 10) - 1 },
      { id: "C", start: at(11, 8), end: BUCKETS - 1 },
    ]);
  });

  it("jitters the graded nights inside the ranges, apart by the gaps, and never by fallback", () => {
    const gap = JITTER.gapHours * HOUR;
    for (const s of graded().slice(1)) {
      const { A, B, C, D } = s.plan;
      expect(s.plan).not.toEqual(SAMPLE_PLAN);
      const day = (t: number) => dayOf(t) + 1;
      expect(day(A.start)).toBeGreaterThanOrEqual(JITTER.A.days[0]);
      expect(day(A.start)).toBeLessThanOrEqual(JITTER.A.days[1]);
      expect(day(B.start)).toBeGreaterThanOrEqual(JITTER.B.days[0]);
      expect(day(B.start)).toBeLessThanOrEqual(JITTER.B.days[1]);
      expect(day(C.start)).toBeGreaterThanOrEqual(JITTER.C.days[0]);
      expect(day(C.start)).toBeLessThanOrEqual(JITTER.C.days[1]);
      expect((A.rampEnd - A.start) / HOUR).toBeGreaterThanOrEqual(JITTER.A.rampHours[0]);
      expect((A.rampEnd - A.start) / HOUR).toBeLessThanOrEqual(JITTER.A.rampHours[1]);
      expect(A.magnitude).toBeGreaterThanOrEqual(JITTER.A.magnitude[0]);
      expect(A.magnitude).toBeLessThanOrEqual(JITTER.A.magnitude[1]);
      expect(B.levelPct).toBeGreaterThanOrEqual(JITTER.B.levelPct[0]);
      expect(B.levelPct).toBeLessThanOrEqual(JITTER.B.levelPct[1]);
      expect(C.level).toBeGreaterThanOrEqual(JITTER.C.level[0]);
      expect(C.level).toBeLessThanOrEqual(JITTER.C.level[1]);
      expect(B.start - A.end - 1).toBeGreaterThanOrEqual(gap);
      expect(C.start - B.end - 1).toBeGreaterThanOrEqual(gap);
      // No two incidents (with their grace) overlap.
      const list = s.incidents;
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1];
        const cur = list[i];
        if (prev && cur) expect(cur.start).toBeGreaterThan(prev.end + STAR_RULES.graceBuckets);
      }
      if (s.shape === "variant") {
        expect(D).not.toBeNull();
        if (D) {
          expect(D.end - D.start + 1).toBe(JITTER.D.hours * HOUR);
          expect(hourOf(D.start)).toBeGreaterThanOrEqual(JITTER.D.startHours[0]);
          expect(hourOf(D.start)).toBeLessThanOrEqual(JITTER.D.startHours[1]);
          expect(D.levelPct).toBeGreaterThanOrEqual(JITTER.D.levelPct[0]);
          expect(D.levelPct).toBeLessThanOrEqual(JITTER.D.levelPct[1]);
        }
      } else {
        expect(D).toBeNull();
      }
    }
  });

  it("draws a plan for every seed it is asked, within 200 tries", () => {
    for (let seed = 1; seed <= 300; seed++) {
      expect(drawPlan(seed, true)).not.toBe(SAMPLE_PLAN);
    }
  });

  it("follows the load profile: peaks, a quiet night, weekends at about 40 %", () => {
    const s = generate(HIDDEN_SEEDS[0]);
    const mean = (keep: (t: number) => boolean) => {
      let n = 0;
      let sum = 0;
      for (let t = 0; t < s.buckets; t++)
        if (keep(t)) {
          n++;
          sum += s.values.luot_hoi[t] ?? 0;
        }
      return sum / n;
    };
    const weekday = (t: number) => dayOf(t) % 7 < 5;
    const peak = mean((t) => weekday(t) && [9, 10, 14, 15, 19, 20].includes(hourOf(t)));
    const night = mean((t) => weekday(t) && hourOf(t) >= 1 && hourOf(t) < 5);
    expect(peak).toBeGreaterThan(250);
    expect(night).toBeLessThan(peak * 0.08);
    const dayTotal = (d: number) => {
      let sum = 0;
      for (let t = d * DAY; t < (d + 1) * DAY; t++) sum += s.values.luot_hoi[t] ?? 0;
      return sum;
    };
    const weekendShare = (dayTotal(5) + dayTotal(6)) / (dayTotal(2) + dayTotal(3));
    expect(weekendShare).toBeGreaterThan(0.3);
    expect(weekendShare).toBeLessThan(0.55);
  });

  it("keeps the metrics near §4's levels outside the incidents", () => {
    for (const s of graded()) {
      const quiet = (t: number) => !inIncident(s, t);
      const noBlip = (t: number) =>
        quiet(t) && !s.blips.some((b) => t >= b.start && t < b.start + b.length);
      expect(rate(s, s.counts.refusals, quiet)).toBeGreaterThan(5);
      expect(rate(s, s.counts.refusals, quiet)).toBeLessThan(7);
      expect(rate(s, s.counts.errors, noBlip)).toBeGreaterThan(0.4);
      expect(rate(s, s.counts.errors, noBlip)).toBeLessThan(0.6);
      const nightP95: number[] = [];
      const series: number[] = [];
      for (let t = 0; t < s.plan.A.start; t++) {
        // Day 1's night: before the organic growth adds its first per cents.
        if (t < DAY && hourOf(t) < 5) nightP95.push(s.values.p95_ms[t] ?? 0);
        series.push(s.values.so_chuoi[t] ?? 0);
      }
      expect(median(nightP95)).toBeGreaterThan(s.normal.p95BaseMs * 0.95);
      expect(median(nightP95)).toBeLessThan(s.normal.p95BaseMs * 1.05);
      expect(Math.min(...series)).toBeGreaterThan(1_100);
      expect(Math.max(...series)).toBeLessThan(1_300);
    }
  });

  it("grows P95 about 0,6 % a day outside the incidents", () => {
    const s = generate(HIDDEN_SEEDS[0]);
    const nightMedian = (day: number) => {
      const xs: number[] = [];
      for (let t = (day - 1) * DAY; t < (day - 1) * DAY + 5 * HOUR; t++)
        xs.push(s.values.p95_ms[t] ?? 0);
      return median(xs);
    };
    // Day 14's night against day 1's: 13 days of growth, A long fixed.
    const growth = nightMedian(14) / nightMedian(1);
    expect(growth).toBeGreaterThan(1.03);
    expect(growth).toBeLessThan(1.15);
  });

  it("gives each night its own normal: the sample keeps §4's, the others draw theirs", () => {
    const [sample, ...others] = graded();
    expect(sample?.normal).toEqual({ p95BaseMs: MODEL.p95BaseMs, peakBoost: MODEL.p95PeakBoost });
    for (const s of others) {
      expect(s.normal.p95BaseMs).toBeGreaterThanOrEqual(NORMAL_RANGE.p95BaseMs[0]);
      expect(s.normal.p95BaseMs).toBeLessThanOrEqual(NORMAL_RANGE.p95BaseMs[1]);
      expect(s.normal.peakBoost).toBeGreaterThanOrEqual(NORMAL_RANGE.peakBoost[0]);
      expect(s.normal.peakBoost).toBeLessThanOrEqual(NORMAL_RANGE.peakBoost[1]);
    }
    expect(new Set(others.map((s) => s.normal.p95BaseMs)).size).toBe(others.length);
    expect(new Set(others.map((s) => s.normal.peakBoost)).size).toBeGreaterThan(1);
    // The incidents do not move with the normal: it has its own stream.
    expect(generate(VARIANT_SEED, "variant").plan).toEqual(drawPlan(VARIANT_SEED, true));
  });

  it("adds the night's peak boost to P95 at the weekday peak", () => {
    const s = generate(HIDDEN_SEEDS[2]);
    const pick = (hours: number[]) => {
      const xs: number[] = [];
      for (let t = 0; t < s.plan.A.start; t++)
        if (dayOf(t) % 7 < 5 && hours.includes(hourOf(t))) xs.push(s.values.p95_ms[t] ?? 0);
      return median(xs);
    };
    const boost = pick([9, 10, 14, 15]) / pick([2, 3, 4]);
    expect(boost).toBeGreaterThan(1 + s.normal.peakBoost - 0.05);
    expect(boost).toBeLessThan(1 + s.normal.peakBoost + 0.05);
  });

  it("is noisier at night: the 5-minute rates swing where the hour's do not", () => {
    const s = generate(HIDDEN_SEEDS[1]);
    const spread = (keep: (t: number) => boolean) => {
      const xs: number[] = [];
      for (let t = 0; t < s.plan.A.start; t++) if (keep(t)) xs.push(s.values.tu_choi[t] ?? 0);
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
    };
    const night = spread((t) => hourOf(t) >= 1 && hourOf(t) < 5);
    const peak = spread((t) => dayOf(t) % 7 < 5 && [9, 10, 14, 15].includes(hourOf(t)));
    expect(night).toBeGreaterThan(3 * peak);
  });

  it("shapes A as a linear ramp to its magnitude, held until the fix", () => {
    const p = SAMPLE_PLAN;
    expect(aFactor(p, p.A.start - 1)).toBe(1);
    expect(aFactor(p, p.A.start)).toBe(1);
    const mid = (p.A.start + p.A.rampEnd) / 2;
    expect(aFactor(p, mid)).toBeCloseTo(1 + p.A.magnitude / 2, 6);
    expect(aFactor(p, p.A.rampEnd)).toBe(1 + p.A.magnitude);
    expect(aFactor(p, p.A.end)).toBe(1 + p.A.magnitude);
    expect(aFactor(p, p.A.end + 1)).toBe(1);
  });

  it("raises tu_choi to B's level, so_chuoi to C's in one bucket, and 5xx to D's", () => {
    for (const s of graded()) {
      const { B, C, D } = s.plan;
      const during = rate(s, s.counts.refusals, (t) => t >= B.start && t <= B.end);
      expect(during).toBeGreaterThan(B.levelPct - 1);
      expect(during).toBeLessThan(B.levelPct + 1);
      expect(s.values.so_chuoi[C.start - 1]).toBeLessThan(1_300);
      expect(s.values.so_chuoi[C.start]).toBeGreaterThan(C.level * 0.95);
      if (D) {
        const d = rate(s, s.counts.errors, (t) => t >= D.start && t <= D.end);
        expect(d).toBeGreaterThanOrEqual(D.levelPct);
        expect(d).toBeLessThan(D.levelPct + 1);
      }
    }
  });

  it("has a few provider blips of 3–8 % for 5–10 minutes", () => {
    for (const s of graded()) {
      expect(s.blips.length).toBeGreaterThanOrEqual(MODEL.blips.min);
      expect(s.blips.length).toBeLessThanOrEqual(MODEL.blips.max);
      for (const b of s.blips) {
        expect(b.length).toBeGreaterThanOrEqual(1);
        expect(b.length).toBeLessThanOrEqual(2);
        expect(b.pct).toBeGreaterThanOrEqual(3);
        expect(b.pct).toBeLessThanOrEqual(8);
        if ((s.counts.requests[b.start] ?? 0) > 0) {
          expect(s.values.loi_5xx[b.start]).toBeGreaterThanOrEqual(b.pct);
        }
      }
      // Outside blips and D the provider stays well under 2 %.
      const plain = (t: number) =>
        !s.blips.some((b) => t >= b.start && t < b.start + b.length) &&
        !(s.plan.D && t >= s.plan.D.start && t <= s.plan.D.end);
      for (let t = 0; t < s.buckets; t++) if (plain(t)) expect(s.values.loi_5xx[t]).toBeLessThan(2);
    }
  });
});
