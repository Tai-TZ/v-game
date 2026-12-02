/**
 * The librarian's diagnosis (intake-gate.md §8): four templates, each filled from a graded run
 * and shown only when its situation happened, in the template order.
 */

import { SHORT_LIFELINE, type Pipeline } from "./config";
import { RECORDS } from "./content";
import { DIAGNOSIS_VI } from "./copy";
import type { Grade } from "./grade";
import type { RunResult } from "./pipeline";

export type DiagnosisLine =
  /** An expired notice reached a case's top 3: the first such case, and that notice. */
  | { kind: "expired_in_top"; n: number; id: string; until: string; text: string }
  /** Cân dropped the short notice that alone holds the fee deadline. */
  | { kind: "short_dropped"; id: string; words: number; text: string }
  /** The second run appended records: how many, and the store it left. */
  | { kind: "doubled"; added: number; count: number; text: string }
  /** Máy soi trùng off, and the first run stored records with the same content. */
  | { kind: "dedupe_off"; extra: number; a: string; b: string; text: string }
  /** Two notices equal after NFC but not in bytes are both in the store, past Máy soi trùng. */
  | { kind: "nfd_twin"; a: string; b: string; text: string };

const sourceText = (id: string): string | undefined => {
  const r = RECORDS.find((x) => x.id === id);
  return r && `${r.tieu_de}\n${r.noi_dung}`;
};

export function diagnose(
  p: Pipeline,
  run: { first: RunResult; second: RunResult },
  grade: Grade,
): DiagnosisLine[] {
  const lines: DiagnosisLine[] = [];

  for (const c of grade.cases) {
    const offender = c.offenders.find((o) => o.why === "expired");
    const until = offender && RECORDS.find((r) => r.id === offender.id)?.hieu_luc_den;
    if (offender && until) {
      lines.push({
        kind: "expired_in_top",
        n: c.n,
        id: offender.id,
        until,
        text: DIAGNOSIS_VI.expiredInTop(c.n, offender.id, until),
      });
      break;
    }
  }

  const short = run.first.quarantine.find((q) => q.id === SHORT_LIFELINE);
  if (short?.detail.reason === "short") {
    const { words } = short.detail;
    lines.push({
      kind: "short_dropped",
      id: short.id,
      words,
      text: DIAGNOSIS_VI.shortDropped(short.id, words),
    });
  }

  if (run.second.added > 0) {
    const added = run.second.added;
    const count = run.second.store.length;
    lines.push({ kind: "doubled", added, count, text: DIAGNOSIS_VI.doubled(added, count) });
  }

  const dedupeOn = p.order.some((s) => s.kind === "dedupe" && s.on);
  if (!dedupeOn) {
    // Same content after NFC within the first run's store: the copies past the first of each.
    const groups = new Map<string, string[]>();
    for (const r of run.first.store) {
      const key = `${r.tieu_de}\n${r.noi_dung}`.normalize("NFC");
      groups.set(key, [...(groups.get(key) ?? []), r.id]);
    }
    const extra = [...groups.values()].reduce((n, ids) => n + ids.length - 1, 0);
    const pair = [...groups.values()].find((ids) => ids.length > 1);
    const [a, b] = pair ?? [];
    if (extra > 0 && a !== undefined && b !== undefined) {
      lines.push({ kind: "dedupe_off", extra, a, b, text: DIAGNOSIS_VI.dedupeOff(extra, a, b) });
    }
  }

  const twin = grade.store.sameContent.find(([a, b]) => sourceText(a) !== sourceText(b));
  if (dedupeOn && twin) {
    const [a, b] = twin;
    lines.push({ kind: "nfd_twin", a, b, text: DIAGNOSIS_VI.nfdTwin(a, b) });
  }

  return lines;
}
