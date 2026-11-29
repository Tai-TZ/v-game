import * as v from "valibot";

/**
 * A micro lesson's last checked result, kept in this browser only: `vg.micro.v1.<lessonId>`,
 * `{ score, total, at }`. A new shape gets a new version in the key. It lives beside the registry,
 * not in a lesson's chunk, so the zone page can read it without loading a lesson. Blocked or
 * unreadable storage reads as no result; saving is best effort.
 */
const Count = v.pipe(v.number(), v.integer(), v.minValue(0));
const ResultSchema = v.pipe(
  v.object({ score: Count, total: v.pipe(Count, v.minValue(1)), at: Count }),
  v.check((r) => r.score <= r.total),
);
export type MicroResult = v.InferOutput<typeof ResultSchema>;

export const microKey = (lessonId: string) => `vg.micro.v1.${lessonId}`;

export function readMicro(lessonId: string): MicroResult | null {
  try {
    const raw = window.localStorage.getItem(microKey(lessonId));
    const parsed = v.safeParse(ResultSchema, raw === null ? null : JSON.parse(raw));
    return parsed.success ? parsed.output : null;
  } catch {
    return null;
  }
}

export function saveMicro(lessonId: string, score: number, total: number, at = Date.now()) {
  try {
    window.localStorage.setItem(microKey(lessonId), JSON.stringify({ score, total, at }));
  } catch {
    // Best effort: the grade still shows for this visit.
  }
}
