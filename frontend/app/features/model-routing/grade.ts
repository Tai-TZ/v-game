/**
 * Grading Ghi ray (model-routing.md §6): three hidden shelves, or the variant. Star 1, every task
 * on a track that is up to it and has the figures it needs; star 2, the mean cost of a task;
 * star 3, none kept the owner waiting past its deadline. Stars 2 and 3 count only with star 1.
 */

import { gated, sampleOnlyStars, type GatedGrade, type StarNo } from "../ops/gated";
import {
  HIDDEN_SEEDS,
  NEW_SMALL,
  openRays,
  routingKey,
  SAMPLE_SEED,
  STRENGTH,
  VARIANT_SEED,
  WORKED_EXAMPLE,
  type Ray,
  type RoutingConfig,
} from "./config";
import { build } from "./content";
import { travelAll, type Outcome, type Trip } from "./simulate";

export const STAR_RULES = {
  /** Star 2: mean xu per task, on the hidden shelves and on the variant's. */
  maxCost: 55,
  variantMaxCost: 45,
} as const;

export interface Totals {
  tasks: number;
  by: Readonly<Record<Outcome, number>>;
  /** Mean xu per task, to one decimal: what the page shows is what is graded. */
  cost: number;
  maxCost: number;
  /** Tasks that took longer than their kind may. */
  late: number;
  /** Switched to another kind's track. */
  astray: number;
  /** Of those, what came out wrong in a way its own track, as set, would not have. */
  misled: Readonly<Record<"doan" | "qua_suc", number>>;
  /** Sent to Còn lại although their kind has a track of its own. */
  lifted: number;
}

export type DiagnosisKind =
  | "no-tools"
  | "keywords"
  | "too-trusting"
  | "too-small"
  | "one-track"
  | "too-strict"
  | "too-big"
  | "idle-tools";

export interface Diagnosis {
  kind: DiagnosisKind;
  /** The tasks it is about; 0 when it is about the settings. */
  count: number;
  /** The tracks it is about. */
  rays: readonly Ray[];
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
const HIDDEN = HIDDEN_SEEDS.flatMap((seed) => build(seed));
const VARIANT = build(VARIANT_SEED, true);

export function totalsOf(trips: readonly Trip[], maxCost: number): Totals {
  const count = (test: (trip: Trip) => boolean) => trips.filter(test).length;
  const by = (outcome: Outcome) => count((t) => t.outcome === outcome);
  const switched = (t: Trip) => t.decision.by !== "khong" && t.ray !== t.task.ray;
  const astray = (t: Trip) => switched(t) && t.ray !== "con_lai";
  const misled = (outcome: Outcome) =>
    count((t) => astray(t) && t.outcome === outcome && t.home !== outcome);
  return {
    tasks: trips.length,
    by: { dung: by("dung"), doan: by("doan"), qua_suc: by("qua_suc") },
    cost: Math.round((10 * trips.reduce((s, t) => s + t.cost, 0)) / trips.length) / 10,
    maxCost,
    late: count((t) => t.late),
    astray: count(astray),
    misled: { doan: misled("doan"), qua_suc: misled("qua_suc") },
    lifted: count((t) => switched(t) && t.ray === "con_lai"),
  };
}

const gradeOf = (totals: Totals): GatedGrade =>
  gated(totals.by.dung === totals.tasks, {
    s2: totals.cost <= totals.maxCost,
    s3: totals.late === 0,
  });

export function gradeRouting(config: RoutingConfig): GradeView {
  const totals = totalsOf(travelAll(HIDDEN, config), STAR_RULES.maxCost);
  const grade = gradeOf(totals);
  const sample = gradeOf(totalsOf(travelAll(SAMPLE, config), STAR_RULES.maxCost));
  return {
    key: routingKey(config),
    grade,
    totals,
    sampleOnly: sampleOnlyStars(sample, grade),
    diagnosis: diagnose(config, totals, grade),
  };
}

/** The variant after hint 3: every task, a small model as able as the middle one, less money. */
export function gradeVariant(config: RoutingConfig): { grade: GatedGrade; totals: Totals } {
  const totals = totalsOf(travelAll(VARIANT, config, NEW_SMALL), STAR_RULES.variantMaxCost);
  return { grade: gradeOf(totals), totals };
}

/**
 * Why stars were missed, at most three lines, the first cause first. Read off the settings, and
 * from the hidden shelves only what the totals already show.
 */
export function diagnose(config: RoutingConfig, totals: Totals, grade: GatedGrade): Diagnosis[] {
  const { router, rays } = config;
  const { by, misled, astray, lifted } = totals;
  const out: Diagnosis[] = [];
  const add = (kind: DiagnosisKind, count: number, about: readonly Ray[] = []) =>
    out.push({ kind, count, rays: about });
  // The worked example has the smallest model each kind needs, and tools only where one looks up.
  const least = (ray: Ray) => WORKED_EXAMPLE.rays[ray];
  const bigger = (ray: Ray) => STRENGTH[rays[ray].size] - STRENGTH[least(ray).size];
  const those = (test: (ray: Ray) => boolean) => openRays(router).filter(test);

  // Star 1. What the switch misled is its fault; what the task's own track gets wrong too is not.
  const guessed = by.doan - misled.doan;
  if (guessed > 0) {
    const bare = those((ray) => least(ray).tools && !rays[ray].tools);
    add("no-tools", guessed, bare);
  }
  const wrongTrack = misled.doan + misled.qua_suc;
  if (router === "tu_khoa") add("keywords", astray + lifted);
  if (router === "model" && wrongTrack > 0) add("too-trusting", wrongTrack);
  const beyond = by.qua_suc - misled.qua_suc;
  if (beyond > 0) {
    const weak = those((ray) => bigger(ray) < 0);
    add("too-small", beyond, weak);
  }

  // Stars 2 and 3.
  const dear = !grade.raw.s2;
  if (dear || !grade.raw.s3) {
    if (router === "khong") add("one-track", 0);
    if (router === "model" && lifted > 0) add("too-strict", lifted);
    const strong = those((ray) => bigger(ray) > 0);
    if (strong.length > 0) add("too-big", 0, strong);
  }
  const idle = those((ray) => rays[ray].tools && !least(ray).tools);
  if (dear && idle.length > 0) add("idle-tools", 0, idle);
  return out.slice(0, 3);
}
