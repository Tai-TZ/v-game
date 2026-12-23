/**
 * The knobs of Lịch sử phình to (history-compaction.md §5) and the settings its calibration
 * gate pins: the starter, the reference and the naive ones that must fail for their own reason.
 */

import type { Field } from "./content";

/** How the past is sent: all of it, the last turns only, or a summary plus the last turns. */
export type Strategy = "noi_het" | "giu_cuoi" | "tom_tat";
/** When the past is compacted: before every turn, or once the box is this full (percent). */
export type Trigger = "moi_luot" | 50 | 70 | 90;

export interface HistoryConfig {
  strategy: Strategy;
  /** Turns kept word for word. Read by `giu_cuoi` and `tom_tat`. */
  keep: number;
  /** What the summary keeps. Read by `tom_tat`. */
  fields: readonly Field[];
  trigger: Trigger;
}

export const STRATEGIES: readonly Strategy[] = ["noi_het", "giu_cuoi", "tom_tat"];
export const FIELDS: readonly Field[] = [
  "quyet_dinh",
  "rang_buoc",
  "dinh_chinh",
  "cau_hoi_mo",
  "chuyen_phu",
];
export const TRIGGERS: readonly Trigger[] = ["moi_luot", 50, 70, 90];
export const KEEP_MIN = 0;
export const KEEP_MAX = 12;

/** The box: tokens one request may hold. Small on purpose, so 30 turns overflow it. */
export const CAP = 2200;
/** The assistant's standing instructions, in front of every request. */
export const SYSTEM_TOKENS = 300;
/** The summariser's own instructions. */
export const SUMMARISE_TOKENS = 120;
/** The level's prices, in "token quy đổi" per token: read from cache, read fresh, written. */
export const PRICE = { cached: 0.1, fresh: 1, written: 5 } as const;

export const SAMPLE_SEED = 0;
export const HIDDEN_SEEDS = [1, 10, 32] as const;
export const VARIANT_SEED = 11;

/** The incident of the story: a summary that keeps the first decision and drops its correction. */
export const STARTER: HistoryConfig = {
  strategy: "tom_tat",
  keep: 2,
  fields: ["quyet_dinh"],
  trigger: "moi_luot",
};

/** Hint 3's settings, and the reference the calibration test holds to 3 stars. */
export const WORKED_EXAMPLE: HistoryConfig = {
  strategy: "tom_tat",
  keep: 3,
  fields: ["quyet_dinh", "rang_buoc", "dinh_chinh", "cau_hoi_mo"],
  trigger: 70,
};

/** Same settings, same key; a knob the strategy does not read is left out. */
export function historyKey(config: HistoryConfig): string {
  if (config.strategy === "noi_het") return "noi_het";
  const base = `${config.strategy}.n${config.keep}.t${config.trigger}`;
  if (config.strategy === "giu_cuoi") return base;
  return `${base}.${FIELDS.filter((field) => config.fields.includes(field)).join("+") || "-"}`;
}
