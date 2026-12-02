/**
 * Vòm Sao's fixed retrieval (intake-gate.md §5): top 3 of the store by the precomputed e5 cosine
 * (design §3.5), each stored record read in the form the pipeline left it in.
 *
 * Each record id is a candidate once (ruling 2026-12-02): when `noi_them` stores an id twice, the
 * first stored copy stands for it. A doubled store therefore does not crowd the top 3; it fails
 * star 2 (the store holds every valid record once) and the diagnosis names it. Two different ids
 * with the same content, such as tb-07 and its NFD twin, stay two candidates.
 */

import { COSINES, type Variant } from "./content";
import { variantOf, type StoredRecord } from "./pipeline";

export const TOP_K = 3;

export interface Hit {
  id: string;
  variant: Variant;
  cos: number;
  /** The index in the store of the copy that stands for the id (its first). */
  index: number;
}

/** Each id once, by its first stored copy; cosine descending, then id ascending. */
export function rank(caseId: string, store: readonly StoredRecord[]): Hit[] {
  const row = COSINES[caseId];
  if (!row) throw new Error(`Không có ca ${caseId} trong bảng cosine.`);
  const seen = new Set<string>();
  const hits: Hit[] = [];
  store.forEach((record, index) => {
    if (seen.has(record.id)) return;
    seen.add(record.id);
    const variant = variantOf(record);
    const cos = row[record.id]?.[variant];
    if (cos === undefined) throw new Error(`Không có cosine cho ${record.id} (${variant}).`);
    hits.push({ id: record.id, variant, cos, index });
  });
  return hits.sort((a, b) => b.cos - a.cos || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function top3(caseId: string, store: readonly StoredRecord[]): Hit[] {
  return rank(caseId, store).slice(0, TOP_K);
}
