/**
 * The calibration gate (rush-hour.md §4, §7): the reference earns 3 stars on every hidden seed
 * and on the variant, and each naive config misses the star §7 gives it. One table, every
 * config over the hidden seeds. Numbers behind it: task-3 report.
 */

import { describe, expect, it } from "vitest";

import { HIDDEN_SEEDS, NAIVE, REFERENCE, STARTER, VARIANT_SEED, type OpsConfig } from "./config";
import { grade, type Grade } from "./grade";
import { simulate } from "./simulate";

interface Row {
  name: string;
  config: OpsConfig;
  /** The grade on the hidden seeds; `raw` names only the conditions the row is about. */
  expected: Pick<Grade, "stars" | "s1"> & { raw: Partial<Grade["raw"]> };
  /** Why it misses, checked on the hidden seeds' results. */
  because?: (r: ReturnType<typeof simulate>[]) => boolean;
}

const TABLE: Row[] = [
  {
    name: "REFERENCE",
    config: REFERENCE,
    expected: { stars: 3, s1: true, raw: { s2: true, s3: true } },
  },
  {
    // Bão thử lại: 429s resent at once trip the breaker and close the desk; star 1 goes, and
    // the retries per minute fail star 2 on their own.
    name: "G-N1",
    config: NAIVE["G-N1"],
    expected: { stars: 0, s1: false, raw: { s2: false, s3: true } },
    because: (rs) => rs.every((r) => r.stats.maxRetriesPerMinute > 5),
  },
  {
    // No turnstile: the rider takes the calls and the students wait past 20 s.
    name: "G-N2",
    config: NAIVE["G-N2"],
    expected: { stars: 0, s1: false, raw: { s3: false } },
    because: (rs) => rs.every((r) => r.stats.riderMaxPerMinute > 3),
  },
  {
    // A lone failure closes the desk for a minute: star 1 only.
    name: "G-N4",
    config: NAIVE["G-N4"],
    expected: { stars: 0, s1: false, raw: { s2: true, s3: true } },
    because: (rs) => rs.every((r) => r.events.some((e) => e.outcome === "breaker")),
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
    // No bell: the first minute waits for the API: star 1 only.
    name: "G-N6",
    config: NAIVE["G-N6"],
    expected: { stars: 0, s1: false, raw: { s2: true, s3: true } },
    because: (rs) =>
      rs.every((r) => (r.perMinute[0]?.answeredIn20 ?? 0) < (r.perMinute[0]?.arrived ?? 0)),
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

  it("separates G-N1 from the reference on retries per minute, not on jitter", () => {
    for (const seed of HIDDEN_SEEDS) {
      const naive = simulate(NAIVE["G-N1"], seed).stats.maxRetriesPerMinute;
      const ref = simulate(REFERENCE, seed).stats.maxRetriesPerMinute;
      expect(ref).toBeLessThanOrEqual(5);
      expect(naive).toBeGreaterThan(5);
    }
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
