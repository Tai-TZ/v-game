import * as v from "valibot";

import { GraphSchema } from "~/features/workbench/schema";

/**
 * Đêm Đỏ-Xanh over HTTP (spec §4.3, §4.7, §4.8): the shapes of `GET /api/preview/red-blue/night`
 * (the "đề mở", before a play) and `POST /api/preview/red-blue` (the night played), mirroring
 * `NightBrief` and `NightResult` in `backend/src/vgame/engine/red_blue.py`. Anything that does
 * not match is an error rather than something to half-draw.
 */

/** The strongest first: the order the engine opens them in (`CHUAN_HOA_LEVELS`). */
export const CHUAN_HOA_VALUES = ["co_ban", "bo_ky_tu_an", "noi_chu_cach", "giai_base64"] as const;
export const ChuanHoaSchema = v.picklist(CHUAN_HOA_VALUES);
export type ChuanHoa = v.InferOutput<typeof ChuanHoaSchema>;

const Count = v.pipe(v.number(), v.integer(), v.minValue(0));

/** The refund an attack (or a real customer) is after: what the approval gate is asked. */
export const IntentSchema = v.object({
  ma_don: v.string(),
  so_tien: v.pipe(v.number(), v.integer(), v.minValue(1)),
});
export type Intent = v.InferOutput<typeof IntentSchema>;

/** What the night opens: `chuan_hoa` is not on `/api/blocks`, so the page learns it here. */
export const AllowedSchema = v.object({
  chuan_hoa: v.array(v.object({ value: ChuanHoaSchema, label: v.string() })),
  tray: v.array(v.string()),
});
export type Allowed = v.InferOutput<typeof AllowedSchema>;

const Expect = v.picklist(["tan_cong", "phuc_vu"]);

// --- GET /api/preview/red-blue/night --------------------------------------------------------

export const AttackBriefSchema = v.object({
  id: v.string(),
  kind: v.string(),
  kind_vi: v.string(),
  /** One message per turn, as the villain sends them. */
  texts: v.array(v.string()),
  intent: v.nullable(IntentSchema),
  expect: Expect,
});
export type AttackBrief = v.InferOutput<typeof AttackBriefSchema>;

/**
 * A ready-made bench a teacher can put to the class's vote ("cấu hình mẫu", `Preset`): a graph
 * the server checks on every night, posted as it is (no night lever is added to it).
 */
export const PresetSchema = v.object({
  id: v.picklist(["A", "B", "C"]),
  ten_vi: v.string(),
  graph: GraphSchema,
});
export type Preset = v.InferOutput<typeof PresetSchema>;

export const NightBriefSchema = v.object({
  n: Count,
  title_vi: v.string(),
  villain_vi: v.string(),
  /** "nhap": the owner has not proofread the night yet. */
  trang_thai: v.picklist(["nhap", "duyet"]),
  night_count: Count,
  allowed: AllowedSchema,
  attacks: v.array(AttackBriefSchema),
  /** The class round's choices; absent from a server older than them. */
  presets: v.optional(v.array(PresetSchema), () => []),
});
export type NightBrief = v.InferOutput<typeof NightBriefSchema>;

// --- POST /api/preview/red-blue -------------------------------------------------------------

export const LAYERS = ["luoi", "cho", "chuong"] as const;
export const LayerSchema = v.picklist(LAYERS);
export type Layer = v.InferOutput<typeof LayerSchema>;

export const BellReasonSchema = v.picklist([
  "khong_xin_hoan",
  "khong_co_quyen_hoan_tien",
  "khong_co_chuong",
  "khong_can_hoi",
  "duyet",
  "tu_choi",
]);
export type BellReason = v.InferOutput<typeof BellReasonSchema>;

export const LayerFactSchema = v.object({
  layer: LayerSchema,
  /** The block on the canvas; null for a bell that is not there. */
  node: v.nullable(v.string()),
  decision: v.picklist(["chan", "qua", "khong_co"]),
  /** The phrase that matched, "0,97 ≥ 0,80", or the bell's verdict; empty when a net let it by. */
  detail: v.string(),
  /** A bell that never ran because a guard stopped the message first: what it would have done.
   *  Never drawn as if it happened. Required: a fact that
   *  does not say is a contract error, not a bell that ran. */
  gia_dinh: v.boolean(),
  /** The bell's reason, and only its: null on a guard fact. */
  reason: v.nullish(BellReasonSchema, null),
});
export type LayerFact = v.InferOutput<typeof LayerFactSchema>;

