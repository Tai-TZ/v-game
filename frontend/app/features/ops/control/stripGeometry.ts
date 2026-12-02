/**
 * The control room's numbers for drawing and for the table (control-room.md §6), computed by d3
 * and drawn by React: scales, line and area generators and extents only. Nothing here touches the
 * DOM, so the strips never need d3-selection or d3-transition, and the geometry is testable as
 * data.
 *
 * The 4 032 five-minute buckets are drawn as 336 hours (spec §7 decision 6), so a strip is a few
 * nodes however long the night:
 * - the hourly value: the mean of the hour's buckets, or for the rates Σ numerator / Σ lượt hỏi
 *   over the hour (as rules.ts windows them);
 * - the spread: the lowest and highest 5-minute bucket of the hour, what a 5-minute rule reads.
 *
 * Those two are context. What a rule compares is drawn from the rule itself (`ruleTrace`): its
 * own trailing windowed value and its line (the threshold, or nền × k) read at each hour's last
 * bucket, so the drawn value crosses the drawn line exactly where the rule's condition holds at
 * that bucket (task-3 review: an hourly mean beside a 1-day rule crossed for 100 h that never
 * fired).
 *
 * The table's day rows read the same hourly values, so every number the line shows is in the
 * table: lượt hỏi is the day's total, the rest the day's largest hourly value.
 */

import { extent, max, min } from "d3-array";
import { scaleLinear, type ScaleLinear } from "d3-scale";
import { area, line } from "d3-shape";

import {
  BUCKETS,
  DAY,
  DAYS,
  HOUR,
  METRICS,
  RATE_METRICS,
  SAMPLE_SEED,
  type IncidentId,
  type Metric,
  type Rule,
} from "./config";
import type { Episode } from "./rules";
import { baseline, windowed } from "./rules";
import type { Series } from "./telemetry";

export const HOURS = BUCKETS / HOUR; // 336

export interface Hourly {
  value: Float64Array;
  lo: Float64Array;
  hi: Float64Array;
}

const hourlyCache = new WeakMap<Series, Record<Metric, Hourly>>();

/** Each metric by the hour. Cached per series (the series is read-only), so a rule edit is free. */
export function hourly(series: Series): Record<Metric, Hourly> {
  const hit = hourlyCache.get(series);
  if (hit) return hit;
  const hours = Math.floor(series.buckets / HOUR);
  const { requests, refusals, errors } = series.counts;
  const out = {} as Record<Metric, Hourly>;
  for (const metric of METRICS) {
    const values = series.values[metric];
    const numerator = metric === "tu_choi" ? refusals : errors;
    const rate = RATE_METRICS.includes(metric);
    const h: Hourly = {
      value: new Float64Array(hours),
      lo: new Float64Array(hours),
      hi: new Float64Array(hours),
    };
    for (let i = 0; i < hours; i++) {
      let sum = 0;
      let num = 0;
      let den = 0;
      let lo = Number.POSITIVE_INFINITY;
      let hi = Number.NEGATIVE_INFINITY;
      for (let t = i * HOUR; t < (i + 1) * HOUR; t++) {
        const v = values[t] ?? 0;
        sum += v;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
        num += numerator[t] ?? 0;
        den += requests[t] ?? 0;
      }
      h.value[i] = rate ? (den > 0 ? (100 * num) / den : 0) : sum / HOUR;
      h.lo[i] = lo;
      h.hi[i] = hi;
    }
    out[metric] = h;
  }
  hourlyCache.set(series, out);
  return out;
}

export interface DayRow {
  /** 0-based. */
  day: number;
  /** Lượt hỏi over the whole day. */
  requests: number;
  /** The day's largest hourly value of each metric but lượt hỏi. */
  p95_ms: number;
  tu_choi: number;
  loi_5xx: number;
  so_chuoi: number;
  /** Episodes that start on this day, every rule counted. */
  episodes: number;
}

/** The table's 14 rows. */
export function dayRows(series: Series, episodes: readonly Episode[]): DayRow[] {
  const h = hourly(series);
  const days = Math.floor(series.buckets / DAY);
  const dayMax = (metric: Metric, d: number) => {
    let m = 0;
    for (let i = d * 24; i < (d + 1) * 24; i++) m = Math.max(m, h[metric].value[i] ?? 0);
    return m;
  };
  const rows: DayRow[] = [];
  for (let d = 0; d < days; d++) {
    let requests = 0;
    for (let t = d * DAY; t < (d + 1) * DAY; t++) requests += series.counts.requests[t] ?? 0;
    rows.push({
      day: d,
      requests,
      p95_ms: dayMax("p95_ms", d),
      tu_choi: dayMax("tu_choi", d),
      loi_5xx: dayMax("loi_5xx", d),
      so_chuoi: dayMax("so_chuoi", d),
      episodes: episodes.filter((e) => Math.floor(e.start / DAY) === d).length,
    });
  }
  return rows;
}

