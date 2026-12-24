/**
 * The knobs of Đóng thùng context (context-packing.md §5) and the settings its calibration gate
 * pins: the starter and the reference.
 */

/** Which sheets may enter: any, only this year's, or only those nothing has replaced. */
export type Fresh = "khong_loc" | "nam_nay" | "con_hieu_luc";
/** How much of a sheet goes in: all of it, the matched section, or that one and its neighbours. */
export type Piece = "nguyen_to" | "muc_khop" | "muc_ke";

export interface PackingConfig {
  /** Sheets taken from the search, best score first, after the filters. */
  take: number;
  fresh: Fresh;
  /** One sheet for each group of copies. */
  dedupe: boolean;
  piece: Piece;
  /** Tokens kept back for the answer: the request's max_tokens. */
  reserve: number;
}

export const FRESH: readonly Fresh[] = ["khong_loc", "nam_nay", "con_hieu_luc"];
export const PIECES: readonly Piece[] = ["nguyen_to", "muc_khop", "muc_ke"];
export const TAKE_MIN = 1;
export const TAKE_MAX = 8;
export const RESERVE_MIN = 100;
export const RESERVE_MAX = 1000;
export const RESERVE_STEP = 100;

/** The box: tokens for one request and its answer together. Small on purpose. */
export const CAP = 2400;
/** The assistant's standing instructions, in front of every request. */
export const SYSTEM_TOKENS = 300;
/** The story's year. */
export const THIS_YEAR = 2026;

export const SAMPLE_SEED = 0;
export const HIDDEN_SEEDS = [7, 18, 25] as const;
export const VARIANT_SEED = 5;

/** The incident of the story: take everything, best score first, and let the box cut the tail. */
export const STARTER: PackingConfig = {
  take: 8,
  fresh: "khong_loc",
  dedupe: false,
  piece: "nguyen_to",
  reserve: 200,
};

/** Hint 3's settings, and the reference the calibration test holds to 3 stars. */
export const WORKED_EXAMPLE: PackingConfig = {
  take: 4,
  fresh: "con_hieu_luc",
  dedupe: true,
  piece: "muc_ke",
  reserve: 500,
};

/** Same settings, same key. */
export const packingKey = ({ take, fresh, dedupe, piece, reserve }: PackingConfig): string =>
  `k${take}.${fresh}.${dedupe ? "gop" : "de"}.${piece}.r${reserve}`;
