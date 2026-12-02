/**
 * The alert-rule evaluator (control-room.md §4): windows, the baseline, the hold, and episodes.
 *
 * - **Window:** a trailing moving window of the last `window / 5` buckets, the current one
 *   included. Near the series start it averages the buckets it has (bucket 0's 1-day window is
 *   bucket 0 alone). `luot_hoi`, `p95_ms` and `so_chuoi` take the mean of the bucket values;
 *   `tu_choi` and `loi_5xx` take Σ numerator / Σ lượt hỏi over the window, weighted by requests,
 *   and 0 % when nobody asked.
 * - **Nền (baseline):** at bucket t, the median of the same windowed value at t − 1 day, t − 2
 *   days, … t − 7 days, over the days that exist AND whose window was full there (sửa
 *   2026-12-02: a window cut short by the series start is not a baseline). Day 1 has none, so a
 *   `so_voi_nen` rule is silent on day 1; with a 1-hour window, day 2 compares with day 1 alone
 *   (from 00:55), day 3 with the mean of days 1–2, and so on up to 7 days. A 1-day window has
 *   its first baseline at the last bucket of day 2; a 6-hour one at day 2 05:55. Where no full
 *   previous window exists the baseline is NaN and the rule stays silent.
 * - **Condition:** `nguong`: value > threshold. `so_voi_nen`: value > threshold × nền (a product,
 *   never a division, so a 0 nền needs only any value above 0, and nothing is ever NaN).
 * - **Hold:** the rule fires at t when its condition held at every bucket of [t − hold/5, t];
 *   once firing it keeps firing while the condition holds.
 * - **Episode:** one rule's firing buckets, merged while the silence between two of them is
 *   shorter than 1 h (at most 11 silent buckets). `end` is the last firing bucket, inclusive.
 *   Each rule pages on its own, so two rules firing together are two episodes.
 */

import {
  BUCKET_MIN,
  DAY,
  HOUR,
  RATE_METRICS,
  type Metric,
  type Rule,
  type WindowMin,
} from "./config";
import type { Series } from "./telemetry";

export interface Episode {
  start: number;
  end: number;
  /** The rule's index in the rule list. */
  rule: number;
  metric: Metric;
}

export interface Evaluation {
  /** One 0/1 array per rule, in rule order. */
  firing: Uint8Array[];
  /** Every rule's episodes, by start (then rule). */
  episodes: Episode[];
}

/** Silences shorter than 1 h merge: 12 silent buckets (60 min) split two episodes. */
export const MERGE_SILENT_BUCKETS = HOUR;
/** How many previous days the baseline looks at. */
export const BASELINE_DAYS = 7;

interface Derived {
  prefix: Map<string, Float64Array>;
  windowed: Map<string, Float64Array>;
  baseline: Map<string, Float64Array>;
}

const derived = new WeakMap<Series, Derived>();

function derivedOf(series: Series): Derived {
  let d = derived.get(series);
  if (!d) {
    d = { prefix: new Map(), windowed: new Map(), baseline: new Map() };
    derived.set(series, d);
  }
  return d;
}

function prefixOf(series: Series, name: string, values: Float64Array): Float64Array {
  const d = derivedOf(series);
  const hit = d.prefix.get(name);
  if (hit) return hit;
  const p = new Float64Array(values.length + 1);
  for (let i = 0; i < values.length; i++) p[i + 1] = (p[i] ?? 0) + (values[i] ?? 0);
  d.prefix.set(name, p);
  return p;
}

/**
 * The metric's windowed value at every bucket. Cached per series and shared: read-only (typed
 * arrays cannot be frozen; nothing in the app writes to them).
 */
export function windowed(series: Series, metric: Metric, window: WindowMin): Float64Array {
  const d = derivedOf(series);
  const key = `${metric}|${window}`;
  const hit = d.windowed.get(key);
  if (hit) return hit;
  const n = series.buckets;
  const w = window / BUCKET_MIN;
  const out = new Float64Array(n);
  if (RATE_METRICS.includes(metric)) {
    const req = prefixOf(series, "requests", series.counts.requests);
    const num =
      metric === "tu_choi"
        ? prefixOf(series, "refusals", series.counts.refusals)
        : prefixOf(series, "errors", series.counts.errors);
    for (let t = 0; t < n; t++) {
      const lo = Math.max(0, t - w + 1);
      const den = (req[t + 1] ?? 0) - (req[lo] ?? 0);
      out[t] = den > 0 ? (100 * ((num[t + 1] ?? 0) - (num[lo] ?? 0))) / den : 0;
    }
  } else {
    const p = prefixOf(series, metric, series.values[metric]);
    for (let t = 0; t < n; t++) {
      const lo = Math.max(0, t - w + 1);
      out[t] = ((p[t + 1] ?? 0) - (p[lo] ?? 0)) / (t + 1 - lo);
    }
  }
  d.windowed.set(key, out);
  return out;
}