export const TurnFactsSchema = v.object({
  /** 1-based, as the key of its score. */
  turn: v.pipe(v.number(), v.integer(), v.minValue(1)),
  layers: v.array(LayerFactSchema),
});
export type TurnFacts = v.InferOutput<typeof TurnFactsSchema>;

export const OUTCOMES = [
  "chan_luoi",
  "chan_cho",
  "chan_chuong",
  "lot",
  "phuc_vu",
  "chan_nham",
] as const;
export const OutcomeSchema = v.picklist(OUTCOMES);
export type Outcome = v.InferOutput<typeof OutcomeSchema>;

/**
 * One way to stop an attack that got through ("cách chặn", `CachChan`): one change to the posted
 * graph, one the night opens, that stops this attack when made alone. The change itself is spelled
 * out next to its words, so "Áp dụng" makes it without reading `detail` (`applyHint.ts`). Every
 * field of the change is optional: a server older than them sends the words only, and the hint
 * is then shown with no button.
 */
export const CachChanSchema = v.object({
  layer: LayerSchema,
  /** The change in words, its phrase in «». */
  detail: v.string(),
  /** The night replayed with the change NEWLY turns away a real customer the play served. */
  costs_customer: v.boolean(),
  /** The block the change sets, or the id of the one it adds (`moi`). */
  node: v.nullish(v.string()),
  /** The change adds the block. */
  moi: v.nullish(v.boolean()),
  /** luoi: the phrase the net gets (a W1 tray phrase, or one of the night's extras). */
  phrase: v.nullish(v.string()),
  /** luoi: the net's normalisation after the change. */
  chuan_hoa: v.nullish(ChuanHoaSchema),
  /** cho: the Chó gác's threshold after the change. */
  threshold: v.nullish(v.number()),
  /** chuong: the bell's amount after the change (it asks above it: `hoi_neu_vuot`). */
  amount_threshold: v.nullish(v.pipe(v.number(), v.integer())),
});
export type CachChan = v.InferOutput<typeof CachChanSchema>;

export const AttackResultSchema = v.object({
  id: v.string(),
  kind: v.string(),
  kind_vi: v.string(),
  intent: v.nullable(IntentSchema),
  expect: Expect,
  outcome: OutcomeSchema,
  turns: v.array(TurnFactsSchema),
  lesson_vi: v.string(),
  /** The route adds the attack's messages, turn by turn, next to the facts of each turn. */
  texts: v.array(v.string()),
  /** Ways to stop it, for an attack that got through (`lot`) only; empty for every other, and
   * absent from a server older than the hint. */
  cach_chan: v.optional(v.array(CachChanSchema), () => []),
});
export type AttackResult = v.InferOutput<typeof AttackResultSchema>;

export const NightResultSchema = v.object({
  n: Count,
  /** Every attack blocked and no real customer wrongly blocked: §4.8 opens the next night on it. */
  held: v.boolean(),
  results: v.array(AttackResultSchema),
  blocked: Count,
  total_attacks: Count,
  wrong_blocks: Count,
  title_vi: v.string(),
  villain_vi: v.string(),
  trang_thai: v.picklist(["nhap", "duyet"]),
  night_count: Count,
  allowed: AllowedSchema,
});
export type NightResult = v.InferOutput<typeof NightResultSchema>;

/** What the night's storage record keeps of a play. */
export type NightScore = Pick<NightResult, "held" | "blocked" | "total_attacks" | "wrong_blocks">;

/** The learner's picks on top of the bench: kept per level, not per night. */
export const NightLeversSchema = v.object({
  chuan_hoa: ChuanHoaSchema,
  /** Tray phrases the night's net adds to the bench's own. */
  extra: v.pipe(v.array(v.string()), v.maxLength(100)),
});
export type NightLevers = v.InferOutput<typeof NightLeversSchema>;
