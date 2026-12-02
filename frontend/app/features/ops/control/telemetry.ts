/**
 * Phòng điều khiển's telemetry (control-room.md §4): 14 days of 5-minute buckets for the five
 * metrics, with the night's incidents injected. Pure and seeded: integer bucket indices, no Date,
 * no Math.random, one mulberry32 stream per part of the model so a change to one part never
 * shifts the draws of another. Same seed and shape, same series.
 *
 * The model, bucket by bucket:
 * 1. Lượt hỏi: Poisson around the weekday profile (MODEL.loadByHour, interpolated within the
 *    hour), × 0,4 on weekends, × a lognormal day factor. Above a mean of 30 the draw is the
 *    normal approximation, rounded and floored at 0.
 * 2. P95: the night's base (2 800 ms on the sample, 2 300–3 300 ms on other nights) × a
 *    smooth day drift × organic growth × (1 + the night's peak boost, 15 % on the sample, × the
 *    bucket's expected load against the weekday peak) × A's factor × lognormal noise whose σ
 *    grows as the bucket's samples shrink, so the night is noisy. Rounded to whole ms.
 * 3. Từ chối: refusals are Binomial(lượt hỏi, p), p ≈ 6 % with a smooth day drift, or B's level
 *    during B. The bucket's value is refusals / lượt hỏi (0 % when nobody asked).
 * 4. Lỗi 5xx: the provider's error rate (≈ 0,5 % × lognormal), or a blip's 3–8 % for 1–2
 *    buckets, or D's level during D; errors = lượt hỏi × rate. Rates are windowed from these
 *    counts (rules.ts), weighted by lượt hỏi.
 * 5. Số chuỗi: 1 200 ± 15, or C's level ± 1 % from C on (a step inside one bucket).
 */

import {
  BUCKETS,
  DAY,
  DAYS,
  HOUR,
  JITTER,
  MODEL,
  NORMAL_RANGE,
  SAMPLE_NORMAL,
  SAMPLE_PLAN,
  SAMPLE_SEED,
  at,
  dayOf,
  hourOf,
  isWeekend,
  type IncidentId,
  type IncidentPlan,
  type Metric,
  type NightNormal,
} from "./config";
import { mulberry32, streamSeed, type Rng } from "../rng";

export interface Incident {
  id: IncidentId;
  start: number;
  /** The last affected bucket, inclusive. */
  end: number;
}

export type Shape = "variant";

export interface Series {
  seed: number;
  shape: Shape | null;
  buckets: number;
  /** One value per bucket. Rates are in % (6 = 6 %). Read-only: the series is cached. */
  values: Record<Metric, Float64Array>;
  /** The counts behind the rates: lượt hỏi, refusals, 5xx errors (fractional: a rate × count). */
  counts: { requests: Float64Array; refusals: Float64Array; errors: Float64Array };
  incidents: Incident[];
  plan: IncidentPlan;
  /** This night's normal P95 level and peak boost. */
  normal: NightNormal;
  /** The provider blips: first bucket and length, for the because-checks and the diagnosis. */
  blips: { start: number; length: number; pct: number }[];
}

/** The rng streams. */
const STREAM = {
  plan: 0,
  load: 1,
  p95: 2,
  refusals: 3,
  errors: 4,
  blips: 5,
  series: 6,
  drift: 7,
  normal: 8,
};

const between = (r: Rng, [lo, hi]: readonly [number, number]): number => lo + (hi - lo) * r.next();

/**
 * A hidden night's incidents (JITTER): redrawn until A, B and C (and D on the variant) keep
 * JITTER.gapHours apart. 200 draws always suffice for the seeds in config; the test pins that
 * every graded seed draws a plan on its own, and the sample's plan is the fallback.
 */