/** The drawing's frame, in viewBox units. Lane rows are kept for 4 rules, so nothing jumps. */
export const VIEW = { width: 720, left: 60, right: 12 } as const;
const RIGHT = VIEW.width - VIEW.right;
export const LANE = { top: 34, row: 16, bar: 11, rows: 4 } as const;
const STRIP_TOP = LANE.top + LANE.row * LANE.rows + 38;
const STRIP_HEIGHT = 80;
const STRIP_GAP = 38;
export const stripTop = (index: number): number => STRIP_TOP + index * (STRIP_HEIGHT + STRIP_GAP);
const PLOT_BOTTOM = stripTop(METRICS.length - 1) + STRIP_HEIGHT;
export const AXIS_Y = PLOT_BOTTOM + 18;
export const VIEW_HEIGHT = AXIS_Y + 8;

export interface ThresholdMark {
  rule: number;
  y: number;
}

export interface BaselineMark {
  rule: number;
  /** The rule's nền × k at each hour's end (gaps where there is no nền yet). */
  d: string;
  /** Where its label sits: the last hour drawn. */
  labelY: number;
}

/** A rule's own windowed value, drawn for windows longer than one bucket. */
export interface ValueMark {
  rule: number;
  d: string;
  /** Where its label sits: the first hour drawn, at the left. */
  labelY: number;
  /** The numbers drawn: the value and the line it is compared with, at each hour's end. */
  trace: RuleTrace;
}

export interface StripGeometry {
  metric: Metric;
  top: number;
  bottom: number;
  /** The y domain, for the two axis labels. */
  domain: [number, number];
  line: string;
  spread: string;
  thresholds: ThresholdMark[];
  baselines: BaselineMark[];
  values: ValueMark[];
  /** Some 5-minute point lies above the strip's top: the spread is cut there. */
  clipped: boolean;
}

export interface EpisodeMark {
  rule: number;
  metric: Metric;
  x: number;
  width: number;
  y: number;
  /** Episodes merged into this mark: they sit closer than a viewBox unit apart. */
  count: number;
}

export interface Band {
  x: number;
  width: number;
}

export interface Geometry {
  strips: StripGeometry[];
  episodes: EpisodeMark[];
  incidents: (Band & { id: IncidentId })[];
  weekends: Band[];
  /** Day labels at each day's middle (1-based in the label). */
  days: { x: number; label: string }[];
  /** The day boundaries as one path, under every strip. */
  grid: string;
  top: number;
  bottom: number;
}

export const xScale = (): ScaleLinear<number, number> =>
  scaleLinear().domain([0, BUCKETS]).range([VIEW.left, RIGHT]);

/** The bucket an hour is read at: its last one, where the rule has seen the whole hour. */
export const hourEnd = (hour: number): number => (hour + 1) * HOUR - 1;

export interface RuleTrace {
  /** The rule's trailing windowed value at each hour's last bucket: what it compares. */
  value: Float64Array;
  /** What it is compared with there: the threshold, or k × nền (NaN with no nền yet). */
  line: Float64Array;
}

/**
 * What a rule compares, hour by hour, read at each hour's last bucket from the evaluator's own
 * cached arrays (rules.ts): `value > line` there is exactly the rule's condition at that bucket.
 */
export function ruleTrace(series: Series, rule: Rule): RuleTrace {
  const w = windowed(series, rule.metric, rule.window);
  const b = rule.kind === "so_voi_nen" ? baseline(series, rule.metric, rule.window) : null;
  const hours = Math.floor(series.buckets / HOUR);
  const value = new Float64Array(hours);
  const lineAt = new Float64Array(hours);
  for (let i = 0; i < hours; i++) {
    const t = hourEnd(i);
    value[i] = w[t] ?? 0;
    lineAt[i] = b ? rule.threshold * (b[t] ?? Number.NaN) : rule.threshold;
  }
  return { value, line: lineAt };
}

const finite = (xs: Iterable<number>) => [...xs].filter((v) => Number.isFinite(v));

/**
 * A strip's y scale: from 0 (P95 from just under its lowest hour) to a little over its highest
 * hour, stretched to every line a rule draws on it so no line leaves the strip. The 5-minute
 * spread may poke out: it is clamped at the strip's top, where it reads "higher still".
 */
export function stripScale(
  metric: Metric,
  h: Hourly,
  lines: readonly number[],
  top: number,
  bottom: number,
): ScaleLinear<number, number> {
  const [vMin = 0, vMax = 1] = extent(h.value);
  const hi = Math.max(vMax * 1.25, ...lines.map((v) => v * 1.05), 1);
  const lo = metric === "p95_ms" ? Math.min(vMin * 0.9, ...lines.map((v) => v * 0.95)) : 0;
  return scaleLinear().domain([lo, hi]).nice(4).range([bottom, top]).clamp(true);
}

/**
 * Every mark of the strips for this night and these rules. Incident bands only with
 * `showIncidents`, and only ever for the sample night: a hidden night's incidents are never drawn
 * (spec §6), whatever the caller asks.
 */
