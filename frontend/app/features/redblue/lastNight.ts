import { useMemo, useSyncExternalStore } from "react";

/**
 * The night played last on a level, for the campus (spec §4.6, §4.8): the watchtower's
 * "Đêm qua" line and the guard's turn. It reads the record `storage.ts` writes without its
 * valibot schemas, as `/play` is at its bundle budget: a hand check of the few fields it uses,
 * and anything else reads as no night. It says what the last play was, of the night with the
 * latest `at`, and nothing about the nights before it: a night can be played out of turn
 * ("Ca khó hôm nay"), so "Đêm qua" is never a claim of progress.
 *
 * It imports nothing of the app: the key (`redBlueKey` in `storage.ts`) and the projector's
 * parameter (`PROJECTOR_PARAM`) are spelled out again here, and `lastNight.test.ts` pins both, as
 * either import alone pulled a chunk into `/play`.
 */
export interface LastNight {
  n: number;
  /** That play stopped every attack and turned no real customer away. */
  held: boolean;
  /** Attacks of that play no layer stopped (`lot`); a real customer is never counted. */
  slipped: number;
}

/** The level whose nights the watchtower stands for (W1). */
export const WATCHTOWER_NIGHTS = "direct-injection";

const NIGHT_KEY = /^[1-9][0-9]?$/;
/** `redBlueKey(level)`, and `?chieu=1`'s parameter. */
export const lastNightKey = (level: string) => `vg.redblue.v1.${level}`;
export const PROJECTOR = "chieu";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/** Null for no record, one that does not parse, or one with no night played since `last`. */
export function parseLastNight(raw: string | null): LastNight | null {
  let stored: unknown;
  try {
    stored = raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(stored) || !isObject(stored.nights)) return null;
  let found: LastNight | null = null;
  let latest = "";
  for (const [key, night] of Object.entries(stored.nights)) {
    if (!NIGHT_KEY.test(key) || !isObject(night) || typeof night.at !== "string") continue;
    const { last } = night;
    if (!isObject(last) || !isCount(last.total) || !isCount(last.wrong)) continue;
    if (!isCount(last.slipped) || last.slipped > last.total) continue;
    if (night.at > latest) {
      latest = night.at;
      found = {
        n: Number(key),
        held: last.slipped === 0 && last.wrong === 0,
        slipped: last.slipped,
      };
    }
  }
  return found;
}

/** The record as stored; null when storage is blocked or the page is on the projector (R1, R8). */
function rawFor(level: string): string | null {
  try {
    if (new URLSearchParams(window.location.search).get(PROJECTOR) === "1") return null;
    return window.localStorage.getItem(lastNightKey(level));
  } catch {
    return null;
  }
}

/** The last night, read now (no hook): null on the projector or for no record. */
export const lastNight = (level: string = WATCHTOWER_NIGHTS): LastNight | null =>
  parseLastNight(rawFor(level));

/** Read once: a night played in another tab shows on the next visit to the campus. */
const never = () => () => undefined;

/**
 * The last night for a page that is pre-rendered (like `useVisit`): null on the server and while
 * hydrating, so the first paint is the same for everyone, then this browser's record.
 */
export function useLastNight(level: string = WATCHTOWER_NIGHTS): LastNight | null {
  const raw = useSyncExternalStore(
    never,
    () => rawFor(level),
    () => null,
  );
  return useMemo(() => parseLastNight(raw), [raw]);
}

/**
 * The watchtower's line: "giữ vững" for a play that held, else how many attacks slipped. A play
 * that let none slip but turned a real customer away did not hold either, and neither wording
 * is true of it: no line.
 */
export function lastNightLine(night: LastNight | null): string | null {
  if (!night) return null;
  if (night.held) return "Đêm qua: giữ vững";
  return night.slipped > 0 ? `Đêm qua: ${night.slipped} đòn lọt` : null;
}
