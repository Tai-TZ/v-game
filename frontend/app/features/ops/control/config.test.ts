import { describe, expect, it } from "vitest";

import {
  BUCKETS,
  DAY,
  HIDDEN_SEEDS,
  HOLDS,
  INCIDENT_METRIC,
  KINDS,
  MAX_RULES,
  METRICS,
  NAIVE,
  REFERENCE,
  SAMPLE_SEED,
  STARTER,
  THRESHOLD_DOMAINS,
  VARIANT_SEED,
  WINDOWS,
  at,
  defaultRule,
  isNight,
  isWeekend,
  type Rule,
} from "./config";

/** A rule the menus and sliders can build: every field from its menu, the line on its step. */
function buildable(r: Rule): boolean {
  const d = THRESHOLD_DOMAINS[r.metric][r.kind];
  const steps = (r.threshold - d.min) / d.step;
  return (
    METRICS.includes(r.metric) &&
    KINDS.includes(r.kind) &&
    WINDOWS.includes(r.window) &&
    HOLDS.includes(r.hold) &&
    r.threshold >= d.min &&
    r.threshold <= d.max &&
    Math.abs(steps - Math.round(steps)) < 1e-9
  );
}

describe("the catalogue", () => {
  it("has 14 days of 5-minute buckets starting on a Monday", () => {
    expect(BUCKETS).toBe(4_032);
    expect(DAY).toBe(288);
    expect(at(1, 0)).toBe(0);
    expect(at(3, 10)).toBe(2 * 288 + 120);
    expect([0, 1, 2, 3, 4].map(isWeekend)).toEqual([false, false, false, false, false]);
    expect([5, 6, 12, 13].every(isWeekend)).toBe(true);
    expect(isNight(at(1, 22))).toBe(true);
    expect(isNight(at(1, 5, 55))).toBe(true);
    expect(isNight(at(1, 6))).toBe(false);
    expect(isNight(at(1, 21, 55))).toBe(false);
  });

  it("builds the reference, the naive configs, the starter and a new card from the menus", () => {
    for (const r of [...REFERENCE, ...STARTER, ...Object.values(NAIVE).flat()]) {
      expect(buildable(r), JSON.stringify(r)).toBe(true);
    }
    for (const m of METRICS) expect(buildable(defaultRule(m))).toBe(true);
    for (const set of [REFERENCE, STARTER, ...Object.values(NAIVE)]) {
      expect(set.length).toBeGreaterThan(0);
      expect(set.length).toBeLessThanOrEqual(MAX_RULES);
    }
    for (const m of METRICS)
      for (const k of KINDS) {
        const d = THRESHOLD_DOMAINS[m][k];
        expect(d.min).toBeLessThan(d.max);
        expect(buildable({ metric: m, kind: k, threshold: d.initial, window: 5, hold: 0 })).toBe(
          true,
        );
      }
  });

  it("names §5's naive configs as the scenario writes them", () => {
    expect(NAIVE["CR-N1"]).toEqual([
      { metric: "p95_ms", kind: "nguong", threshold: 4_000, window: 5, hold: 0 },
    ]);
    expect(NAIVE["CR-N2"]).toEqual([
      { metric: "loi_5xx", kind: "nguong", threshold: 2, window: 5, hold: 0 },
    ]);
    // CR-N3: the three incident metrics, 5 minutes, no hold.
    expect(NAIVE["CR-N3"].map((r) => r.metric).sort()).toEqual(["p95_ms", "so_chuoi", "tu_choi"]);
    expect(NAIVE["CR-N3"].every((r) => r.window === 5 && r.hold === 0)).toBe(true);
    // CR-N4: the reference's three, on 1-day windows.
    expect(NAIVE["CR-N4"]).toEqual(REFERENCE.slice(0, 3).map((r) => ({ ...r, window: 1440 })));
    // CR-N5: the reference without tu_choi.
    expect(NAIVE["CR-N5"]).toEqual(REFERENCE.filter((r) => r.metric !== "tu_choi"));
  });

  it("watches every incident's metric in the reference, as §5 shapes it", () => {
    const metrics = REFERENCE.map((r) => r.metric);
    for (const m of Object.values(INCIDENT_METRIC)) expect(metrics).toContain(m);
    expect(REFERENCE[0]).toMatchObject({
      metric: "p95_ms",
      kind: "so_voi_nen",
      window: 60,
      hold: 60,
    });
    expect(REFERENCE[1]).toMatchObject({
      metric: "tu_choi",
      kind: "nguong",
      threshold: 12,
      window: 60,
      hold: 15,
    });
    expect(REFERENCE[2]).toMatchObject({
      metric: "so_chuoi",
      kind: "nguong",
      threshold: 3_000,
      window: 5,
      hold: 15,
    });
  });

  it("keeps the seeds apart", () => {
    const seeds = [SAMPLE_SEED, ...HIDDEN_SEEDS, VARIANT_SEED];
    expect(new Set(seeds).size).toBe(seeds.length);
  });
});