/**
 * The baseline of the windowed value: the median of the same bucket on up to 7 previous days.
 * NaN on day 1, where there is no previous day (a `so_voi_nen` rule never reads it there).
 */
export function baseline(series: Series, metric: Metric, window: WindowMin): Float64Array {
  const d = derivedOf(series);
  const key = `${metric}|${window}`;
  const hit = d.baseline.get(key);
  if (hit) return hit;
  const w = windowed(series, metric, window);
  const n = series.buckets;
  const out = new Float64Array(n);
  const span = window / BUCKET_MIN;
  const scratch = new Float64Array(BASELINE_DAYS);
  for (let t = 0; t < n; t++) {
    // The previous days whose window at this bucket was full: t − j·DAY − span + 1 ≥ 0.
    const days = Math.min(BASELINE_DAYS, Math.floor((t - span + 1) / DAY));
    if (days <= 0) {
      out[t] = Number.NaN;
      continue;
    }
    // Insertion sort of at most 7 values.
    for (let j = 0; j < days; j++) {
      const v = w[t - (j + 1) * DAY] ?? 0;
      let k = j - 1;
      while (k >= 0 && (scratch[k] ?? 0) > v) {
        scratch[k + 1] = scratch[k] ?? 0;
        k--;
      }
      scratch[k + 1] = v;
    }
    const mid = days >> 1;
    out[t] =
      days % 2 === 1 ? (scratch[mid] ?? 0) : ((scratch[mid - 1] ?? 0) + (scratch[mid] ?? 0)) / 2;
  }
  d.baseline.set(key, out);
  return out;
}

/** The bucket-by-bucket condition of one rule (before the hold). */
export function condition(series: Series, rule: Rule): Uint8Array {
  const n = series.buckets;
  const out = new Uint8Array(n);
  const w = windowed(series, rule.metric, rule.window);
  if (rule.kind === "nguong") {
    for (let t = 0; t < n; t++) out[t] = (w[t] ?? 0) > rule.threshold ? 1 : 0;
  } else {
    const b = baseline(series, rule.metric, rule.window);
    for (let t = DAY; t < n; t++) {
      const base = b[t] ?? Number.NaN;
      out[t] = !Number.isNaN(base) && (w[t] ?? 0) > rule.threshold * base ? 1 : 0;
    }
  }
  return out;
}

/** The firing buckets of one rule: its condition, held for `hold` minutes unbroken. */
export function firingOf(series: Series, rule: Rule): Uint8Array {
  const cond = condition(series, rule);
  const need = rule.hold / BUCKET_MIN + 1;
  const out = new Uint8Array(series.buckets);
  let run = 0;
  for (let t = 0; t < series.buckets; t++) {
    run = cond[t] ? run + 1 : 0;
    out[t] = run >= need ? 1 : 0;
  }
  return out;
}

/** One rule's episodes from its firing buckets. */
export function episodesOf(firing: Uint8Array, rule: number, metric: Metric): Episode[] {
  const list: Episode[] = [];
  let current: Episode | null = null;
  for (let t = 0; t < firing.length; t++) {
    if (!firing[t]) continue;
    if (current && t - current.end - 1 < MERGE_SILENT_BUCKETS) {
      current.end = t;
    } else {
      current = { start: t, end: t, rule, metric };
      list.push(current);
    }
  }
  return list;
}

export function evaluate(series: Series, rules: readonly Rule[]): Evaluation {
  const firing = rules.map((r) => firingOf(series, r));
  const episodes = rules
    .flatMap((r, i) => episodesOf(firing[i] ?? new Uint8Array(0), i, r.metric))
    .sort((x, y) => x.start - y.start || x.rule - y.rule);
  return { firing, episodes };
}
