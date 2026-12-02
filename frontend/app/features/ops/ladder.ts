/**
 * The grade record and the hint ladder of Giờ cao điểm (rush-hour.md §8, overview §4 rule 5),
 * as pure functions over one record. The page keeps the record in memory and `storage.ts`
 * keeps it in this browser; the projector never stores it.
 *
 * - A grade counts once per configuration: re-grading an unchanged config gives the same result
 *   (the simulation is seeded) and moves its record to the end without adding one.
 * - Hint 1 opens on request after the first grade. Hint n + 1 opens after a look since hint n:
 *   a knob change that re-ran the sample seed.
 * - Hint 3 (the worked example) also needs three failed grades at the target star on three
 *   different configurations. A 0-call level has no pool to run out of, so that is the only way.
 */

import type { OpsConfig } from "./config";
import type { Grade } from "./grade";

export type StarNo = 1 | 2 | 3;
export type HintsOpened = 0 | 1 | 2 | 3;

export interface GradeRecord {
  /** `configKey` of the graded configuration. */
  configKey: string;
  s1: boolean;
  s2: boolean;
  s3: boolean;
  /** Epoch ms of the latest grade of this configuration. */
  at: number;
}

export interface OpsRecord {
  /** One per configuration, oldest first, at most GRADES_KEPT. */
  grades: GradeRecord[];
  hintsOpened: HintsOpened;
  /** A knob change re-ran the sample seed since hint 1 opened: hint 2 may open. */
  lookedAfterHint1: boolean;
  /** The same since hint 2: half of hint 3's gate. */
  lookedAfterHint2: boolean;
  /** The variant night (§8), set when hint 3 opens: the star it asks for, and whether it held. */
  variant: { star: StarNo; passed: boolean } | null;
}

export const GRADES_KEPT = 20;
/** Failed grades on different configurations at one star before hint 3 opens. */
export const HINT3_FAILS = 3;

export const emptyRecord = (): OpsRecord => ({
  grades: [],
  hintsOpened: 0,
  lookedAfterHint1: false,
  lookedAfterHint2: false,
  variant: null,
});

/**
 * A stable key over the normalised configuration: the same simulation input always gives the
 * same key, whatever order the fields were built in. A knob the simulation cannot read is left
 * out, so wiggling it does not make a "new" configuration: the backoff and jitter with no retry
 * at all, and Quầy chờ while the gateway does not respect retry-after (simulate.ts rule 5: no
 * queue then). Toys that are off already come as null from `configOf`.
 */
export function configKey(config: OpsConfig): string {
  const { retry } = config;
  const parts = [
    `w${config.warmup ? 1 : 0}`,
    `l${config.per_user_limit ?? "-"}`,
    `r${retry.max}`,
    retry.max > 0 ? `b${retry.backoff_s}j${retry.jitter ? 1 : 0}` : "b-",
    `a${retry.respect_retry_after ? 1 : 0}`,
    config.breaker ? `k${config.breaker.after}/${config.breaker.open_s}` : "k-",
    `f${config.fallback?.min_time_left_s ?? "-"}`,
    retry.respect_retry_after ? `q${config.queue_max_wait_s}` : "q-",
  ];
  return parts.join(".");
}

/** The lowest star a grade did not earn (stars 2 and 3 count only with star 1); null at 3. */
export function failingStar(grade: Pick<Grade, "s1" | "s2" | "s3">): StarNo | null {
  if (!grade.s1) return 1;
  if (!grade.s2) return 2;
  if (!grade.s3) return 3;
  return null;
}

/** Whether a configuration was graded before: a re-grade counts for nothing. */
export const gradedBefore = (record: OpsRecord, key: string): boolean =>
  record.grades.some((g) => g.configKey === key);

/** Adds a grade, or moves an unchanged configuration's record to the end with the new time. */
export function addGrade(record: OpsRecord, entry: GradeRecord): OpsRecord {
  const others = record.grades.filter((g) => g.configKey !== entry.configKey);
  return { ...record, grades: [...others, entry].slice(-GRADES_KEPT) };
}

/** The star the ladder works on: the one the latest grade missed; null before any grade or at 3. */
export function targetStar(record: OpsRecord): StarNo | null {
  const last = record.grades.at(-1);
  return last ? failingStar(last) : null;
}

/** Different configurations that failed at `star`: each record is one configuration. */
export const failsAt = (record: OpsRecord, star: StarNo): number =>
  record.grades.filter((g) => failingStar(g) === star).length;

/** Hint 3's gate, beyond hint 2 being open: a look since, and three failures at the target. */
export function hint3Ready(record: OpsRecord): boolean {
  const star = targetStar(record);
  return (
    record.hintsOpened === 2 &&
    record.lookedAfterHint2 &&
    star !== null &&
    failsAt(record, star) >= HINT3_FAILS
  );
}

/** The hint that may open next, or null while its gate is shut (or all three are open). */
export function nextHint(record: OpsRecord): 1 | 2 | 3 | null {
  if (targetStar(record) === null) return null;
  switch (record.hintsOpened) {
    case 0:
      return 1;
    case 1:
      return record.lookedAfterHint1 ? 2 : null;
    case 2:
      return hint3Ready(record) ? 3 : null;
    default:
      return null;
  }
}

/** Opens the next hint if its gate is open; hint 3 also sets the variant night's star. */
export function openHint(record: OpsRecord): OpsRecord {
  const next = nextHint(record);
  const star = targetStar(record);
  if (next === null || star === null) return record;
  return {
    ...record,
    hintsOpened: next,
    variant: next === 3 ? { star, passed: false } : record.variant,
  };
}

/** A knob change re-ran the sample seed: a look for the hint open at the moment. */
export function look(record: OpsRecord): OpsRecord {
  if (record.hintsOpened === 1 && !record.lookedAfterHint1) {
    return { ...record, lookedAfterHint1: true };
  }
  if (record.hintsOpened === 2 && !record.lookedAfterHint2) {
    return { ...record, lookedAfterHint2: true };
  }
  return record;
}

/** The variant night ran; a pass stays. */
export function variantRan(record: OpsRecord, passed: boolean): OpsRecord {
  if (!record.variant) return record;
  return { ...record, variant: { ...record.variant, passed: record.variant.passed || passed } };
}
