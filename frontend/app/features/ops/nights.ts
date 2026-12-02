/**
 * Grading a configuration (rush-hour.md §7): the stars over the 3 hidden seeds, shown as totals
 * only, beside the same grade on the sample seed the learner plays on. No per-seed number ever
 * leaves this module: `totals` sums or takes the worst over the nights, and the per-seed
 * results are dropped once graded.
 */

import { HIDDEN_SEEDS, VARIANT_SEED, type OpsConfig } from "./config";
import { diagnose, type DiagnosisLine } from "./diagnose";
import { grade, STAR_RULES, type Grade } from "./grade";
import { configKey, type StarNo } from "./ladder";
import { simulate, type SimResult } from "./simulate";

/** What the grade panel may show of a set of nights: sums, and the worst minute of any night. */
export interface Totals {
  nights: number;
  /** Regular students' questions past Cửa xoay, and those answered within 20 s. */
  regular: number;
  inTime: number;
  calls: number;
  answered: number;
  /** The most retries in one minute of any night. */
  worstRetryMinute: number;
  /** The most answers one rider got in one minute of any night. */
  riderWorstMinute: number;
  /** Regular students the turnstile refused at least once, summed over the nights. */
  regularsBlocked: number;
}

export function totalsOf(results: readonly SimResult[]): Totals {
  const sum = (pick: (r: SimResult) => number) => results.reduce((s, r) => s + pick(r), 0);
  const worst = (pick: (r: SimResult) => number) => Math.max(0, ...results.map(pick));
  return {
    nights: results.length,
    regular: sum((r) => r.stats.regularQuestions),
    inTime: sum((r) => Math.round((r.stats.answeredIn20Pct * r.stats.regularQuestions) / 100)),
    calls: sum((r) => r.stats.providerCalls),
    answered: sum((r) => r.stats.answered),
    worstRetryMinute: worst((r) => r.stats.maxRetriesPerMinute),
    riderWorstMinute: worst((r) => r.stats.riderMaxPerMinute),
    regularsBlocked: sum((r) => r.stats.regularsBlockedByLimit),
  };
}

/** Whether a star's condition holds on the totals taken as one night (without the star-1 gate). */
export function totalsPass(totals: Totals, star: StarNo): boolean {
  switch (star) {
    case 1:
      return totals.regular === 0 || (100 * totals.inTime) / totals.regular >= STAR_RULES.s1MinPct;
    case 2:
      return (
        totals.calls <= STAR_RULES.s2MaxCallsPerAnswer * totals.answered &&
        totals.worstRetryMinute <= STAR_RULES.s2MaxRetriesPerMinute
      );
    case 3:
      return (
        totals.riderWorstMinute <= STAR_RULES.s3RiderMaxPerMinute && totals.regularsBlocked === 0
      );
  }
}

export const starOf = (g: Pick<Grade, "s1" | "s2" | "s3">, star: StarNo): boolean =>
  star === 1 ? g.s1 : star === 2 ? g.s2 : g.s3;

export interface NightsGrade {
  key: string;
  /** The graded config waits out a 429's retry-after: what the 3-star praise may name. */
  respect: boolean;
  grade: Grade;
  totals: Totals;
  /** Stars the sample seed earns but the hidden nights do not. */
  sampleOnly: StarNo[];
  /** Anh Tùng's lines, read off the sample seed: the night the learner can see. */
  diagnosis: DiagnosisLine[];
}

/**
 * Grades `config` on the hidden seeds. `sample` is the config's run on the sample seed (the
 * page has it already), graded too so the panel can say when the sample is fine and the
 * hidden nights are not: their load and error timing differ.
 */
export function gradeNights(config: OpsConfig, sample: SimResult): NightsGrade {
  const results = HIDDEN_SEEDS.map((seed) => simulate(config, seed));
  const hidden = grade(results);
  const onSample = grade([sample]);
  return {
    key: configKey(config),
    respect: config.retry.respect_retry_after,
    grade: hidden,
    totals: totalsOf(results),
    sampleOnly: ([1, 2, 3] as const).filter((s) => starOf(onSample, s) && !starOf(hidden, s)),
    diagnosis: diagnose(sample),
  };
}

export interface VariantRun {
  star: StarNo;
  passed: boolean;
  totals: Totals;
}

/** The variant night (§8): the star that was failing at hint 3, as it counts (star 1 gate). */
export function runVariant(config: OpsConfig, star: StarNo): VariantRun {
  const result = simulate(config, VARIANT_SEED);
  return { star, passed: starOf(grade([result]), star), totals: totalsOf([result]) };
}
