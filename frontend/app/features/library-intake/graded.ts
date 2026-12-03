/**
 * Chấm sao as the page shows it (intake-gate.md §5, §7, §8): the pipeline's canonical key for
 * the hint ladder, the grade's totals, the librarian's diagnosis, the lineage of each failed case
 * and the facts the 3-star praise may name. Pure: the page passes the pipeline and its two runs.
 *
 * Totals only (scenario §6): no hidden or trap case's question text is read here (the client has
 * none), and the totals sum over the cases. The lineage names a failed case by its number, the
 * record ids that broke it and the station that should have caught them, never the answer's id.
 */

import {
  FIELDS,
  MIN_WORDS_VALUES,
  SHORT_LIFELINE,
  STATION_KINDS,
  type Pipeline,
  type Station,
  type StationKind,
} from "./config";
import { CASES, RECORDS, type CaseKind } from "./content";
import { diagnose, type DiagnosisLine } from "./diagnose";
import { gradeCases, type Grade, type Offence } from "./grade";
import { runTwice, type RunResult } from "./pipeline";
import { hasPii, type Reason, type StepDetail } from "./stations";

export interface Runs {
  first: RunResult;
  second: RunResult;
}

const FIELD_CODE = { noi_dung: "c", ngay_ban_hanh: "b", hieu_luc_den: "h" } as const;

/**
 * The pipeline's key for the hint ladder (overview §4 rule 5: re-grading an unchanged pipeline
 * counts for nothing). Canonical: two pipelines share a key exactly when every record meets the
 * same stations with the same settings in the same order, so they run and grade alike. It holds
 * the order of the stations that act and every setting each one reads, and the Công tắc ghi.
 * A station that cannot drop or change a record (off, Ô kiểm trường with no field, Cân at 0)
 * passes everything through, so it adds nothing: moving or tuning it is not a new pipeline.
 *
 * "n.v.fcb.w5.e.d.pc|g" is the reference. At most 23 characters, under storage's 80.
 */
export function pipelineKey(p: Pipeline): string {
  const parts = p.order.flatMap((s): string[] => {
    if (!s.on) return [];
    switch (s.kind) {
      case "normalize":
        return ["n"];
      case "validity":
        return ["v"];
      case "required_fields": {
        const fields = FIELDS.filter((f) => s.fields?.includes(f));
        return fields.length === 0 ? [] : [`f${fields.map((f) => FIELD_CODE[f]).join("")}`];
      }
      case "min_words":
        return (s.min ?? 0) > 0 ? [`w${s.min ?? 0}`] : [];
      case "drop_expired":
        return ["e"];
      case "dedupe":
        return ["d"];
      case "pii":
        return [`p${s.mode === "chan" ? "x" : "c"}`];
    }
  });
  return `${parts.length === 0 ? "-" : parts.join(".")}|${p.upsert === "ghi_de_theo_ma" ? "g" : "a"}`;
}

const KIND_CODE: Readonly<Record<string, StationKind>> = {
  n: "normalize",
  v: "validity",
  f: "required_fields",
  w: "min_words",
  e: "drop_expired",
  d: "dedupe",
  p: "pii",
};

/** A station at rest and off, as the starter lays it out. */
function offStation(kind: StationKind): Station {
  if (kind === "required_fields") return { kind, on: false, fields: [] };
  if (kind === "min_words") return { kind, on: false, min: 0 };
  if (kind === "pii") return { kind, on: false, mode: "che" };
  return { kind, on: false };
}

/**
 * The pipeline a stored key stands for: its acting stations in order with their settings, the
 * others off after them. The key is canonical, so this pipeline runs and grades exactly as the
 * one that was graded. Null for anything `pipelineKey` would not have written.
 */
