import {
  domain,
  graphFromBench,
  inDomain,
  isAllowed,
  isLocked,
  nodeIds,
  sameJson,
  setAttached,
  setParam,
  setPhrase,
  slotParams,
  type Bench,
  type Env,
  type SlotType,
} from "~/features/workbench/bench";
import type { Graph, JsonValue } from "~/features/workbench/schema";

import { NIGHT_VI, RESULT_VI } from "./copy";
import { withNightLevers } from "./levers";
import {
  CHUAN_HOA_VALUES,
  type Allowed,
  type CachChan,
  type ChuanHoa,
  type Layer,
  type NightLevers,
} from "./types";

/**
 * "Áp dụng" on a way to stop it ("cách chặn", spec §4.8): the one change the server spelled out
 * (`CachChan` in `red_blue.py`, applied there by `apply_cach_chan`), made on the bench or on the
 * night's levers the way a learner would make it by hand.
 *
 * - luoi: a new net is attached (`moi`), starting with no phrase of its own, as the server
 *   priced it; a W1 tray phrase is picked on the bench's net, any other phrase is one of the
 *   night's extras ("Cụm thêm cho Lưới"); a stronger `chuan_hoa` is the night's lever.
 * - cho: a new Chó gác at the hint's `threshold`; one already on the bench goes down to it, never
 *   up.
 * - chuong: a new Chuông duyệt asks above the hint's `amount_threshold` ("hoi_neu_vuot"); one
 *   already on the bench goes down to it, never up, and one that always asks ("luon_hoi") stays.
 *
 * Every edit picks, raises or tightens, never drops or loosens: a way applied after another
 * never undoes it, applying the same way twice changes nothing, and no phrase is toggled off.
 * On the bench the play went out with, each edit is exactly the server's.
 */

/** The bench after the change, or null when this bench cannot hold it. */
export type BenchApply = (env: Env, bench: Bench) => Bench | null;

export type HintEdit =
  | { kind: "bench"; apply: BenchApply }
  /** The night's levers after the change. */
  | { kind: "levers"; levers: NightLevers }
  | { kind: "both"; apply: BenchApply; levers: NightLevers };

/** The bench block each layer is. */
const BLOCK: Readonly<Record<Layer, SlotType>> = {
  luoi: "pattern_guard",
  cho: "injection_classifier",
  chuong: "human_approval",
};

const same = (phrase: string) => phrase.normalize("NFC").trim();
const rank = (level: ChuanHoa) => CHUAN_HOA_VALUES.indexOf(level);

/**
 * The bench with the hint's block on it: attached when the hint adds it, else the one the hint
 * names, still attached under that id. Null for a block the level does not offer or locks, or
 * one the learner has taken off (or never had) since the play.
 */
function withBlock(env: Env, bench: Bench, hint: CachChan, type: SlotType): Bench | null {
  const { level } = env;
  if (!isAllowed(level, type) || isLocked(level, type)) return null;
  if (hint.moi) return setAttached(bench, type, true);
  return bench.attached[type] && nodeIds(level)[type] === hint.node ? bench : null;
}

/** The hint's own value fits the bench's control: a value it cannot take is no edit, even where
 * the bench's own is lower. */
function fits(env: Env, type: SlotType, param: string, value: JsonValue): boolean {
  const d = domain(env, type, param);
  return d !== null && inDomain(d, value);
}

/** The number `param` of the block on `bench`, if it has one. */
function current(env: Env, bench: Bench, type: SlotType, param: string): number | null {
  const value = slotParams(env, bench, type)[param];
  return typeof value === "number" ? value : null;
}

/** The lower of the block's own value (when it was already on the bench) and the hint's: the
 * stricter of the two, for a threshold that blocks or asks more the lower it is. */
function tighter(env: Env, bench: Bench, type: SlotType, param: string, hinted: number): number {
  const own = bench.attached[type] ? current(env, bench, type, param) : null;
  return own === null ? hinted : Math.min(own, hinted);
}

