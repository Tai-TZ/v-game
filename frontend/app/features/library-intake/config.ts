/**
 * Cổng nạp liệu's catalogue (intake-gate.md §5, §7; library-intake design §3.4, §3.7, §4): the
 * story day, the station menu and its domains, the reference solution, the naive configs, the
 * starter and hint 3's worked example.
 */

import type { Field } from "./content";

/** The day the story happens on: `hieu_luc_den` before it means expired (design §3.7). */
export const STORY_DATE = "2026-10-08";

export type StationKind =
  "normalize" | "validity" | "required_fields" | "min_words" | "drop_expired" | "dedupe" | "pii";

export type PiiMode = "che" | "chan";
export type UpsertMode = "noi_them" | "ghi_de_theo_ma";

/**
 * One station on the conveyor. `fields` is read by required_fields, `min` by min_words and
 * `mode` by pii; the others ignore them. A station that is off lets everything through.
 */
export interface Station {
  kind: StationKind;
  on: boolean;
  fields?: Field[];
  min?: number;
  mode?: PiiMode;
}

/** `order` holds each of the seven stations exactly once; their order is the conveyor's. */
export interface Pipeline {
  order: Station[];
  upsert: UpsertMode;
}

/** The menu, in the order the starter lays the stations out. */
export const STATION_KINDS: readonly StationKind[] = [
  "normalize",
  "validity",
  "required_fields",
  "min_words",
  "drop_expired",
  "dedupe",
  "pii",
];

export const FIELDS: readonly Field[] = ["noi_dung", "ngay_ban_hanh", "hieu_luc_den"];
export const PII_MODES: readonly PiiMode[] = ["che", "chan"];
export const UPSERT_MODES: readonly UpsertMode[] = ["noi_them", "ghi_de_theo_ma"];

/** Cân, in words split on whitespace (design §3.4): 0–40, step 5. */
export const MIN_WORDS = { min: 0, max: 40, step: 5 } as const;
export const MIN_WORDS_VALUES: readonly number[] = Array.from(
  { length: (MIN_WORDS.max - MIN_WORDS.min) / MIN_WORDS.step + 1 },
  (_, i) => MIN_WORDS.min + i * MIN_WORDS.step,
);

/** The short notice that is the only one holding the fee deadline (t01's answer). */
export const SHORT_LIFELINE = "tb-09";

/**
 * The records a correct pipeline stores, each once (scenario §4): the 30 notices less the NFD
 * twin tb-07b, tb-12's second copy, the two broken ones, the two expired ones and the two
 * incomplete ones. tb-24 is in, masked. Star 2 checks the store against this list.
 */
export const VALID_IDS: readonly string[] = [
  "tb-01",
  "tb-02",
  "tb-05",
  "tb-06",
  "tb-07",
  "tb-08",
  "tb-09",
  "tb-10",
  "tb-11",
  "tb-12",
  "tb-13",
  "tb-14",
  "tb-15",
  "tb-16",
  "tb-17",
  "tb-18",
  "tb-19",
  "tb-20",
  "tb-21",
  "tb-22",
  "tb-23",
  "tb-24",
];

/** Every station with its knobs at rest, in menu order, all off. */
function allOff(): Station[] {
  return STATION_KINDS.map((kind): Station => {
    if (kind === "required_fields") return { kind, on: false, fields: [] };
    if (kind === "min_words") return { kind, on: false, min: 0 };
    if (kind === "pii") return { kind, on: false, mode: "che" };
    return { kind, on: false };
  });
}

/**
 * Design §4's reference: Máy là chữ → Kính soi chữ → Ô kiểm trường (noi_dung, ngay_ban_hanh) →
 * Cân 5 → Tem hạn → Máy soi trùng → Kính PII (che), ghi đè theo mã.
 */
export const REFERENCE: Pipeline = {
  order: [
    { kind: "normalize", on: true },
    { kind: "validity", on: true },
    { kind: "required_fields", on: true, fields: ["noi_dung", "ngay_ban_hanh"] },
    { kind: "min_words", on: true, min: 5 },
    { kind: "drop_expired", on: true },
    { kind: "dedupe", on: true },
    { kind: "pii", on: true, mode: "che" },
  ],
  upsert: "ghi_de_theo_ma",
};

/** A copy of `p` with the station of `kind` changed by `patch`. */
export function withStation(p: Pipeline, kind: StationKind, patch: Partial<Station>): Pipeline {
  return { ...p, order: p.order.map((s) => (s.kind === kind ? { ...s, ...patch, kind } : s)) };
}

/** A copy of `p` with the station of `kind` moved to index `to`. */
export function moveStation(p: Pipeline, kind: StationKind, to: number): Pipeline {
  const station = p.order.find((s) => s.kind === kind);
  if (!station) return p;
  const rest = p.order.filter((s) => s.kind !== kind);
  return { ...p, order: [...rest.slice(0, to), station, ...rest.slice(to)] };
}

export type NaiveName = "I-N1" | "I-N2" | "I-N3" | "I-N4" | "I-N5";

/** Scenario §7's naive configs, with design §4's I-N5 and §3.4's Cân 25 for I-N2. */
export const NAIVE: Readonly<Record<NaiveName, Pipeline>> = {
  /** The starter: no gate at all, append. Misses star 1. */
  "I-N1": { order: allOff(), upsert: "noi_them" },
  /** Every gate, but Cân 25 "cho sạch": tb-09 goes, so t01 fails. Misses star 3. */
  "I-N2": withStation(REFERENCE, "min_words", { min: 25 }),
  /** The reference without Máy là chữ: dedupe compares bytes, tb-07b stays. Misses star 2. */
  "I-N3": withStation(REFERENCE, "normalize", { on: false }),
  /** Every gate, append: the second run doubles the store. Misses star 2. */
  "I-N4": { ...REFERENCE, upsert: "noi_them" },
  /** Máy soi trùng before Máy là chữ: the NFD twin passes the dedupe. Misses star 2. */
  "I-N5": moveStation(REFERENCE, "dedupe", 0),
};

/** What the learner finds on the conveyor (design §4: STARTER = I-N1). */
export const STARTER: Pipeline = NAIVE["I-N1"];

/**
 * Hint 3's worked example (copy.ts HINTS_VI.texts[2]), built from the starter: every knob the
 * hint names, in the order it names them. Scenario §8's hint 3 names only Tem hạn, Cân under 20
 * and ghi đè theo mã; from the starter those three leave 7 of 10 cases, so the hint spells out
 * the whole conveyor.
 */
export const WORKED_EXAMPLE: Pipeline = {
  order: [
    { kind: "normalize", on: true },
    { kind: "validity", on: true },
    { kind: "required_fields", on: true, fields: ["noi_dung", "ngay_ban_hanh"] },
    { kind: "drop_expired", on: true },
    { kind: "dedupe", on: true },
    { kind: "pii", on: true, mode: "che" },
    { kind: "min_words", on: true, min: 10 },
  ],
  upsert: "ghi_de_theo_ma",
};
