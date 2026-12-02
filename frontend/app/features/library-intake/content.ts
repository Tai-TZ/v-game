/**
 * Cổng nạp liệu's data, typed (intake-gate.md §4, §6; library-intake design §3.5, §3.6). Both
 * files are written by `uv run vgame-build-intake-cosines` from docs/content/intake and pinned
 * to the same sha256; the level reads them from here and never from docs/.
 *
 * - content.json: the 30 notices in the order they arrive, the variant lot, and the 10 cases. A
 *   hidden or trap case carries no question text, only its id, kind and answer.
 * - cosines.json: e5 cosine of every case against every record in its four forms.
 */

import content from "./data/content.json";
import cosines from "./data/cosines.json";

/** The fields Ô kiểm trường can require (scenario §5). */
export type Field = "noi_dung" | "ngay_ban_hanh" | "hieu_luc_den";

/** One notice as the trường sends it. `null` dates are absent; `hieu_luc_den: null` never ends. */
export interface Record_ {
  readonly id: string;
  readonly tieu_de: string;
  readonly noi_dung: string;
  readonly ngay_ban_hanh: string | null;
  readonly hieu_luc_den: string | null;
  readonly nguon: string;
}

export type CaseKind = "visible" | "hidden" | "trap";

/** A graded question. `question` exists for the 3 visible cases only (scenario §6). */
export interface Case {
  readonly id: string;
  readonly kind: CaseKind;
  readonly answer_id: string;
  readonly question?: string;
}

/** The four forms a record can be stored in, each embedded once at build time. */
export type Variant = "raw" | "nfc" | "masked" | "nfc_masked";

export type CosineTable = Readonly<
  Record<string, Readonly<Record<string, Readonly<Record<Variant, number>>>>>
>;

export const CONTENT_SHA256: string = content.sha256;
export const TABLE_SHA256: string = cosines.sha256;

/** The 30 notices, tb-07 before its NFD twin and tb-12 twice (scenario §4). */
export const RECORDS: readonly Record_[] = content.records;
/** The 6-record lot after hint 3 (scenario §8). */
export const VARIANT_LOT: readonly Record_[] = content.variant;
export const CASES: readonly Case[] = content.cases as readonly Case[];
export const COSINES: CosineTable = cosines.cases;

/** The build's mask, for the TypeScript mask's parity test only: never compiled at run time. */
export const BUILD_MASK: { readonly token: string } & Readonly<Record<string, string>> =
  content.mask;
