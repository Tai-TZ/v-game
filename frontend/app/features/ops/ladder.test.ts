import { describe, expect, it } from "vitest";

import { NAIVE, REFERENCE, STARTER, type OpsConfig } from "./config";
import {
  addGrade,
  configKey,
  emptyRecord,
  failingStar,
  failsAt,
  GRADES_KEPT,
  gradedBefore,
  hint3Ready,
  look,
  nextHint,
  openHint,
  targetStar,
  variantRan,
  type GradeRecord,
  type OpsRecord,
} from "./ladder";

const fail1 = (key: string, at = 1): GradeRecord => ({
  configKey: key,
  s1: false,
  s2: false,
  s3: false,
  at,
});

/** Grades in order, then hints 1 and 2 opened with a look after each. */
function atHint2(keys: string[]): OpsRecord {
  let record = emptyRecord();
  for (const [i, key] of keys.entries()) record = addGrade(record, fail1(key, i));
  record = openHint(record);
  record = look(record);
  record = openHint(record);
  return look(record);
}

describe("configKey", () => {
  it("is the same for the same simulation input, whatever order the fields came in", () => {
    const shuffled = JSON.parse(
      JSON.stringify({
        queue_max_wait_s: REFERENCE.queue_max_wait_s,
        fallback: REFERENCE.fallback,
        breaker: { open_s: 30, after: 5 },
        retry: { respect_retry_after: true, jitter: true, backoff_s: 1, max: 1 },
        per_user_limit: 3,
        warmup: true,
      }),
    ) as OpsConfig;
    expect(configKey(shuffled)).toBe(configKey(REFERENCE));
  });

  it("differs for every naive config and the starter", () => {
    const keys = [REFERENCE, STARTER, ...Object.values(NAIVE)].map(configKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("leaves out the knobs the simulation cannot read", () => {
    const noRetry: OpsConfig = { ...STARTER, retry: { ...STARTER.retry, max: 0 } };
    expect(configKey({ ...noRetry, retry: { ...noRetry.retry, backoff_s: 4, jitter: true } })).toBe(
      configKey(noRetry),
    );
    // Quầy chờ only matters when the gateway respects retry-after.
    expect(configKey({ ...STARTER, queue_max_wait_s: 30 })).toBe(configKey(STARTER));
    expect(configKey({ ...REFERENCE, queue_max_wait_s: 30 })).not.toBe(configKey(REFERENCE));
    // With retries left, backoff and jitter are real inputs.
    expect(configKey({ ...STARTER, retry: { ...STARTER.retry, jitter: true } })).not.toBe(
      configKey(STARTER),
    );
  });
});

describe("the grade record", () => {
  it("names the lowest star a grade missed, star 1 first", () => {
    expect(failingStar({ s1: false, s2: false, s3: false })).toBe(1);
    expect(failingStar({ s1: true, s2: false, s3: true })).toBe(2);
    expect(failingStar({ s1: true, s2: true, s3: false })).toBe(3);
    expect(failingStar({ s1: true, s2: true, s3: true })).toBeNull();
  });

  it("keeps one record per configuration: a re-grade moves it to the end", () => {
    let record = addGrade(emptyRecord(), fail1("a", 1));
    record = addGrade(record, fail1("b", 2));
    record = addGrade(record, fail1("a", 3));
    expect(record.grades.map((g) => [g.configKey, g.at])).toEqual([
      ["b", 2],
      ["a", 3],
    ]);
    expect(gradedBefore(record, "a")).toBe(true);
    expect(gradedBefore(record, "c")).toBe(false);
  });

  it(`keeps the last ${GRADES_KEPT} configurations`, () => {
    let record = emptyRecord();
    for (let i = 0; i < GRADES_KEPT + 5; i += 1) record = addGrade(record, fail1(`k${i}`, i));
    expect(record.grades).toHaveLength(GRADES_KEPT);
    expect(record.grades[0]?.configKey).toBe("k5");
    expect(record.grades.at(-1)?.configKey).toBe(`k${GRADES_KEPT + 4}`);
  });
});

describe("the hint ladder", () => {
  it("offers nothing before the first grade, then hint 1 on request", () => {
    expect(nextHint(emptyRecord())).toBeNull();
    const graded = addGrade(emptyRecord(), fail1("a"));
    expect(nextHint(graded)).toBe(1);
    expect(openHint(graded).hintsOpened).toBe(1);
  });

  it("opens hint 2 only after a look (a knob change that re-ran the sample) since hint 1", () => {
    const one = openHint(addGrade(emptyRecord(), fail1("a")));
    expect(nextHint(one)).toBeNull();
    expect(openHint(one)).toBe(one);
    // A look before hint 1 was open does not count for hint 2.
    const early = openHint(look(addGrade(emptyRecord(), fail1("a"))));
    expect(early.lookedAfterHint1).toBe(false);
    expect(nextHint(look(one))).toBe(2);
  });

  it("keeps hint 3 shut when the same config is re-graded three times", () => {
    let record = atHint2(["a"]);
    record = addGrade(record, fail1("a", 5));
    record = addGrade(record, fail1("a", 6));
    expect(record.grades).toHaveLength(1);
    expect(failsAt(record, 1)).toBe(1);
    expect(hint3Ready(record)).toBe(false);
    expect(nextHint(record)).toBeNull();
  });

  it("opens hint 3 after three failures at the same star on three different configs", () => {
    const two = atHint2(["a", "b"]);
    expect(nextHint(two)).toBeNull();
    const three = addGrade(two, fail1("c"));
    expect(hint3Ready(three)).toBe(true);
    expect(nextHint(three)).toBe(3);
    // The failures count from before hint 2 as well, in any order.
    expect(nextHint(atHint2(["a", "b", "c"]))).toBe(3);
  });

  it("needs a look since hint 2, not just the failures", () => {
    let record = emptyRecord();
    for (const key of ["a", "b", "c"]) record = addGrade(record, fail1(key));
    record = openHint(look(openHint(record)));
    expect(record.hintsOpened).toBe(2);
    expect(nextHint(record)).toBeNull();
    expect(nextHint(look(record))).toBe(3);
  });

  it("counts only failures at the star the latest grade missed", () => {
    let record = atHint2(["a", "b"]);
    record = addGrade(record, { configKey: "c", s1: true, s2: false, s3: true, at: 9 });
    expect(targetStar(record)).toBe(2);
    expect(failsAt(record, 2)).toBe(1);
    expect(nextHint(record)).toBeNull();
  });

  it("offers no hint after a 3-star grade", () => {
    const won = addGrade(atHint2(["a"]), { configKey: "r", s1: true, s2: true, s3: true, at: 9 });
    expect(targetStar(won)).toBeNull();
    expect(nextHint(won)).toBeNull();
  });

  it("sets the variant night's star when hint 3 opens, and a pass stays", () => {
    const three = openHint(atHint2(["a", "b", "c"]));
    expect(three.hintsOpened).toBe(3);
    expect(three.variant).toEqual({ star: 1, passed: false });
    const passed = variantRan(three, true);
    expect(variantRan(passed, false).variant).toEqual({ star: 1, passed: true });
    expect(variantRan(emptyRecord(), true).variant).toBeNull();
  });
});
