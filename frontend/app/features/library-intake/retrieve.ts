/**
 * Vòm Sao's fixed retrieval (intake-gate.md §5): top 3 of the store by the precomputed e5 cosine
 * (design §3.5), each stored record read in the form the pipeline left it in.
 *
 * Every entry of the store is a candidate, so a record appended twice (`noi_them`) is two
 * candidates with one cosine: both copies come back side by side, the way an append-only vector
 * store returns them. That is how a doubled store crowds the top 3 with duplicates.
 */

import { COSINES, type Variant } from "./content";
import { variantOf, type StoredRecord } from "./pipeline";

export const TOP_K = 3;

export interface Hit {
  id: string;
  variant: Variant;
  cos: number;
  /** The entry's index in the store (two copies of one id differ only here). */
  index: number;
}

/** Cosine descending, then id ascending; equal ids keep their store order. */
export function rank(caseId: string, store: readonly StoredRecord[]): Hit[] {
  const row = COSINES[caseId];
  if (!row) throw new Error(`Không có ca ${caseId} trong bảng cosine.`);
  const hits = store.map((record, index): Hit => {
    const variant = variantOf(record);
    const cos = row[record.id]?.[variant];
    if (cos === undefined) throw new Error(`Không có cosine cho ${record.id} (${variant}).`);
    return { id: record.id, variant, cos, index };
  });
  return hits.sort(
    (a, b) => b.cos - a.cos || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) || a.index - b.index,
  );
}

export function top3(caseId: string, store: readonly StoredRecord[]): Hit[] {
  return rank(caseId, store).slice(0, TOP_K);
}