export function drawPlan(seed: number, variant: boolean): IncidentPlan {
  const r = mulberry32(streamSeed(seed, STREAM.plan));
  const gap = JITTER.gapHours * HOUR;
  for (let attempt = 0; attempt < 200; attempt++) {
    const aStart = at(r.int(...JITTER.A.days), r.int(...JITTER.A.hours), r.int(0, 11) * 5);
    const rampEnd = aStart + r.int(...JITTER.A.rampHours) * HOUR;
    const aEnd = rampEnd + r.int(...JITTER.A.plateauHours) * HOUR - 1;
    const magnitude = Math.round(between(r, JITTER.A.magnitude) * 100) / 100;
    const bStart = at(r.int(...JITTER.B.days), r.int(...JITTER.B.hours), r.int(0, 11) * 5);
    const bEnd = bStart + r.int(...JITTER.B.durationHours) * HOUR - 1;
    const levelPct = Math.round(between(r, JITTER.B.levelPct) * 10) / 10;
    const cStart = at(r.int(...JITTER.C.days), r.int(...JITTER.C.hours), r.int(0, 11) * 5);
    const level = Math.round(between(r, JITTER.C.level) / 100) * 100;
    if (bStart - aEnd - 1 < gap || cStart - bEnd - 1 < gap) continue;
    let D: IncidentPlan["D"] = null;
    if (variant) {
      const len = JITTER.D.hours * HOUR;
      // A start in working hours, 4 h clear of B's end and of C's start.
      const slots: number[] = [];
      for (let t = bEnd + 1 + 4 * HOUR; t + len - 1 < cStart - 4 * HOUR; t += HOUR) {
        const h = hourOf(t);
        if (h >= JITTER.D.startHours[0] && h <= JITTER.D.startHours[1]) slots.push(t);
      }
      if (slots.length === 0) continue;
      const start = slots[r.int(0, slots.length - 1)] ?? 0;
      D = {
        start,
        end: start + len - 1,
        levelPct: Math.round(between(r, JITTER.D.levelPct) * 10) / 10,
      };
    }
    return {
      A: { start: aStart, rampEnd, end: aEnd, magnitude },
      B: { start: bStart, end: bEnd, levelPct },
      C: { start: cStart, level },
      D,
    };
  }
  return SAMPLE_PLAN;
}

export function planFor(seed: number, shape: Shape | null): IncidentPlan {
  return seed === SAMPLE_SEED && shape === null ? SAMPLE_PLAN : drawPlan(seed, shape === "variant");
}

/** The night's normal: the sample's is §4's; any other seed (the variant too) draws its own. */
export function normalFor(seed: number, shape: Shape | null): NightNormal {
  if (seed === SAMPLE_SEED && shape === null) return SAMPLE_NORMAL;
  const r = mulberry32(streamSeed(seed, STREAM.normal));
  return {
    p95BaseMs: Math.round(between(r, NORMAL_RANGE.p95BaseMs) / 10) * 10,
    peakBoost: Math.round(between(r, NORMAL_RANGE.peakBoost) * 100) / 100,
  };
}

export function incidentsOf(plan: IncidentPlan): Incident[] {
  const list: Incident[] = [
    { id: "A", start: plan.A.start, end: plan.A.end },
    { id: "B", start: plan.B.start, end: plan.B.end },
    { id: "C", start: plan.C.start, end: BUCKETS - 1 },
  ];
  if (plan.D) list.push({ id: "D", start: plan.D.start, end: plan.D.end });
  return list.sort((x, y) => x.start - y.start);
}

function poisson(r: Rng, mean: number): number {
  if (mean <= 0) return 0;
  if (mean >= 30) return Math.max(0, Math.round(mean + Math.sqrt(mean) * r.normal()));
  const limit = Math.exp(-mean);
  let k = 0;
  let p = r.next();
  while (p > limit) {
    k++;
    p *= r.next();
  }
  return k;
}

