import {
  emptyRecord,
  GRADES_KEPT,
  type GradeRecord,
  type HintsOpened,
  type OpsRecord,
} from "./ladder";

/**
 * Giờ cao điểm's own record in this browser: `vg.ops.v1.<level>`, JSON
 * `{ grades: { configKey, s1, s2, s3, at }[] (last 20), hintsOpened: 0–3, lookedAfterHint1,
 * lookedAfterHint2, variant: { star, passed } | null }`. Best stars live in `vg-progress-v1`
 * (`recordStars`), never here. A new shape gets a new key, not a migration.
 *
 * Read field by field and grade by grade: a malformed field falls back to its empty value and a
 * malformed grade is dropped, so one bad entry never wipes the rest on the next save. Blocked or
 * unreadable storage reads as an empty record; saving is best effort. The projector (`?chieu=1`)
 * never calls either: the page keeps its record in memory there.
 */
const LEVEL = /^[a-z][a-z0-9-]{1,31}$/;

export const opsKey = (level: string) => `vg.ops.v1.${level}`;

// Checked by hand, not with valibot: its shared chunk is on `/play`, which must not grow.
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isBool = (value: unknown): value is boolean => typeof value === "boolean";

function asGrade(value: unknown): GradeRecord | null {
  if (!isObject(value)) return null;
  const { configKey, s1, s2, s3, at } = value;
  if (typeof configKey !== "string" || configKey.length < 1 || configKey.length > 80) return null;
  if (!isBool(s1) || !isBool(s2) || !isBool(s3)) return null;
  if (typeof at !== "number" || !Number.isInteger(at) || at < 0) return null;
  return { configKey, s1, s2, s3, at };
}

const asHints = (value: unknown): HintsOpened =>
  value === 1 || value === 2 || value === 3 ? value : 0;

function asVariant(value: unknown): OpsRecord["variant"] {
  if (!isObject(value) || !isBool(value.passed)) return null;
  const star = value.star;
  return star === 1 || star === 2 || star === 3 ? { star, passed: value.passed } : null;
}

/** Keeps every well-formed part of whatever the storage held. */
export function parseRecord(stored: unknown): OpsRecord {
  if (!isObject(stored)) return emptyRecord();
  // One record per configuration, in insertion order: a duplicate keeps the later one's place.
  const grades = new Map<string, GradeRecord>();
  if (Array.isArray(stored.grades)) {
    for (const entry of stored.grades) {
      const grade = asGrade(entry);
      if (!grade) continue;
      grades.delete(grade.configKey);
      grades.set(grade.configKey, grade);
    }
  }
  return {
    grades: [...grades.values()].slice(-GRADES_KEPT),
    hintsOpened: asHints(stored.hintsOpened),
    lookedAfterHint1: stored.lookedAfterHint1 === true,
    lookedAfterHint2: stored.lookedAfterHint2 === true,
    variant: asVariant(stored.variant),
  };
}

/**
 * The record under a full storage key: the same shape and parser for any level that reuses the
 * ladder under a key of its own (Cổng nạp liệu's `vg.intake.v1.library-intake`).
 */
export function readRecordAt(key: string): OpsRecord {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? emptyRecord() : parseRecord(JSON.parse(raw));
  } catch {
    return emptyRecord(); // storage blocked, no window, or not JSON
  }
}

/** Saves the record under a full storage key; says whether it wrote. */
export function saveRecordAt(key: string, record: OpsRecord): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function readOps(level: string): OpsRecord {
  return LEVEL.test(level) ? readRecordAt(opsKey(level)) : emptyRecord();
}

/** Saves the record; says whether it wrote. */
export function saveOps(level: string, record: OpsRecord): boolean {
  return LEVEL.test(level) ? saveRecordAt(opsKey(level), record) : false;
}
