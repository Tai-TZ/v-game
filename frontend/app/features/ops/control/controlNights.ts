/**
 * Grading a rule set (control-room.md §5): the stars over the 3 hidden nights, shown as totals
 * only, beside the same grade on the sample night the learner plays on. No single hidden night's
 * number leaves this module: `totalsOf` sums over the nights or takes the worst of them, and the
 * per-night scores are dropped once graded. The variant night (§6, after hint 3) is graded the
 * same way, as a night of its own.
 */

import type { StarNo } from "../ladder";
import {
  BUCKET_MIN,
  HIDDEN_SEEDS,
  INCIDENT_METRIC,
  VARIANT_SEED,
  type IncidentId,
  type Metric,
  type Rule,
} from "./config";
import { diagnose, type DiagnosisLine } from "./diagnose";
import { grade, scoreNight, STAR_RULES, type Grade, type NightScore } from "./grade";
import { evaluate, type Episode } from "./rules";
import { telemetry, type Series } from "./telemetry";

const STARS = [1, 2, 3] as const;

/** One letter a metric, in the key only. */
const METRIC_CODE: Record<Metric, string> = {
  luot_hoi: "q",
  p95_ms: "p",
  tu_choi: "r",
  loi_5xx: "e",
  so_chuoi: "s",
};

/** One rule in the key: "px1.1w60h60" (so với nền), "r>12w60h15" (ngưỡng). */
export const ruleKey = (rule: Rule): string =>
  `${METRIC_CODE[rule.metric]}${rule.kind === "nguong" ? ">" : "x"}${Number(rule.threshold.toFixed(4))}w${rule.window}h${rule.hold}`;

/**
 * The rule set's key for the hint ladder (overview §4 rule 5: a re-grade of an unchanged set
 * counts for nothing). Order-free: each rule pages on its own and every score reads an episode's
 * metric and start, never its rule's place (grade.ts, diagnose.ts), so the same rules in another
 * order are the same set. Duplicates stay: two equal rules page twice. "-" for no rule, since the
 * stored record needs a non-empty key. At most 63 characters for 4 rules, under storage's 80.
 */
export const ruleSetKey = (rules: readonly Rule[]): string =>
  rules.length === 0 ? "-" : rules.map(ruleKey).sort().join("|");

/** What the grade panel may show of a set of nights: sums, and the worst of any night. */
export interface ControlTotals {
  nights: number;
  /** Incidents over the nights, and those caught. */
  incidents: number;
  caught: number;
  /** The incidents some night missed, by letter; never which night. */
  missed: IncidentId[];
  /** Each incident's slowest TTD over the nights, in minutes; null when some night missed it. */
  worstTtd: Partial<Record<IncidentId, number | null>>;
  /** The slowest night's mean TTD (what star 2 tests), in minutes. */
  worstMeanTtd: number | null;
  /** False alarms summed over the nights, and the most on one night (what star 3 tests). */
  falseAlarms: number;
  worstFalse: number;
}

export function totalsOf(nights: readonly NightScore[], g: Grade): ControlTotals {
  const missed = new Set<IncidentId>();
  let incidents = 0;
  let caught = 0;
  for (const n of nights) {
    for (const [id, ok] of Object.entries(n.caught) as [IncidentId, boolean][]) {
      incidents += 1;
      if (ok) caught += 1;
      else missed.add(id);
    }
  }
  return {
    nights: nights.length,
    incidents,
    caught,
    missed: [...missed].sort(),
    worstTtd: g.worstTtd,
    worstMeanTtd: g.meanTtd,
    falseAlarms: nights.reduce((s, n) => s + n.falseAlarms, 0),
    worstFalse: g.maxFalse,
  };
}

export const starOf = (g: Pick<Grade, "s1" | "s2" | "s3">, star: StarNo): boolean =>
  star === 1 ? g.s1 : star === 2 ? g.s2 : g.s3;

/** The facts the 3-star praise may name (rule 9: praise names a skill read off the facts). */
export interface PraiseFacts {
  /**
   * On every hidden night, an episode of a rule that compares P95 with its night's baseline
   * started inside A within A's own cap: the baseline rule itself saw A in time, not a static
   * rule beside it.
   */
  baselineP95: boolean;
}

export interface ControlGrade {
  key: string;
  grade: Grade;
  totals: ControlTotals;
  /** Stars the sample night earns but the hidden nights do not. */
  sampleOnly: StarNo[];
  /** The operator's lines, read off the sample night: the one the learner can see. */
  diagnosis: DiagnosisLine[];
  praise: PraiseFacts;
}

/** A night scored under a rule set. */
export function nightOf(series: Series, rules: readonly Rule[]): NightScore {
  return scoreNight(series, evaluate(series, rules).episodes);
}

/** Whether a baseline P95 rule's own episode caught A within A's cap on this night. */
export function baselineCaughtA(
  series: Series,
  rules: readonly Rule[],
  episodes: readonly Episode[],
): boolean {
  const a = series.incidents.find((i) => i.id === "A");
  if (!a) return false;
  return episodes.some((e) => {
    const rule = rules[e.rule];
    return (
      rule?.metric === INCIDENT_METRIC.A &&
      rule.kind === "so_voi_nen" &&
      e.start >= a.start &&
      e.start <= a.end &&
      (e.start - a.start) * BUCKET_MIN <= STAR_RULES.s2MaxTtdMinutes.A
    );
  });
}

/**
 * Grades `rules` on the hidden nights. `sample` and `night` are the sample's series and its score
 * under the same rules (the page has both already), graded too so the panel can say when the
 * sample is fine and the hidden nights are not.
 */
export function gradeNights(
  rules: readonly Rule[],
  sample: Series,
  night: NightScore,
): ControlGrade {
  let baselineEveryNight = true;
  const nights = HIDDEN_SEEDS.map((seed) => {
    const series = telemetry(seed);
    const { episodes } = evaluate(series, rules);
    if (!baselineCaughtA(series, rules, episodes)) baselineEveryNight = false;
    return scoreNight(series, episodes);
  });
  const hidden = grade(nights);
  const onSample = grade([night]);
  return {
    key: ruleSetKey(rules),
    grade: hidden,
    totals: totalsOf(nights, hidden),
    sampleOnly: STARS.filter((s) => starOf(onSample, s) && !starOf(hidden, s)),
    diagnosis: diagnose(sample, rules, night),
    praise: { baselineP95: baselineEveryNight },
  };
}

export interface ControlVariantRun {
  star: StarNo;
  passed: boolean;
  totals: ControlTotals;
}

/** The variant night (§6): the star that was failing at hint 3, as it counts (star 1 gate). */
export function runVariant(rules: readonly Rule[], star: StarNo): ControlVariantRun {
  const night = nightOf(telemetry(VARIANT_SEED, "variant"), rules);
  const g = grade([night]);
  return { star, passed: starOf(g, star), totals: totalsOf([night], g) };
}
