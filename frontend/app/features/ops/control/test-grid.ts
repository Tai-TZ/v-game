/**
 * The exploit grid for the calibration gate (tests only). Each rule pages on its own, so a rule
 * set's night is the sum of its rules' nights: an incident's TTD is the least TTD of the rules on
 * its metric, and false alarms add up. The grid scores every candidate rule once per seed, keeps
 * the quiet ones (at most one false alarm a night), pairs every quiet single with every other on
 * the same metric (review C1: a rule that catches nothing alone can still cover another's gap),
 * folds the singles and pairs that catch on every night into a Pareto front, and then tries
 * every combination of at most 4 rules over the three incident metrics against star 2 (mean and
 * per-incident caps) and star 3. A count of 0 means no set in the grid reaches 3 stars.
 */

import {
  HOLDS,
  INCIDENT_METRIC,
  RATIO_DOMAIN,
  WINDOWS,
  type IncidentId,
  type Metric,
  type Rule,
} from "./config";
import { STAR_RULES, scoreNight } from "./grade";
import { evaluate } from "./rules";
import type { Series } from "./telemetry";

export interface Scored {
  rules: Rule[];
  /** Per night: the TTD of the rules' incident (null if missed) and the false alarms. */
  ttd: (number | null)[];
  falses: number[];
  /** Per night, the incidents the rules caught (any metric's). */
  caught: IncidentId[][];
}

const range = (lo: number, hi: number, step: number): number[] => {
  const out: number[] = [];
  for (let i = 0; lo + i * step <= hi + 1e-9; i++)
    out.push(Math.round((lo + i * step) * 100) / 100);
  return out;
};

/** The thresholds the grid sweeps: the useful stretch of each slider, at its own step. */
export const GRID_THRESHOLDS: Record<
  "p95_ms" | "tu_choi" | "so_chuoi",
  Record<Rule["kind"], number[]>
> = {
  p95_ms: { nguong: range(3_000, 5_000, 100), so_voi_nen: range(RATIO_DOMAIN.min, 1.6, 0.05) },
  tu_choi: { nguong: range(6, 20, 1), so_voi_nen: range(RATIO_DOMAIN.min, 3, 0.05) },
  so_chuoi: { nguong: range(1_200, 9_000, 100), so_voi_nen: range(RATIO_DOMAIN.min, 3, 0.05) },
};

export const GRID_METRICS = ["p95_ms", "tu_choi", "so_chuoi"] as const;
const INCIDENT_OF: Record<(typeof GRID_METRICS)[number], IncidentId> = {
  p95_ms: "A",
  tu_choi: "B",
  so_chuoi: "C",
};

/** The two metrics no incident of a graded night moves; their rules can only add false alarms. */
export const OTHER_THRESHOLDS: Record<"luot_hoi" | "loi_5xx", Record<Rule["kind"], number[]>> = {
  luot_hoi: { nguong: range(100, 600, 50), so_voi_nen: range(RATIO_DOMAIN.min, 3, 0.25) },
  loi_5xx: { nguong: range(0.5, 10, 0.5), so_voi_nen: range(RATIO_DOMAIN.min, 3, 0.25) },
};

export function candidates(metric: Metric): Rule[] {
  const table = { ...GRID_THRESHOLDS, ...OTHER_THRESHOLDS };
  const out: Rule[] = [];
  for (const kind of ["nguong", "so_voi_nen"] as const)
    for (const threshold of table[metric][kind])
      for (const window of WINDOWS)
        for (const hold of HOLDS) out.push({ metric, kind, threshold, window, hold });
  return out;
}

export function scoreRule(rule: Rule, nights: readonly Series[]): Scored {
  const id = (INCIDENT_OF as Partial<Record<Metric, IncidentId>>)[rule.metric];
  const ttd: (number | null)[] = [];
  const falses: number[] = [];
  const caught: IncidentId[][] = [];
  for (const s of nights) {
    const n = scoreNight(s, evaluate(s, [rule]).episodes);
    ttd.push(id ? (n.ttdMinutes[id] ?? null) : null);
    falses.push(n.falseAlarms);
    caught.push(s.incidents.filter((i) => n.caught[i.id]).map((i) => i.id));
  }
  return { rules: [rule], ttd, falses, caught };
}

const viable = (s: Scored) =>
  s.ttd.every((t) => t !== null) && s.falses.every((f) => f <= STAR_RULES.s3MaxFalse);

function merge(a: Scored, b: Scored): Scored {
  return {
    rules: [...a.rules, ...b.rules],
    ttd: a.ttd.map((t, i) => {
      const u = b.ttd[i] ?? null;
      return t === null ? u : u === null ? t : Math.min(t, u);
    }),
    falses: a.falses.map((f, i) => f + (b.falses[i] ?? 0)),
    caught: a.caught.map((c, i) => [...new Set([...c, ...(b.caught[i] ?? [])])]),
  };
}

