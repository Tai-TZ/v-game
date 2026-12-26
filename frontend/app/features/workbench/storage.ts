import * as v from "valibot";

import { benchFromGraph, type Bench, type Env } from "./bench";
import { CONFIDENCE, EMPTY_SLIP, isEmptySlip, type Slip } from "./guess";
import { GraphSchema, type Graph } from "./schema";
import { readJson, writeJson } from "./store";

/** The player's last graph per level, in this browser only (W8). */
const key = (levelId: string) => `vg.bench.v1.${levelId}`;
const SavedSchema = v.object({ version: v.number(), graph: GraphSchema });

export interface Saved {
  bench: Bench | null;
  /** A saved graph existed but no longer fits the level (version, values, shape). */
  discarded: boolean;
}

export function loadSaved(env: Env): Saved {
  const kept = readJson(key(env.level.id));
  if (kept === null) return { bench: null, discarded: false };
  const parsed = v.safeParse(SavedSchema, kept);
  const bench =
    parsed.success && parsed.output.version === env.level.version
      ? benchFromGraph(env, parsed.output.graph)
      : null;
  return { bench, discarded: bench === null };
}

/** True when the graph was written. */
export const save = (levelId: string, version: number, graph: Graph): boolean =>
  writeJson(key(levelId), { version, graph });

// --- Guess slip draft (B1): per level, dropped once a run takes it ---------------------------

const slipKey = (levelId: string) => `vg.guess.v1.${levelId}`;
const Count = v.pipe(v.number(), v.integer(), v.minValue(0));
const SlipSchema = v.object({
  passed: v.nullable(Count),
  failing: v.array(Count),
  bets: v.record(v.string(), v.object({ pass: v.boolean(), confidence: v.picklist(CONFIDENCE) })),
  // Optional: drafts written before the levels had questions of their own have none.
  asks: v.optional(v.record(v.string(), Count)),
});

/** The draft slip of a level, or an empty one when there is none or it cannot be read. */
export function loadSlip(levelId: string): Slip {
  const parsed = v.safeParse(SlipSchema, readJson(slipKey(levelId)));
  if (!parsed.success) return EMPTY_SLIP;
  const { asks, ...rest } = parsed.output;
  return asks === undefined ? rest : { ...rest, asks };
}

/** Best effort: an empty slip removes the draft. */
export function saveSlip(levelId: string, slip: Slip): void {
  writeJson(slipKey(levelId), isEmptySlip(slip) ? null : slip);
}

// --- Run history (N3): a summary of the last five runs of a level ---------------------------

const historyKey = (levelId: string) => `vg.history.v1.${levelId}`;
/** Five is what the level's history shows; a sixth costs storage and teaches nothing more. */
const KEEP = 5;

/** One option of the debrief's line 4, "Lần tới đổi đúng một thứ" -- an enum, never free text. */
const NextPickSchema = v.object({
  type: v.string(),
  param: v.optional(v.string()),
  slot: v.optional(v.picklist([0, 1, 2])),
  direction: v.picklist(["on", "off", "up", "down", "add", "remove"]),
});

const MarkSchema = v.object({
  /** The graph that ran, byte-exact, so a configuration can be put back or duplicated. */
  body: v.string(),
  /** Minted on write: the reducer's runId dies with the page, and the strip needs an order. */
  at: v.pipe(v.number(), v.integer(), v.minValue(0)),
  stars: v.picklist([0, 1, 2, 3]),
  tokens: Count,
  budget: Count,
  /** Per case, for the regression strip: which case broke when, and under which role. */
  cases: v.array(
    v.object({
      n: Count,
      // "review" never reaches here (variant runs earn no stars), but the type is the run's own.
      role: v.picklist(["visible", "hidden", "trap", "review"]),
      passed: v.boolean(),
    }),
  ),
  /**
   * The debrief's line 3 and line 4 picks (N20), optional so a mark from before they existed
   * still reads: `why` is the stable index into that case's menu (never the rotated display
   * position); `next` is one enum option the player chose for their next attempt.
   */
  why: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
  next: v.optional(NextPickSchema),
  /**
   * The slip's bets on this run (plan v0.7 2.4): how sure the player was, and whether the call
   * was right. Optional, so a mark from before bets were kept still reads.
   */
  bets: v.optional(v.array(v.object({ confidence: v.picklist(CONFIDENCE), right: v.boolean() }))),
});
const HistorySchema = v.object({ runs: v.array(MarkSchema) });

export type RunMark = v.InferOutput<typeof MarkSchema>;

/**
 * The level's last runs, newest first, or none when there is nothing readable.
 *
 * A summary only: the event log of one L3 run is megabytes of facts, and keeping it would fill
 * the quota a player's bench needs. Everything here is already on the client when a run
 * finishes -- the posted graph, the per-case verdicts, the stars and the tokens.
 */
export function loadHistory(levelId: string): RunMark[] {
  const parsed = v.safeParse(HistorySchema, readJson(historyKey(levelId)));
  return parsed.success ? parsed.output.runs : [];
}

/** Best effort: a browser with storage blocked keeps playing, it just has no history. */
export function recordRun(levelId: string, mark: RunMark): void {
  writeJson(historyKey(levelId), { runs: [mark, ...loadHistory(levelId)].slice(0, KEEP) });
}

/**
 * Adds the debrief's picks to the run just recorded (N20). The player makes these choices on
 * the results screen AFTER the run itself was written, so this patches `runs[0]` in place
 * rather than appending a new entry -- merging field by field, so picking line 3 does not erase
 * a line-4 pick made first. Silently does nothing without a run to attach to.
 */
export function recordExtras(
  levelId: string,
  extras: { why?: number; next?: RunMark["next"] },
): void {
  const [latest, ...rest] = loadHistory(levelId);
  if (latest) writeJson(historyKey(levelId), { runs: [{ ...latest, ...extras }, ...rest] });
}
