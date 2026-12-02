/**
 * The calibration gate (rush-hour.md §4, §7): the reference earns 3 stars on every hidden seed
 * and on the variant, and each naive config misses the star §7 gives it. One table, every
 * config over the hidden seeds. Numbers behind it: task-3 report.
 */

import { describe, expect, it } from "vitest";

import {
  HIDDEN_SEEDS,
  MODEL,
  NAIVE,
  REFERENCE,
  STARTER,
  VARIANT_SEED,
  type OpsConfig,
} from "./config";
import { STAR_RULES, grade, type Grade } from "./grade";
import { simulate, type SimResult } from "./simulate";

/** Regular questions asked in 19:00–19:01 that were not answered within 20 s. */
const minuteZeroMisses = (r: SimResult) =>
  r.events.filter(
    (e) =>
      e.final &&
      e.who === "regular" &&
      e.t_arrived < 60_000 &&
      !(e.outcome === "ok" && e.t_done - e.t_arrived <= MODEL.sloMs),
  );

interface Row {
  name: string;
  config: OpsConfig;
  /** The grade on the hidden seeds; `raw` names only the conditions the row is about. */
  expected: Pick<Grade, "stars" | "s1"> & { raw: Partial<Grade["raw"]> };
  /** Why it misses, checked on the hidden seeds' results (in HIDDEN_SEEDS order). */
  because?: (r: SimResult[]) => boolean;
}

const TABLE: Row[] = [
  {
    name: "REFERENCE",
    config: REFERENCE,
    expected: { stars: 3, s1: true, raw: { s2: true, s3: true } },
  },
  {
    // Bão thử lại: the fallback still answers in time (star 1 holds), but resending 429s at
    // once fails star 2 on both counts: the retries per minute and the call budget.
    name: "G-N1",
    config: NAIVE["G-N1"],
    expected: { stars: 2, s1: true, raw: { s2: false, s3: true } },
    because: (rs) =>
      rs.every(
        (r) =>
          r.stats.maxRetriesPerMinute > STAR_RULES.s2MaxRetriesPerMinute &&
          r.stats.providerCalls > STAR_RULES.s2MaxCallsPerAnswer * r.stats.answered,
      ),
  },
  {
    // No turnstile: the rider takes the calls and the students wait past 20 s.
    name: "G-N2",
    config: NAIVE["G-N2"],
    expected: { stars: 0, s1: false, raw: { s3: false } },
    because: (rs) => rs.every((r) => r.stats.riderMaxPerMinute > 3),
  },
  {
    // Một lỗi 503 lẻ: a lone 503 opens the breaker and closes the desk for a minute: star 1
    // only. Every opening sits on a 503's arrival, never on a 429.
    name: "G-N4",
    config: NAIVE["G-N4"],
    expected: { stars: 0, s1: false, raw: { s2: true, s3: true } },
    because: (rs) =>
      rs.every(
        (r) =>
          r.stats.breakerOpenedAt.length > 0 &&
          r.stats.breakerOpenedAt.every((at) =>
            r.events.some((e) => e.outcome === "503" && e.t_done === at),
          ) &&
          r.events.some((e) => e.outcome === "breaker"),
      ),
  },
  {
    // 1 a minute turns students away: star 3 only.
    name: "G-N5",
    config: NAIVE["G-N5"],
    expected: { stars: 2, s1: true, raw: { s2: true, s3: false } },
    because: (rs) =>
      rs.every((r) => r.stats.regularsBlockedByLimit > 0 && r.stats.riderMaxPerMinute <= 3),
  },
  {
    // No bell: the first minute waits for the API: star 1 only. The cold start is the cause:
    // the same seed with the bell misses nothing in minute 0, and every minute-0 miss without
    // it was only settled once the API woke.
    name: "G-N6",
    config: NAIVE["G-N6"],
    expected: { stars: 0, s1: false, raw: { s2: true, s3: true } },
    because: (rs) =>
      rs.every((r, i) => {
        const misses = minuteZeroMisses(r);
        const warm = minuteZeroMisses(simulate(REFERENCE, HIDDEN_SEEDS[i] ?? 0));
        return (
          misses.length > 0 && warm.length === 0 && misses.every((e) => e.t_done >= MODEL.apiWakeMs)
        );
      }),
  },
  {
    // The opening config fails at least star 1, so the learner has something to fix.
    name: "STARTER",
    config: STARTER,
    expected: { stars: 0, s1: false, raw: { s2: false, s3: false } },
  },
];

describe("the calibration gate", () => {
  for (const row of TABLE) {
    it(`${row.name} grades ${row.expected.stars} stars on the hidden seeds`, () => {
      const results = HIDDEN_SEEDS.map((seed) => simulate(row.config, seed));
      expect(grade(results)).toMatchObject(row.expected);
      if (row.because) expect(row.because(results)).toBe(true);
    });
  }

  it("gives the reference 3 stars on each hidden seed alone, and on the variant", () => {
    for (const seed of [...HIDDEN_SEEDS, VARIANT_SEED]) {
      expect(grade([simulate(REFERENCE, seed)]).stars).toBe(3);
    }
  });

  it("separates G-N1 from the reference on retries per minute", () => {
    for (const seed of HIDDEN_SEEDS) {
      const naive = simulate(NAIVE["G-N1"], seed).stats.maxRetriesPerMinute;
      const ref = simulate(REFERENCE, seed).stats.maxRetriesPerMinute;
      expect(ref).toBeLessThanOrEqual(5);
      expect(naive).toBeGreaterThan(5);
    }
  });

  // Ruling (Task 3 review): jitter earns no star, and must never cost one. The review's
  // example dropped from 2 to 0 stars with the earlier ×0.5–1.5 jitter, whose longer waits
  // pushed questions past the fallback's 15 s guard.
  it("grades a config the same with and without jitter", () => {
    const base: OpsConfig = {
      ...REFERENCE,
      breaker: null,
      retry: { max: 1, backoff_s: 4, jitter: false, respect_retry_after: false },
    };
    const jittered: OpsConfig = { ...base, retry: { ...base.retry, jitter: true } };
    for (const seeds of [[...HIDDEN_SEEDS], [VARIANT_SEED]]) {
      const plain = grade(seeds.map((s) => simulate(base, s)));
      expect(grade(seeds.map((s) => simulate(jittered, s)))).toEqual(plain);
    }
    expect(grade(HIDDEN_SEEDS.map((s) => simulate(base, s))).stars).toBe(2);
  });

  // CALIBRATION GAP (task-3 report): with the reference's other toys, nothing makes a question
  // old before it switches, so min_time_left_s 0 costs well under one late answer a night and
  // G-N3 keeps the reference's 3 stars. Pinned as it is, so a model change that closes the gap
  // shows up here and the table above can take G-N3.
  it("G-N3 (fallback with 0 s left) is not yet separated from the reference", () => {
    const results = HIDDEN_SEEDS.map((seed) => simulate(NAIVE["G-N3"], seed));
    expect(grade(results).stars).toBe(3);
  });
});