export function pipelineFromKey(key: string): Pipeline | null {
  const [body = "", mode, ...rest] = key.split("|");
  if (rest.length > 0 || (mode !== "a" && mode !== "g")) return null;
  const acting: Station[] = [];
  if (body !== "-") {
    for (const part of body.split(".")) {
      const kind = KIND_CODE[part.charAt(0)];
      const arg = part.slice(1);
      if (!kind || acting.some((s) => s.kind === kind)) return null;
      if (kind === "required_fields") {
        const fields = FIELDS.filter((f) => arg.includes(FIELD_CODE[f]));
        acting.push({ kind, on: true, fields });
      } else if (kind === "min_words") {
        const min = Number(arg);
        if (!MIN_WORDS_VALUES.includes(min)) return null;
        acting.push({ kind, on: true, min });
      } else if (kind === "pii") {
        if (arg !== "c" && arg !== "x") return null;
        acting.push({ kind, on: true, mode: arg === "x" ? "chan" : "che" });
      } else {
        acting.push({ kind, on: true });
      }
    }
  }
  const off = STATION_KINDS.filter((k) => !acting.some((s) => s.kind === k)).map(offStation);
  const p: Pipeline = {
    order: [...acting, ...off],
    upsert: mode === "g" ? "ghi_de_theo_ma" : "noi_them",
  };
  return pipelineKey(p) === key ? p : null;
}

export interface KindTotal {
  passed: number;
  total: number;
}

/** What the grade panel may show: sums over the cases and counts over the store. */
export interface IntakeTotals {
  passed: number;
  total: number;
  byKind: Record<CaseKind, KindTotal>;
  store: {
    count: number;
    validCount: number;
    lacking: number;
    extra: number;
    repeated: number;
    sameContent: number;
    unmaskedPii: number;
    secondAdded: number;
  };
}

export function totalsOf(grade: Grade): IntakeTotals {
  const byKind: Record<CaseKind, KindTotal> = {
    visible: { passed: 0, total: 0 },
    hidden: { passed: 0, total: 0 },
    trap: { passed: 0, total: 0 },
  };
  for (const c of grade.cases) {
    byKind[c.kind].total += 1;
    if (c.pass) byKind[c.kind].passed += 1;
  }
  const s = grade.store;
  return {
    passed: grade.passed,
    total: grade.cases.length,
    byKind,
    store: {
      count: s.count,
      validCount: s.validCount,
      lacking: s.lacking.length,
      extra: s.extra.length,
      repeated: s.repeated.length,
      sameContent: s.sameContent.length,
      unmaskedPii: s.unmaskedPii.length,
      secondAdded: s.secondAdded,
    },
  };
}

/** The station that drops each reason: the one that should have caught an offender. */
export const STATION_OF: Readonly<Record<Reason, StationKind>> = {
  expired: "drop_expired",
  invalid: "validity",
  missing: "required_fields",
  short: "min_words",
  duplicate: "dedupe",
  pii: "pii",
};

/** One link from a failed case back to the record that broke it. */
export type LineageItem =
  /** A record that must not be in the top 3 is there: the station that should have caught it. */
  | { kind: "offender"; id: string; why: Offence; until: string | null; station: StationKind }
  /**
   * Two ids with the same content in the top 3. `nfd`: they differ in bytes (an NFD twin), so
   * Máy soi trùng only catches it behind Máy là chữ.
   */
  | { kind: "duplicate"; a: string; b: string; nfd: boolean }
  /** The answer is not in the store: the station that dropped it, with its chip's facts. */
  | { kind: "dropped"; station: StationKind; detail: StepDetail }
  /** The answer is in the store but ranks below the top 3. */
  | { kind: "unranked" };

export interface LineageRow {
  /** The case's number, 1 to 10, as the diagnosis names it. */
  n: number;
  kind: CaseKind;
  /** For a visible case only: its number among the samples and its question. */
  sample: { no: number; question: string } | null;
  items: LineageItem[];
}

const SOURCE = new Map(RECORDS.map((r) => [r.id, r]));
const sourceText = (id: string): string => {
  const r = SOURCE.get(id);
  return r ? `${r.tieu_de}\n${r.noi_dung}` : "";
};

/**
 * Each failed case traced back (scenario §8, "đường dòng dõi"): the offenders in its top 3, a
 * same-content pair, or where its answer went. A visible case carries its question; a hidden or
 * trap case only its number, since its text never reaches the client.
 */
