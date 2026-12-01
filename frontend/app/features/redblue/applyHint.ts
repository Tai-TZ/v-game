import {
  domain,
  graphFromBench,
  inDomain,
  isAllowed,
  isLocked,
  nodeIds,
  setAttached,
  setParam,
  setPhrase,
  type Bench,
  type Env,
  type SlotType,
} from "~/features/workbench/bench";
import type { Graph, JsonValue } from "~/features/workbench/schema";

import { RESULT_VI } from "./copy";
import { withNightLevers } from "./levers";
import {
  CHUAN_HOA_VALUES,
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
 * - luoi: a new net is attached (`moi`); a W1 tray phrase is picked on the bench's net, any other
 *   phrase is one of the night's extras ("Cụm thêm cho Lưới"); a stronger `chuan_hoa` is the
 *   night's lever.
 * - cho: the Chó gác attached if new, its `threshold` set.
 * - chuong: the Chuông duyệt attached if new, `policy` "hoi_neu_vuot" and its `amount_threshold`.
 *
 * Every edit picks or raises, never drops: applying the same way twice changes nothing the
 * second time, and never toggles a phrase off.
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
        const on = withBlock(env, bench, hint, type);
        return on && tuned(env, on, type, "threshold", threshold);
      },
    };
  }
  if (hint.layer === "chuong") {
    const amount = hint.amount_threshold;
    if (typeof amount !== "number") return null;
    return {
      kind: "bench",
      apply: (env, bench) => {
        const on = withBlock(env, bench, hint, type);
        const asks = on && tuned(env, on, type, "policy", "hoi_neu_vuot");
        return asks && tuned(env, asks, type, "amount_threshold", amount);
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
    const on = withBlock(env, bench, hint, type);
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

/** Where an edit goes: the page's bench (it says whether it took the change) and the levers. */
export interface EditTargets {
  bench: (apply: BenchApply) => boolean;
  levers: (next: NightLevers) => void;
}

/**
 * Makes `edit` on the bench whose graph is `graph`, with the night's levers `levers` as they
 * are: the bench part first, the levers only once the bench took it, so a bench that cannot hold
 * the change leaves the levers alone too. A net the change would push past the cap is refused
 * with the cap's own words, before anything changes (`withNightLevers`). Returns the refusal, or
 * null once the edit is made.
 */
export function applyEdit(
  edit: HintEdit,
  graph: Graph,
  levers: NightLevers,
  to: EditTargets,
): string | null {
  const after = edit.kind === "bench" ? levers : edit.levers;
  const capped = (next: Graph) => {
    const levered = withNightLevers(next, after);
    return levered.ok ? null : levered.message;
  };
  if (edit.kind !== "levers") {
    let refused: string = RESULT_VI.applyRefused;
    const took = to.bench((env, bench) => {
      const next = edit.apply(env, bench);
      if (next === null) return null;
      const message = capped(graphFromBench(env, next));
      if (message !== null) refused = message;
      return message === null ? next : null;
    });
    if (!took) return refused;
  } else {
    const message = capped(graph);
    if (message !== null) return message;
  }
  if (edit.kind !== "bench") to.levers(after);
  return null;
}

/** What the results need to offer "Áp dụng": whether a way has an edit, and making it (a
 * refusal in words, or null once made). Absent on the projector. */
export interface HintApply {
  can: (hint: CachChan) => boolean;
  run: (hint: CachChan) => string | null;
}