/** Keeps the options no other option beats on every night (TTD and false alarms both). */
function pareto(options: Scored[]): Scored[] {
  const dominated = (x: Scored, y: Scored) =>
    y.rules.length <= x.rules.length &&
    y.ttd.every((t, i) => (t ?? Infinity) <= (x.ttd[i] ?? Infinity)) &&
    y.falses.every((f, i) => f <= (x.falses[i] ?? 0)) &&
    (y.ttd.some((t, i) => (t ?? Infinity) < (x.ttd[i] ?? Infinity)) ||
      y.falses.some((f, i) => f < (x.falses[i] ?? 0)) ||
      y.rules.length < x.rules.length);
  const sorted = [...options].sort(
    (a, b) => a.rules.length - b.rules.length || sumTtd(a) - sumTtd(b),
  );
  const keep: Scored[] = [];
  for (const x of sorted) {
    if (keep.some((y) => dominated(x, y))) continue;
    // Equal on every count: keep the first (fewer rules, then the faster sum).
    if (
      keep.some(
        (y) =>
          y.rules.length <= x.rules.length &&
          y.ttd.every((t, i) => t === x.ttd[i]) &&
          y.falses.every((f, i) => f === x.falses[i]),
      )
    )
      continue;
    keep.push(x);
  }
  return keep;
}

const sumTtd = (s: Scored) => s.ttd.reduce<number>((acc, t) => acc + (t ?? 1e9), 0);

const quiet = (s: Scored) => s.falses.every((f) => f <= STAR_RULES.s3MaxFalse);

/**
 * A metric's options: its singles and pairs that catch on every night within star 3, on the
 * Pareto front. Pairs are built from EVERY quiet single (≤ 1 false alarm a night), not only
 * from singles that catch alone: a rule that never catches can still cover a night the other
 * rule misses. Folding the quiet singles to their front first is exact, because a pair's TTD
 * (a minimum) and false alarms (a sum) only get better with a better member.
 */
export function optionsFor(scored: Scored[]): Scored[] {
  const singles = pareto(scored.filter(quiet));
  const pairs: Scored[] = [];
  singles.forEach((a, i) => {
    for (const b of singles.slice(i + 1)) {
      const p = merge(a, b);
      if (viable(p)) pairs.push(p);
    }
  });
  return pareto([...singles.filter(viable), ...pairs]);
}

export interface GridResult {
  /** 3-star rule sets found (each metric's option combined), at most `keep` of them kept. */
  examples: Rule[][];
  count: number;
}

/** Every 3-star set (≤ 4 rules) the options allow, on the nights scored. */
export function threeStarSets(
  options: Record<(typeof GRID_METRICS)[number], Scored[]>,
  keep = 5,
): GridResult {
  const examples: Rule[][] = [];
  let count = 0;
  const nights = options.p95_ms[0]?.ttd.length ?? 0;
  for (const a of options.p95_ms)
    for (const b of options.tu_choi) {
      if (a.rules.length + b.rules.length > 3) continue;
      for (const c of options.so_chuoi) {
        if (a.rules.length + b.rules.length + c.rules.length > 4) continue;
        let ok = nights > 0;
        const caps = STAR_RULES.s2MaxTtdMinutes;
        for (let i = 0; ok && i < nights; i++) {
          const f = (a.falses[i] ?? 0) + (b.falses[i] ?? 0) + (c.falses[i] ?? 0);
          const ta = a.ttd[i] ?? Infinity;
          const tb = b.ttd[i] ?? Infinity;
          const tc = c.ttd[i] ?? Infinity;
          ok =
            f <= STAR_RULES.s3MaxFalse &&
            (ta + tb + tc) / 3 <= STAR_RULES.s2MaxMeanTtdMinutes &&
            ta <= caps.A &&
            tb <= caps.B &&
            tc <= caps.C;
        }
        if (!ok) continue;
        count++;
        if (examples.length < keep) examples.push([...a.rules, ...b.rules, ...c.rules]);
      }
    }
  return { examples, count };
}

/** Scores every candidate of the three incident metrics once, for filtering by lesson. */
export function scoreAll(
  nights: readonly Series[],
): Record<(typeof GRID_METRICS)[number], Scored[]> {
  return {
    p95_ms: candidates("p95_ms").map((r) => scoreRule(r, nights)),
    tu_choi: candidates("tu_choi").map((r) => scoreRule(r, nights)),
    so_chuoi: candidates("so_chuoi").map((r) => scoreRule(r, nights)),
  };
}

export function gridWhere(
  all: Record<(typeof GRID_METRICS)[number], Scored[]>,
  keepRule: (r: Rule) => boolean,
  keep = 5,
): GridResult {
  const pick = (m: (typeof GRID_METRICS)[number]) =>
    optionsFor(all[m].filter((s) => s.rules.every(keepRule)));
  return threeStarSets(
    { p95_ms: pick("p95_ms"), tu_choi: pick("tu_choi"), so_chuoi: pick("so_chuoi") },
    keep,
  );
}

export const metricOfIncident = (id: IncidentId): Metric => INCIDENT_METRIC[id];
