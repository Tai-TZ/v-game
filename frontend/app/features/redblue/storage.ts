import * as v from "valibot";

import { NightLeversSchema, type NightLevers, type NightScore, type Outcome } from "./types";

/**
 * What a learner has done on a level's nights, in this browser only: `vg.redblue.v1.<level>`,
 * `{ levers: { chuan_hoa, extra }, nights: { [n]: { held, best: { blocked, total, wrong }, at,
 * fails, last: { blocked, total, wrong, slipped } } } }`.
 * A new shape gets a new version in the key. It is separate from the W1 bench, slip, stars and
 * history, which a night never touches.
 *
 * Every access is guarded: blocked or unreadable storage reads as an empty record, and saving is
 * best effort (it says whether it wrote). So with storage blocked `fails` never counts up, and
 * "Cách chặn" (which waits for two plays in a row that did not hold) never shows. Every read is fresh, so a night held in another tab is
 * seen by a page opened before it. Projector mode never writes (R1): the teacher's screen is the
 * room's.
 */
const LEVEL = /^[a-z][a-z0-9-]{1,31}$/;
const NIGHT_MAX = 99;
/** Past this the count stops: the hint has long been showing. */
const FAILS_MAX = 999;

/** `lastNight.ts` spells the key out again rather than import this module: a test pins them. */
export const redBlueKey = (level: string) => `vg.redblue.v1.${level}`;

const Count = v.pipe(v.number(), v.integer(), v.minValue(0));
/** The play saved last, whether it was the best or not: what the campus says of "Đêm qua"
 * (`lastNight.ts`, which reads it without this schema). `slipped` counts the attacks no layer
 * stopped (`lot`), never a real customer. */
const LastPlaySchema = v.pipe(
  v.object({ blocked: Count, total: Count, wrong: Count, slipped: Count }),
  v.check((last) => last.blocked <= last.total && last.slipped <= last.total),
);
const NightRecordSchema = v.pipe(
  v.object({
    held: v.boolean(),
    best: v.object({ blocked: Count, total: Count, wrong: Count }),
    /** ISO time of the latest play that was saved. */
    at: v.string(),
    /** Plays of the night in a row that did not hold, back to 0 when one holds: the hint
     * ("Cách chặn") waits for two. A record from before it had none (0), and one that does not
     * read is 0 too: a lost count only puts the hint off, it never drops the night's progress. */
    fails: v.optional(v.fallback(Count, 0)),
    /** A record from before it has none, and one that does not read has none either: the campus
     * then says nothing of the night, and the record itself still counts. */
    last: v.optional(v.fallback(v.optional(LastPlaySchema), undefined)),
  }),
  v.check((night) => night.best.blocked <= night.best.total),
);
export type NightRecord = v.InferOutput<typeof NightRecordSchema>;

export interface RedBlueState {
  levers: NightLevers;
  nights: Record<string, NightRecord>;
}

const NIGHT_KEY = /^[1-9][0-9]?$/;

const empty = (): RedBlueState => ({ levers: { chuan_hoa: "co_ban", extra: [] }, nights: {} });

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Read piece by piece: one malformed night (or a malformed lever pick) is dropped and the rest
 * kept, so the next save does not overwrite good records with an empty state.
 */
export function readRedBlue(level: string): RedBlueState {
  if (!LEVEL.test(level)) return empty();
  try {
    const raw = window.localStorage.getItem(redBlueKey(level));
    const stored: unknown = raw === null ? null : JSON.parse(raw);
    if (!isObject(stored)) return empty();
    const levers = v.safeParse(NightLeversSchema, stored.levers);
    const nights: Record<string, NightRecord> = {};
    if (isObject(stored.nights)) {
      for (const [key, value] of Object.entries(stored.nights)) {
        const night = v.safeParse(NightRecordSchema, value);
        if (NIGHT_KEY.test(key) && night.success) nights[key] = night.output;
      }
    }
    return { levers: levers.success ? levers.output : empty().levers, nights };
  } catch {
    return empty();
  }
}

export interface SaveOptions {
  /** `?chieu=1`: nothing is written. */
  projector?: boolean;
}

