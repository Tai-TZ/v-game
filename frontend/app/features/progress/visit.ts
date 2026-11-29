import { useMemo, useSyncExternalStore } from "react";
import * as v from "valibot";

/**
 * Where the player last was: the last level page they opened, in this browser only
 * (`vg.visit.v1`, `{ zone, level, at }`). It feeds "Tiếp tục" on the landing page and the hub, and
 * "Đang làm" on the zone page. A new shape gets a new key, not a migration. Blocked or unreadable
 * storage reads as no visit and saving is best effort. Projector mode never writes it: the
 * teacher's screen is the room's, and the next visit must not inherit it (lesson plan R1).
 *
 * The hub chunk is near its budget: keep this module to the record itself.
 */
export const VISIT_KEY = "vg.visit.v1";

const Slug = v.pipe(v.string(), v.regex(/^[a-z][a-z0-9-]{1,31}$/));
const VisitSchema = v.object({
  zone: Slug,
  level: Slug,
  at: v.pipe(v.number(), v.integer(), v.minValue(0)),
});
export type Visit = v.InferOutput<typeof VisitSchema>;

const rawVisit = (): string | null => {
  try {
    return window.localStorage.getItem(VISIT_KEY);
  } catch {
    return null;
  }
};

function parseVisit(raw: string | null): Visit | null {
  try {
    const parsed = v.safeParse(VisitSchema, raw === null ? null : JSON.parse(raw));
    return parsed.success ? parsed.output : null;
  } catch {
    return null;
  }
}

export const readVisit = (): Visit | null => parseVisit(rawVisit());

const never = () => () => undefined;

/**
 * The visit for a page that is pre-rendered: null on the server and while hydrating, so the
 * first paint is the same for everyone, then this browser's record. Read once; a visit written
 * later in the same page is picked up on the next page.
 */
export function useVisit(): Visit | null {
  const raw = useSyncExternalStore(never, rawVisit, () => null);
  return useMemo(() => parseVisit(raw), [raw]);
}

/** Remembers the level just opened. Ids that are not content slugs are not written. */
export function recordVisit(zone: string, level: string, at = Date.now()): void {
  const visit = { zone, level, at };
  if (!v.is(VisitSchema, visit)) return;
  try {
    window.localStorage.setItem(VISIT_KEY, JSON.stringify(visit));
  } catch {
    // Best effort: the player still plays; they just have no place to come back to.
  }
}
