/**
 * Grading Đóng thùng context (context-packing.md §6): three hidden shelves, or the variant.
 * Star 1, every question had what it needs and no replaced version beside it; star 2, the mean
 * tokens read per question; star 3, nothing was cut: no box overflowed and every answer had room
 * to finish. Stars 2 and 3 count only with star 1.
 */

import { gated, sampleOnlyStars, type GatedGrade, type StarNo } from "../ops/gated";
import { HIDDEN_SEEDS, packingKey, SAMPLE_SEED, VARIANT_SEED, type PackingConfig } from "./config";
import { build, type Shelf } from "./content";
import { packAll, type Outcome, type Packing } from "./simulate";

export const STAR_RULES = {
  /** Star 2: mean tokens read per question, on the hidden shelves and the variant. */
  maxRead: 1_600,
} as const;

export interface Totals {
  questions: number;
  by: Readonly<Record<Outcome, number>>;
  /** Mean tokens read per question. */
  read: number;
  /** Boxes that overflowed: something was cut from the tail. */
  overflowed: number;
  /** Answers longer than the room kept for them. */
  short: number;
}

export type DiagnosisKind =
  | "replaced"
  | "this-year"
  | "overflow"
  | "copies"
  | "neighbour"
  | "few"
  | "short"
  | "whole"
  | "many";

export interface Diagnosis {
  kind: DiagnosisKind;
  count: number;
}

export interface GradeView {
  key: string;
  grade: GatedGrade;
  totals: Totals;
  /** Stars whose condition the sample meets and the hidden shelves do not. */
  sampleOnly: readonly StarNo[];
  diagnosis: readonly Diagnosis[];
}

export const SAMPLE = build(SAMPLE_SEED);
const HIDDEN = HIDDEN_SEEDS.map((seed) => build(seed));
const VARIANT = build(VARIANT_SEED, true);

export function totalsOf(packings: readonly Packing[]): Totals {
  const boxes = packings.flatMap((p) => p.boxes);
  const count = (outcome: Outcome) => boxes.filter((b) => b.outcome === outcome).length;
  return {
    questions: boxes.length,
    by: { du: count("du"), lan: count("lan"), cu: count("cu"), thieu: count("thieu") },
    read: Math.round(boxes.reduce((s, b) => s + b.read, 0) / boxes.length),
    overflowed: boxes.filter((b) => b.cut > 0).length,
    short: boxes.filter((b) => b.short).length,
  };
}

const gradeOf = (totals: Totals): GatedGrade =>
  gated(totals.by.du === totals.questions, {
    s2: totals.read <= STAR_RULES.maxRead,
    s3: totals.short === 0 && totals.overflowed === 0,
  });

const run = (shelves: readonly Shelf[], config: PackingConfig) =>
  totalsOf(shelves.map((shelf) => packAll(shelf, config)));

export function gradePacking(config: PackingConfig): GradeView {
  const totals = run(HIDDEN, config);
  const grade = gradeOf(totals);
  const sample = packAll(SAMPLE, config);
  return {
    key: packingKey(config),
    grade,
    totals,
    sampleOnly: sampleOnlyStars(gradeOf(totalsOf([sample])), grade),
    diagnosis: diagnose(config, totals, grade),
  };
}

/** The variant shelf after hint 3: all fourteen questions, and answers half as long again. */
export function gradeVariant(config: PackingConfig): { grade: GatedGrade; totals: Totals } {
  const totals = run([VARIANT], config);
  return { grade: gradeOf(totals), totals };
}

/**
 * Why stars were missed, at most three lines, the first cause first. Read off the settings, and
 * from the hidden shelves only what the totals already show.
 */
export function diagnose(config: PackingConfig, totals: Totals, grade: GatedGrade): Diagnosis[] {
  const out: Diagnosis[] = [];
  const add = (kind: DiagnosisKind, count = 0) => out.push({ kind, count });
  const { lan, cu, thieu } = totals.by;
  if (lan + cu > 0) add("replaced", lan + cu);
  if (thieu > 0 && config.fresh === "nam_nay") add("this-year", thieu);
  if (thieu > 0 && config.piece === "muc_khop") add("neighbour", thieu);
  if (totals.overflowed > 0) add("overflow", totals.overflowed);
  if (thieu > 0 && !config.dedupe) add("copies");
  if (thieu > 0 && out.length === 0) add("few", thieu);
  if (totals.short > 0) add("short", totals.short);
  if (!grade.raw.s2) add(config.piece === "nguyen_to" ? "whole" : "many");
  return out.slice(0, 3);
}
