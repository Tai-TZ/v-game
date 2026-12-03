/**
 * The variant lot after hint 3 (intake-gate.md §8): six new notices through the learner's own
 * pipeline, onto the store Chấm sao left. The clean and the short notice must pass, the one with
 * personal data must pass masked, and the expired, the broken and the NFD twin of tb-13 must be
 * blocked. Exactly that outcome, every row, or the lot fails. 0 calls.
 */

import type { Pipeline } from "./config";
import { RECORDS, VARIANT_LOT } from "./content";
import { runOnce, runTwice, type StoredRecord } from "./pipeline";
import { hasPii, type Reason } from "./stations";

export type LotOutcome = "pass" | "masked" | "blocked";

export const LOT_EXPECTED: Readonly<Record<string, LotOutcome>> = {
  "tb-x01": "pass",
  "tb-x02": "pass",
  "tb-x03": "blocked",
  "tb-x04": "blocked",
  "tb-x05": "blocked",
  "tb-x06": "masked",
};

export interface LotRow {
  id: string;
  outcome: LotOutcome;
  expected: LotOutcome;
  /** Why it was blocked, when it was. */
  reason: Reason | null;
  ok: boolean;
}

export interface LotResult {
  rows: LotRow[];
  /** Rows whose outcome is the expected one. */
  okCount: number;
  /** Every row as expected. */
  matches: boolean;
}

export function evaluateLot(
  p: Pipeline,
  base: readonly StoredRecord[] = runTwice(p, RECORDS).second.store,
): LotResult {
  const run = runOnce(p, VARIANT_LOT, base);
  const rows = VARIANT_LOT.map((record): LotRow => {
    const expected = LOT_EXPECTED[record.id] ?? "blocked";
    const blocked = run.quarantine.find((q) => q.id === record.id);
    const kept = run.store.find((r) => r.id === record.id);
    let outcome: LotOutcome = "blocked";
    if (!blocked && kept) {
      const carried = hasPii(`${record.tieu_de}\n${record.noi_dung}`);
      const left = hasPii(`${kept.tieu_de}\n${kept.noi_dung}`);
      outcome = carried && !left ? "masked" : "pass";
    }
    return {
      id: record.id,
      outcome,
      expected,
      reason: blocked?.reason ?? null,
      ok: outcome === expected,
    };
  });
  const okCount = rows.filter((r) => r.ok).length;
  return { rows, okCount, matches: okCount === rows.length };
}