export function geometry(
  series: Series,
  rules: readonly Rule[],
  episodes: readonly Episode[],
  showIncidents = false,
): Geometry {
  const x = xScale();
  const h = hourly(series);
  const hx = (i: number) => x(i * HOUR + HOUR / 2);
  // A rule's hour is read at its last bucket: drawn at that bucket's end.
  const ex = (i: number) => x(hourEnd(i) + 1);

  const strips = METRICS.map((metric, index): StripGeometry => {
    const top = stripTop(index);
    const bottom = top + STRIP_HEIGHT;
    const mine = rules
      .map((rule, i) => ({ rule, i, trace: ruleTrace(series, rule) }))
      .filter(({ rule }) => rule.metric === metric);
    const statics = mine.filter(({ rule }) => rule.kind === "nguong");
    const relative = mine.filter(({ rule }) => rule.kind === "so_voi_nen");
    // A rule that compares a trailing value (a window over 5 minutes, or a ratio to the baseline)
    // gets that value drawn; only a bare 5-minute threshold reads the 5-minute spread.
    const long = mine.filter(({ rule }) => rule.window > 5 || rule.kind === "so_voi_nen");
    const lines = statics.map(({ rule }) => rule.threshold);
    for (const { trace } of relative) {
      const m = max(finite(trace.line));
      if (m !== undefined) lines.push(m);
      if (metric === "p95_ms") {
        const lo = min(finite(trace.line));
        if (lo !== undefined) lines.push(lo);
      }
    }
    for (const { trace } of long) {
      const m = max(trace.value);
      if (m !== undefined) lines.push(m);
      if (metric === "p95_ms") {
        const lo = min(trace.value);
        if (lo !== undefined) lines.push(lo);
      }
    }
    const y = stripScale(metric, h[metric], lines, top, bottom);
    const [d0 = 0, d1 = 1] = y.domain();
    const valueLine = line<number>()
      .x((_, i) => hx(i))
      .y((v) => y(v));
    const spread = area<number>()
      .x((_, i) => hx(i))
      .y0((_, i) => y(h[metric].lo[i] ?? 0))
      .y1((_, i) => y(h[metric].hi[i] ?? 0));
    const atEnd = line<number>()
      .defined((v) => !Number.isNaN(v))
      .x((_, i) => ex(i))
      .y((v) => y(v));
    return {
      metric,
      top,
      bottom,
      domain: [d0, d1],
      line: valueLine(Array.from(h[metric].value)) ?? "",
      spread: spread(Array.from(h[metric].value)) ?? "",
      thresholds: statics.map(({ rule, i }) => ({ rule: i, y: y(rule.threshold) })),
      baselines: relative.map(({ i, trace }) => {
        const last = finite(trace.line).at(-1);
        return {
          rule: i,
          d: atEnd(Array.from(trace.line)) ?? "",
          labelY: last === undefined ? top : y(last),
        };
      }),
      values: long.map(({ i, trace }) => ({
        rule: i,
        d: atEnd(Array.from(trace.value)) ?? "",
        labelY: y(trace.value[0] ?? 0),
        trace,
      })),
      clipped: h[metric].hi.some((v) => v > d1),
    };
  });

  // Each rule's row of episodes; marks closer than a unit merge, so a noisy rule stays a few
  // hundred nodes at most.
  const marks: EpisodeMark[] = [];
  rules.forEach((rule, i) => {
    const y = LANE.top + i * LANE.row;
    let last: EpisodeMark | null = null;
    for (const e of episodes) {
      if (e.rule !== i) continue;
      const x0 = x(e.start);
      const x1 = x(e.end + 1);
      if (last && x0 - (last.x + last.width) < 1) {
        last.width = Math.max(last.width, x1 - last.x);
        last.count += 1;
      } else {
        last = { rule: i, metric: rule.metric, x: x0, width: Math.max(1.5, x1 - x0), y, count: 1 };
        marks.push(last);
      }
    }
  });

  const top = LANE.top - 10;
  const band = (start: number, end: number): Band => ({
    x: x(start),
    width: x(end + 1) - x(start),
  });
  const weekends: Band[] = [];
  for (let d = 0; d < DAYS; d += 1) {
    // Saturday and Sunday together: days 6–7 and 13–14.
    if (d % 7 === 5) weekends.push(band(d * DAY, (d + 2) * DAY - 1));
  }
  let grid = "";
  for (let d = 1; d < DAYS; d++) grid += `M${x(d * DAY)},${top}V${PLOT_BOTTOM}`;

  return {
    strips,
    episodes: marks,
    incidents:
      showIncidents && series.seed === SAMPLE_SEED && series.shape === null
        ? series.incidents.map((inc) => ({ id: inc.id, ...band(inc.start, inc.end) }))
        : [],
    weekends,
    days: Array.from({ length: DAYS }, (_, d) => ({
      x: x(d * DAY + DAY / 2),
      label: String(d + 1),
    })),
    grid,
    top,
    bottom: PLOT_BOTTOM,
  };
}