function binomial(r: Rng, n: number, p: number): number {
  const mean = n * p;
  if (mean >= 10 && n - mean >= 10) {
    const sd = Math.sqrt(mean * (1 - p));
    return Math.min(n, Math.max(0, Math.round(mean + sd * r.normal())));
  }
  let k = 0;
  for (let i = 0; i < n; i++) if (r.next() < p) k++;
  return k;
}

/** A smooth day-level value: one anchor per day at noon, linear in between, flat at the ends. */
function smoothDays(anchors: Float64Array, t: number): number {
  const x = (t - DAY / 2) / DAY;
  if (x <= 0) return anchors[0] ?? 0;
  if (x >= DAYS - 1) return anchors[DAYS - 1] ?? 0;
  const i = Math.floor(x);
  const f = x - i;
  return (anchors[i] ?? 0) * (1 - f) + (anchors[i + 1] ?? 0) * f;
}

/** The weekday-profile mean of lượt hỏi at a bucket, before the day factor. */
export function expectedLoad(t: number): number {
  const slot = t % DAY;
  const h = Math.floor(slot / HOUR);
  const f = (slot % HOUR) / HOUR;
  const a = MODEL.loadByHour[h] ?? 0;
  const b = MODEL.loadByHour[(h + 1) % 24] ?? 0;
  const weekday = a * (1 - f) + b * f;
  return isWeekend(dayOf(t)) ? Math.max(MODEL.nightFloor, weekday * MODEL.weekendFactor) : weekday;
}

/** A's latency factor at bucket t: 1, then a linear ramp to 1 + magnitude, held until the fix. */
export function aFactor(plan: IncidentPlan, t: number): number {
  const { start, rampEnd, end, magnitude } = plan.A;
  if (t < start || t > end) return 1;
  if (t >= rampEnd) return 1 + magnitude;
  return 1 + (magnitude * (t - start)) / (rampEnd - start);
}

/**
 * Freezes a series' wrappers: the series, `values`, `counts`, the incidents, the plan, the
 * normal and the blips. The typed arrays inside cannot be frozen (a TypedArray with elements
 * rejects Object.freeze): they are shared and read-only by contract.
 *
 * The plan and the normal are copied first: the sample night's are config's exported
 * SAMPLE_PLAN and SAMPLE_NORMAL, which must stay as writable as any other export, so a test
 * that patches them never fails on whether some earlier test generated the sample night.
 */
function freezeSeries(s: Series): Series {
  s.plan = structuredClone(s.plan);
  s.normal = { ...s.normal };
  for (const x of [...s.incidents, ...s.blips]) Object.freeze(x);
  Object.freeze(s.incidents);
  Object.freeze(s.blips);
  for (const part of Object.values(s.plan)) if (part) Object.freeze(part);
  Object.freeze(s.plan);
  Object.freeze(s.normal);
  Object.freeze(s.values);
  Object.freeze(s.counts);
  return Object.freeze(s);
}