export function lineageOf(grade: Grade, runs: Runs): LineageRow[] {
  const visible = CASES.filter((c) => c.kind === "visible");
  const store = runs.second.store;
  return grade.cases
    .filter((c) => !c.pass)
    .map((c): LineageRow => {
      const source = CASES.find((k) => k.id === c.id);
      const items: LineageItem[] = c.offenders.map((o) => ({
        kind: "offender",
        id: o.id,
        why: o.why,
        until: o.why === "expired" ? (SOURCE.get(o.id)?.hieu_luc_den ?? null) : null,
        station: STATION_OF[o.why],
      }));
      if (c.duplicate) {
        const [a, b] = c.duplicate;
        items.push({ kind: "duplicate", a, b, nfd: sourceText(a) !== sourceText(b) });
      }
      if (!c.answerIn && source) {
        const answer = source.answer_id;
        const kept = store.some((r) => r.id === answer);
        const drop =
          runs.second.quarantine.find((q) => q.id === answer) ??
          runs.first.quarantine.find((q) => q.id === answer);
        if (!kept && drop) {
          items.push({ kind: "dropped", station: STATION_OF[drop.reason], detail: drop.detail });
        } else {
          items.push({ kind: "unranked" });
        }
      }
      const no = visible.findIndex((v) => v.id === c.id);
      const question = source?.kind === "visible" ? source.question : undefined;
      return {
        n: c.n,
        kind: c.kind,
        sample: no >= 0 && question !== undefined ? { no: no + 1, question } : null,
        items,
      };
    });
}

/**
 * The facts the 3-star praise may name (overview §4 rule 9: praise names a skill read off the
 * facts), each read off the graded store.
 */
export interface PraiseFacts {
  /** Distinct ids in the store, and whether each valid record is there exactly once. */
  stored: number;
  eachOnce: boolean;
  secondAdded: number;
  passed: number;
  /** The short notice that alone answers a trap is in the store. */
  shortKept: boolean;
  /** Stored ids whose source carried personal data and whose stored text no longer does. */
  masked: number;
}

export function praiseOf(grade: Grade, store: RunResult["store"]): PraiseFacts {
  const s = grade.store;
  return {
    stored: new Set(store.map((r) => r.id)).size,
    eachOnce:
      s.lacking.length === 0 &&
      s.extra.length === 0 &&
      s.repeated.length === 0 &&
      s.sameContent.length === 0,
    secondAdded: s.secondAdded,
    passed: grade.passed,
    shortKept: store.some((r) => r.id === SHORT_LIFELINE),
    masked: new Set(
      store
        .filter((r) => hasPii(sourceText(r.id)) && !hasPii(`${r.tieu_de}\n${r.noi_dung}`))
        .map((r) => r.id),
    ).size,
  };
}

/** Everything the page shows of one Chấm sao. */
export interface IntakeView {
  key: string;
  grade: Grade;
  totals: IntakeTotals;
  diagnosis: DiagnosisLine[];
  lineage: LineageRow[];
  praise: PraiseFacts;
  /** Station kinds that were on in the graded pipeline, for the lineage's "đang tắt". */
  on: StationKind[];
}

/** Chấm sao: two runs from an empty store (`runs`, the page's memo), then the 10 cases. */
export function gradeIntake(p: Pipeline, runs: Runs = runTwice(p, RECORDS)): IntakeView {
  const grade = gradeCases(runs.second.store, runs.second.added);
  return {
    key: pipelineKey(p),
    grade,
    totals: totalsOf(grade),
    diagnosis: diagnose(p, runs, grade),
    lineage: lineageOf(grade, runs),
    praise: praiseOf(grade, runs.second.store),
    on: p.order.filter((s) => s.on).map((s) => s.kind),
  };
}

/**
 * Hint 1's case (scenario §8: "Câu #{n} trượt. Tờ trong thùng của nó còn hiệu lực không?"): the
 * first case with an expired record in its top 3, else the first failed case, with whether it
 * was an expired one; null when none failed (stars 2 and 3 are about the store).
 */
export function hintCase(view: IntakeView): { n: number; expired: boolean } | null {
  const expired = view.grade.cases.find((c) => c.offenders.some((o) => o.why === "expired"));
  if (expired) return { n: expired.n, expired: true };
  const failed = view.grade.cases.find((c) => !c.pass);
  return failed ? { n: failed.n, expired: false } : null;
}
