/**
 * Grading Lịch sử phình to (history-compaction.md §6): three hidden conversations, or the variant.
 * Star 1, every question had what it needed in the request; star 2, the mean cost of a
 * conversation; star 3, the fullest request still left room. Stars 2 and 3 count only with 1.
 */

import { gated, sampleOnlyStars, type GatedGrade, type StarNo } from "../ops/gated";
import {
  FIELDS,
  HIDDEN_SEEDS,
  historyKey,
  SAMPLE_SEED,
  VARIANT_SEED,
  type HistoryConfig,
} from "./config";
import { build, type Conversation, type Field } from "./content";
import { play, type Play } from "./simulate";

export const STAR_RULES = {
  /** Star 2: mean cost per conversation, in token quy đổi; the variant evening is longer. */
  maxCost: 13_000,
  variantMaxCost: 20_000,
  /** Star 3: the fullest request, percent of the box. */
  maxPeak: 80,
} as const;

export interface Totals {
  conversations: number;
  questions: number;
  right: number;
  /** Answered with a fact that was corrected later. */
  old: number;
  /** Nothing left about it: a fact, or a pasted file. */
  lostFacts: number;
  lostFiles: number;
  /** Mean per conversation. */
  cost: number;
  maxCost: number;
  /** Of any request in any conversation. */
  peak: number;
}

export type DiagnosisKind =
  "cut" | "dropped" | "field" | "old" | "file" | "often" | "small-talk" | "full";

export interface Diagnosis {
  kind: DiagnosisKind;
  /** For `field`: the kinds of note the summary leaves out although a question needs one. */
  fields?: readonly Field[];
  count?: number;
}

export interface GradeView {
  key: string;
  grade: GatedGrade;
  totals: Totals;
  /** Stars whose condition the sample meets and the hidden conversations do not. */
  sampleOnly: readonly StarNo[];
  diagnosis: readonly Diagnosis[];
}

const HIDDEN = HIDDEN_SEEDS.map((seed) => build(seed));
export const SAMPLE = build(SAMPLE_SEED);
const VARIANT = build(VARIANT_SEED, true);

export function totalsOf(plays: readonly Play[], maxCost: number): Totals {
  const answers = plays.flatMap((p) => p.answers);
  const lost = answers.filter((a) => a.outcome === "quen");
  const lostFiles = lost.filter((a) => a.question.needs === null).length;
  return {
    conversations: plays.length,
    questions: answers.length,
    right: answers.filter((a) => a.outcome === "dung").length,
    old: answers.filter((a) => a.outcome === "cu").length,
    lostFacts: lost.length - lostFiles,
    lostFiles,
    cost: Math.round(plays.reduce((s, p) => s + p.cost, 0) / plays.length),
    maxCost,
    peak: Math.max(...plays.map((p) => p.peak)),
  };
}

export const gradeOf = (totals: Totals): GatedGrade =>
  gated(totals.right === totals.questions, {
    s2: totals.cost <= totals.maxCost,
    s3: totals.peak <= STAR_RULES.maxPeak,
  });

const run = (conversations: readonly Conversation[], config: HistoryConfig, maxCost: number) =>
  totalsOf(
    conversations.map((c) => play(c, config)),
    maxCost,
  );

export function gradeHistory(config: HistoryConfig): GradeView {
  const totals = run(HIDDEN, config, STAR_RULES.maxCost);
  const grade = gradeOf(totals);
  const samplePlay = play(SAMPLE, config);
  const sample = gradeOf(totalsOf([samplePlay], STAR_RULES.maxCost));
  return {
    key: historyKey(config),
    grade,
    totals,
    sampleOnly: sampleOnlyStars(sample, grade),
    diagnosis: diagnose(config, samplePlay, totals, grade),
  };
}

/** The variant evening after hint 3: longer, and the stage moves twice. */
export function gradeVariant(config: HistoryConfig): { grade: GatedGrade; totals: Totals } {
  const totals = run([VARIANT], config, STAR_RULES.variantMaxCost);
  return { grade: gradeOf(totals), totals };
}

/**
 * Why stars were missed, at most three lines, the first cause first. Read off the settings and
 * the sample; from the hidden conversations only what the totals already show.
 */
export function diagnose(
  config: HistoryConfig,
  sample: Play,
  totals: Totals,
  grade: GatedGrade,
): Diagnosis[] {
  const out: Diagnosis[] = [];
  const wrong = totals.right < totals.questions;
  if (wrong && config.strategy === "noi_het") {
    out.push({ kind: "cut", count: sample.requests.filter((r) => r.cutTo > r.compactedTo).length });
  }
  if (wrong && config.strategy === "giu_cuoi") out.push({ kind: "dropped" });
  if (wrong && config.strategy === "tom_tat") {
    const missing = FIELDS.filter((f) => f !== "chuyen_phu" && !config.fields.includes(f));
    if (missing.length > 0) out.push({ kind: "field", fields: missing });
    if (totals.lostFiles > 0) out.push({ kind: "file", count: totals.lostFiles });
  }
  if (totals.old > 0) out.push({ kind: "old", count: totals.old });
  if (!grade.raw.s2 && config.strategy === "tom_tat") {
    if (config.fields.includes("chuyen_phu")) out.push({ kind: "small-talk" });
    out.push({ kind: "often", count: sample.compactions });
  }
  if (!grade.raw.s3) out.push({ kind: "full" });
  return out.slice(0, 3);
}