/** Generates a night without the cache (tests time and compare this). */
export function generate(seed: number, shape: Shape | null = null): Series {
  const plan = planFor(seed, shape);
  const normal = normalFor(seed, shape);
  const n = BUCKETS;
  const rLoad = mulberry32(streamSeed(seed, STREAM.load));
  const rP95 = mulberry32(streamSeed(seed, STREAM.p95));
  const rRef = mulberry32(streamSeed(seed, STREAM.refusals));
  const rErr = mulberry32(streamSeed(seed, STREAM.errors));
  const rBlip = mulberry32(streamSeed(seed, STREAM.blips));
  const rSer = mulberry32(streamSeed(seed, STREAM.series));
  const rDrift = mulberry32(streamSeed(seed, STREAM.drift));

  const loadDay = new Float64Array(DAYS);
  const p95Day = new Float64Array(DAYS);
  const refusalDay = new Float64Array(DAYS);
  for (let d = 0; d < DAYS; d++) {
    loadDay[d] = Math.exp(MODEL.loadDaySigma * rDrift.normal());
    p95Day[d] = Math.exp(MODEL.p95DaySigma * rDrift.normal());
    refusalDay[d] = Math.max(1, MODEL.refusalPct + MODEL.refusalDaySd * rDrift.normal());
  }

  // Blips: their own stream, so their places do not depend on the rest of the night.
  const blipPct = new Float64Array(n);
  const blips: Series["blips"] = [];
  const count = rBlip.int(MODEL.blips.min, MODEL.blips.max);
  for (let i = 0; i < count; i++) {
    const length = rBlip.int(MODEL.blips.minBuckets, MODEL.blips.maxBuckets);
    const start = rBlip.int(0, n - length);
    const pct =
      Math.round(
        (MODEL.blips.minPct + (MODEL.blips.maxPct - MODEL.blips.minPct) * rBlip.next()) * 10,
      ) / 10;
    blips.push({ start, length, pct });
    for (let t = start; t < start + length; t++) blipPct[t] = Math.max(blipPct[t] ?? 0, pct);
  }
  blips.sort((x, y) => x.start - y.start);

  const requests = new Float64Array(n);
  const refusals = new Float64Array(n);
  const errors = new Float64Array(n);
  const p95 = new Float64Array(n);
  const tuChoi = new Float64Array(n);
  const loi5xx = new Float64Array(n);
  const soChuoi = new Float64Array(n);
  const { B, C, D } = plan;

  for (let t = 0; t < n; t++) {
    const d = dayOf(t);
    const mean = expectedLoad(t) * (loadDay[d] ?? 1);
    const req = poisson(rLoad, mean);
    requests[t] = req;

    const boost = 1 + normal.peakBoost * Math.min(1, mean / MODEL.peakLoad);
    const sigma = MODEL.p95SigmaFloor + MODEL.p95SigmaPerSample / Math.sqrt(req + 1);
    p95[t] = Math.round(
      normal.p95BaseMs *
        smoothDays(p95Day, t) *
        (1 + (MODEL.p95TrendPerDay * t) / DAY) *
        boost *
        aFactor(plan, t) *
        Math.exp(sigma * rP95.normal()),
    );

    const pRef = (t >= B.start && t <= B.end ? B.levelPct : smoothDays(refusalDay, t)) / 100;
    const ref = binomial(rRef, req, pRef);
    refusals[t] = ref;
    tuChoi[t] = req > 0 ? (100 * ref) / req : 0;

    let rate = MODEL.errorPct * Math.exp(MODEL.errorSigma * rErr.normal());
    if (D && t >= D.start && t <= D.end) rate = Math.max(rate, D.levelPct);
    rate = Math.max(rate, blipPct[t] ?? 0);
    errors[t] = (req * rate) / 100;
    loi5xx[t] = req > 0 ? rate : 0;

    soChuoi[t] =
      t >= C.start
        ? Math.round(C.level * (1 + MODEL.seriesIncidentSd * rSer.normal()))
        : Math.round(MODEL.seriesBase + MODEL.seriesSd * rSer.normal());
  }

  return freezeSeries({
    seed,
    shape,
    buckets: n,
    values: {
      luot_hoi: requests,
      p95_ms: p95,
      tu_choi: tuChoi,
      loi_5xx: loi5xx,
      so_chuoi: soChuoi,
    },
    counts: { requests, refusals, errors },
    incidents: incidentsOf(plan),
    plan,
    normal,
    blips,
  });
}

/** A few nights at most are ever live (the sample, three hidden, the variant). */
const CACHE_SIZE = 8;
const cache = new Map<string, Series>();

/** The night for a seed (and the variant's shape), cached: treat the arrays as read-only. */
export function telemetry(seed: number, shape?: Shape): Series {
  const key = `${seed}|${shape ?? ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const series = generate(seed, shape ?? null);
  if (cache.size >= CACHE_SIZE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, series);
  return series;
}