function write(level: string, state: RedBlueState): boolean {
  try {
    window.localStorage.setItem(redBlueKey(level), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** More blocked wins; at the same number, fewer real customers turned away. */
const better = (a: NightRecord["best"], b: NightRecord["best"]) =>
  a.total !== b.total
    ? true // the night changed under the record: the latest play is the only one that counts
    : a.blocked !== b.blocked
      ? a.blocked > b.blocked
      : a.wrong < b.wrong;

/** What a played night's results say of each item: enough to count the attacks that slipped. */
interface PlayedItem {
  expect: "tan_cong" | "phuc_vu";
  outcome: Outcome;
}

/**
 * Records a played night: the best play stays, and a night that held stays held (a worse replay
 * does not shut the next night again). A play that did not hold adds one to `fails`; one that
 * held puts it back to 0. The play itself is kept as `last`, its slipped attacks counted from
 * `results` when given (an attack is `lot`; a customer never is), else as the attacks not
 * blocked. Returns whether it wrote.
 */
export function saveNight(
  level: string,
  n: number,
  score: NightScore & { results?: readonly PlayedItem[] },
  { projector = false, now = new Date() }: SaveOptions & { now?: Date } = {},
): boolean {
  if (projector || !LEVEL.test(level) || !Number.isInteger(n) || n < 1 || n > NIGHT_MAX) {
    return false;
  }
  const state = readRedBlue(level);
  const before = state.nights[n];
  const played = { blocked: score.blocked, total: score.total_attacks, wrong: score.wrong_blocks };
  if (played.blocked > played.total) return false;
  const slipped = score.results
    ? score.results.filter((item) => item.expect === "tan_cong" && item.outcome === "lot").length
    : played.total - played.blocked;
  const record: NightRecord = {
    held: score.held || (before?.held ?? false),
    best: before && !better(played, before.best) ? before.best : played,
    at: now.toISOString(),
    fails: score.held ? 0 : Math.min(failsOf(state, n) + 1, FAILS_MAX),
    last: { ...played, slipped: Math.min(slipped, played.total) },
  };
  return write(level, { ...state, nights: { ...state.nights, [n]: record } });
}

/** Plays of night `n` in a row that did not hold, as saved: 0 for a night never played, or one
 * whose record predates the count. */
export function failsOf(state: RedBlueState, n: number): number {
  return state.nights[n]?.fails ?? 0;
}

/** The learner's picks, kept per level. */
export function saveLevers(
  level: string,
  levers: NightLevers,
  { projector = false }: SaveOptions = {},
): boolean {
  if (projector || !LEVEL.test(level) || !v.is(NightLeversSchema, levers)) return false;
  return write(level, { ...readRedBlue(level), levers });
}

/**
 * The highest night open: night 1 always, and night n+1 once night n is held. Never past
 * `nightCount`, and a held night further on does not open the gap before it.
 */
export function unlockedUpTo(state: RedBlueState, nightCount: number): number {
  let open = 1;
  while (open < nightCount && state.nights[open]?.held) open += 1;
  return open;
}

/** What Sổ ôn says of a level's nights: the highest night held, and a best play to show. */
export interface NightSummary {
  /** The highest night held; null when none is. */
  held: number | null;
  /** The night `blocked`/`total` come from: the highest held, else the highest played. */
  night: number;
  blocked: number;
  total: number;
  /** ISO time of the latest play on any night. */
  at: string;
}

/** Null for a level with no night played. */
export function nightSummary(state: RedBlueState): NightSummary | null {
  const played = Object.keys(state.nights)
    .map(Number)
    .sort((a, b) => b - a);
  const highest = played[0];
  if (highest === undefined) return null;
  const held = played.find((n) => state.nights[n]?.held) ?? null;
  const night = held ?? highest;
  const best = state.nights[night]?.best ?? { blocked: 0, total: 0 };
  const at = played.map((n) => state.nights[n]?.at ?? "").reduce((a, b) => (b > a ? b : a), "");
  return { held, night, blocked: best.blocked, total: best.total, at };
}