/** `param` set to `value`, or null when the bench's control cannot take that value. */
function tuned(
  env: Env,
  bench: Bench,
  type: SlotType,
  param: string,
  value: JsonValue,
): Bench | null {
  const d = domain(env, type, param);
  return d && inDomain(d, value) ? setParam(env, bench, type, param, value) : null;
}

/**
 * The edit `hint` names, as far as this page can make it: null for a hint without the change
 * spelled out (an older server), or with a change the page has no control for. `tray` is the
 * level's phrase tray (picked on the bench), `levers` the night's levers as the play went out.
 * The bench's own limits (a locked block, a value outside the control's range) are checked when
 * the edit is made, on the bench as it is then.
 */
export function hintEdit(
  hint: CachChan,
  tray: readonly string[],
  levers: NightLevers,
): HintEdit | null {
  if (typeof hint.node !== "string" || typeof hint.moi !== "boolean") return null;
  const type = BLOCK[hint.layer];
  if (hint.layer === "cho") {
    const threshold = hint.threshold;
    if (typeof threshold !== "number") return null;
    return {
      kind: "bench",
      apply: (env, bench) => {
        const on = fits(env, type, "threshold", threshold) && withBlock(env, bench, hint, type);
        if (!on) return null;
        return tuned(env, on, type, "threshold", tighter(env, bench, type, "threshold", threshold));
      },
    };
  }
  if (hint.layer === "chuong") {
    const amount = hint.amount_threshold;
    if (typeof amount !== "number") return null;
    return {
      kind: "bench",
      apply: (env, bench) => {
        const on = fits(env, type, "amount_threshold", amount) && withBlock(env, bench, hint, type);
        if (!on) return null;
        // A bell already on the bench that always asks is stricter than any amount.
        if (bench.attached[type] && slotParams(env, bench, type).policy === "luon_hoi") return on;
        const asks = tuned(env, on, type, "policy", "hoi_neu_vuot");
        const lower = tighter(env, bench, type, "amount_threshold", amount);
        return asks && tuned(env, asks, type, "amount_threshold", lower);
      },
    };
  }
  const phrase = hint.phrase;
  const level = hint.chuan_hoa;
  if (typeof phrase !== "string" || same(phrase) === "" || !level) return null;
  const onTray = tray.find((picked) => same(picked) === same(phrase));
  let after = levers;
  // Raised, never lowered: the net keeps a stronger level it already has.
  if (rank(level) > rank(after.chuan_hoa)) after = { ...after, chuan_hoa: level };
  if (onTray === undefined && !after.extra.some((extra) => same(extra) === same(phrase))) {
    after = { ...after, extra: [...after.extra, phrase] };
  }
  if (!hint.moi && onTray === undefined) return { kind: "levers", levers: after };
  const apply: BenchApply = (env, bench) => {
    let on = withBlock(env, bench, hint, type);
    // A new net starts empty, as the server priced it: not with the phrases it held before it
    // was taken off. A net already on the bench keeps its own.
    if (on && hint.moi && !bench.attached[type]) on = { ...on, phrases: [] };
    if (!on || onTray === undefined) return on;
    // `true`, never a toggle: a phrase already picked stays picked.
    return env.level.phrase_tray.includes(onTray) ? setPhrase(env.level, on, onTray, true) : null;
  };
  return after === levers ? { kind: "bench", apply } : { kind: "both", apply, levers: after };
}

/**
 * The levers to keep once the night's levers went from `shown` to `next`: `kept` is the learner's
 * record, which may hold a later night's picks the night on screen does not offer. Only what the
 * edit changed moves; nothing kept is dropped.
 */
export function keptAfter(kept: NightLevers, shown: NightLevers, next: NightLevers): NightLevers {
  const have = new Set(kept.extra.map(same));
  return {
    chuan_hoa: next.chuan_hoa === shown.chuan_hoa ? kept.chuan_hoa : next.chuan_hoa,
    extra: [...kept.extra, ...next.extra.filter((phrase) => !have.has(same(phrase)))],
  };
}

