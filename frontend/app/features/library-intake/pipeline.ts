/**
 * The conveyor (intake-gate.md §5): records go through the learner's stations in order, the
 * dropped ones land in the Thùng cách ly, the rest are written by the Công tắc ghi. Chấm sao runs
 * it twice from an empty store, like a cron run the next day (§5, §7). Pure and deterministic.
 */

import type { Pipeline } from "./config";
import type { Record_, Variant } from "./content";
import {
  applyStation,
  itemOf,
  seenFromStore,
  type Item,
  type Reason,
  type StepDetail,
} from "./stations";

/** A record in the store: the source's fields with the text as the stations left it. */
export interface StoredRecord extends Record_ {
  /** Máy là chữ ran on it. */
  readonly nfc: boolean;
  /** Kính PII (che) ran on it. */
  readonly masked: boolean;
}

export interface QuarantineEntry {
  id: string;
  reason: Reason;
  detail: StepDetail;
}

export interface RunResult {
  store: StoredRecord[];
  quarantine: QuarantineEntry[];
  /** Records this run appended to the store (an overwrite by id adds nothing). */
  added: number;
}

/** The precomputed form retrieval reads for a stored record (design §3.5). */
export function variantOf(record: Pick<StoredRecord, "nfc" | "masked">): Variant {
  if (record.nfc && record.masked) return "nfc_masked";
  if (record.nfc) return "nfc";
  if (record.masked) return "masked";
  return "raw";
}

const stored = (item: Item): StoredRecord => ({
  ...item.source,
  tieu_de: item.tieu_de,
  noi_dung: item.noi_dung,
  nfc: item.nfc,
  masked: item.masked,
});

/** One pass of `records` through `p`, onto a copy of `store`. */
export function runOnce(
  p: Pipeline,
  records: readonly Record_[],
  store: readonly StoredRecord[] = [],
): RunResult {
  const out = [...store];
  const quarantine: QuarantineEntry[] = [];
  const seen = seenFromStore(store);
  let added = 0;
  for (const record of records) {
    let item = itemOf(record);
    let dropped: QuarantineEntry | null = null;
    for (const station of p.order) {
      const step = applyStation(station, item, seen);
      if ("drop" in step) {
        dropped = { id: record.id, ...step.drop };
        break;
      }
      item = step.keep;
    }
    if (dropped) {
      quarantine.push(dropped);
      continue;
    }
    const at = p.upsert === "ghi_de_theo_ma" ? out.findIndex((r) => r.id === item.id) : -1;
    if (at >= 0) {
      out[at] = stored(item);
    } else {
      out.push(stored(item));
      added += 1;
    }
  }
  return { store: out, quarantine, added };
}

/** Chấm sao's two runs: the first from an empty store, the second onto what the first left. */
export function runTwice(
  p: Pipeline,
  records: readonly Record_[],
): { first: RunResult; second: RunResult } {
  const first = runOnce(p, records, []);
  const second = runOnce(p, records, first.store);
  return { first, second };
}