/** What making an edit did: refused (in words), or made. `changed` is false when the bench and
 * the levers already had it, or something stricter; `newNet` when it put a net on the bench;
 * `levers` are the night's levers after it. */
export type Applied =
  | { ok: false; message: string }
  | { ok: true; changed: boolean; newNet: boolean; levers: NightLevers };

/** Where an edit goes: the page's bench (it says whether it took the change) and the levers. */
export interface EditTargets {
  bench: (apply: BenchApply) => boolean;
  levers: (next: NightLevers) => void;
}

/**
 * Makes `edit` on the bench whose graph is `graph`, with the night's levers `levers` as they
 * are: the bench part first, the levers only once the bench took it, so a bench that cannot hold
 * the change leaves the levers alone too. A net the change would push past the cap is refused
 * with the cap's own words, before anything changes (`withNightLevers`). A lever edit for a
 * bench with no net (a result older than the bench) is refused too: the levers reach only a net
 * that is there.
 */
export function applyEdit(
  edit: HintEdit,
  graph: Graph,
  levers: NightLevers,
  to: EditTargets,
): Applied {
  const after = edit.kind === "bench" ? levers : edit.levers;
  const capped = (next: Graph) => {
    const levered = withNightLevers(next, after);
    return levered.ok ? null : levered.message;
  };
  // Set inside the page's call: a record, so the checker does not take them for constants.
  const bench = { changed: false, newNet: false };
  if (edit.kind !== "levers") {
    let refused: string = RESULT_VI.applyRefused;
    const took = to.bench((env, before) => {
      const next = edit.apply(env, before);
      if (next === null) return null;
      const message = capped(graphFromBench(env, next));
      if (message !== null) {
        refused = message;
        return null;
      }
      bench.changed = !sameJson(next, before);
      bench.newNet = !before.attached.pattern_guard && next.attached.pattern_guard;
      return next;
    });
    if (!took) return { ok: false, message: refused };
  } else {
    if (!graph.nodes.some((node) => node.type === "pattern_guard")) {
      return { ok: false, message: NIGHT_VI.noNet };
    }
    const message = capped(graph);
    if (message !== null) return { ok: false, message };
  }
  if (edit.kind !== "bench") to.levers(after);
  const changed = bench.changed || !sameJson(after, levers);
  return { ok: true, changed, newNet: bench.newNet, levers: after };
}

/**
 * The status line once `hint` was applied: what changed, and for a new net, the night's own
 * levers it picks up (the learner's, kept: an extra other than the hint's, a normalisation
 * stronger than "co_ban" the hint does not name). Or that nothing needed to change.
 */
export function appliedLine(
  hint: CachChan,
  applied: Extract<Applied, { ok: true }>,
  allowed: Allowed,
): string {
  if (!applied.changed) return RESULT_VI.unchanged;
  if (!applied.newNet) return RESULT_VI.applied(hint.detail);
  const { levers } = applied;
  const own = hint.phrase ? same(hint.phrase) : null;
  const extras = levers.extra.filter((phrase) => same(phrase) !== own).length;
  const level =
    levers.chuan_hoa !== "co_ban" && levers.chuan_hoa !== hint.chuan_hoa
      ? (allowed.chuan_hoa.find((choice) => choice.value === levers.chuan_hoa)?.label ??
        levers.chuan_hoa)
      : null;
  return RESULT_VI.applied(hint.detail, RESULT_VI.newNetLevers(extras, level));
}

/** What the results need to offer "Áp dụng": whether a way has an edit, and making it (a
 * refusal in words, or null once made). `key` changes with the setup and with every edit made,
 * so a refusal said under one way goes once it no longer holds. Absent on the projector. */
export interface HintApply {
  can: (hint: CachChan) => boolean;
  run: (hint: CachChan) => string | null;
  key: string;
}
