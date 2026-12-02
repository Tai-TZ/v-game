/**
 * Phòng điều khiển's catalogue (control-room.md §4, §5; spec 2026-12-02 §4, §5): the time grid,
 * the telemetry model's numbers, the rule menu and slider domains, the seeds and incident
 * ranges, the reference solution, the naive configs CR-N1…N5 and the starter.
 *
 * Time is an integer bucket index: 5 minutes a bucket, 288 a day, 4 032 in the 14 days, bucket 0
 * is Monday 00:00 of day 1. Days in copy are 1-based ("ngày 3"); `dayOf` is 0-based.
 */

export type Metric = "luot_hoi" | "p95_ms" | "tu_choi" | "loi_5xx" | "so_chuoi";
export type RuleKind = "nguong" | "so_voi_nen";
export type WindowMin = 5 | 60 | 360 | 1440;
export type HoldMin = 0 | 15 | 60;

export interface Rule {
  metric: Metric;
  /** `nguong`: the windowed value > threshold. `so_voi_nen`: the windowed value > threshold × nền. */
  kind: RuleKind;
  threshold: number;
  /** A trailing moving window, in minutes. */
  window: WindowMin;
  /** How long the condition must hold, unbroken, before the rule fires, in minutes. */
  hold: HoldMin;
}

export type IncidentId = "A" | "B" | "C" | "D";

/** The time grid. */
export const BUCKET_MIN = 5;
export const HOUR = 12;
export const DAY = 288;
export const DAYS = 14;
export const BUCKETS = DAY * DAYS; // 4 032

export const METRICS: readonly Metric[] = ["luot_hoi", "p95_ms", "tu_choi", "loi_5xx", "so_chuoi"];
export const KINDS: readonly RuleKind[] = ["nguong", "so_voi_nen"];
export const WINDOWS: readonly WindowMin[] = [5, 60, 360, 1440];
export const HOLDS: readonly HoldMin[] = [0, 15, 60];
export const MAX_RULES = 4;

/** The rate metrics: windowed as Σ numerator / Σ lượt hỏi, never as a mean of rates. */
export const RATE_METRICS: readonly Metric[] = ["tu_choi", "loi_5xx"];

/** The one metric each incident moves: a rule catches an incident only by watching it. */
export const INCIDENT_METRIC: Record<IncidentId, Metric> = {
  A: "p95_ms",
  B: "tu_choi",
  C: "so_chuoi",
  D: "loi_5xx",
};

export const dayOf = (bucket: number): number => Math.floor(bucket / DAY);
export const hourOf = (bucket: number): number => Math.floor((bucket % DAY) / HOUR);
/** Saturday and Sunday: days 6, 7, 13 and 14 in copy. */
export const isWeekend = (day: number): boolean => day % 7 >= 5;

/**
 * Night, for the diagnosis: 22:00–05:59, when the load profile below is at its lowest. A false
 * alarm "rơi vào ban đêm" when its episode starts in these hours.
 */
export const NIGHT = { fromHour: 22, toHour: 6 } as const;
export const isNight = (bucket: number): boolean => {
  const h = hourOf(bucket);
  return h >= NIGHT.fromHour || h < NIGHT.toHour;
};

/**
 * The telemetry model (§4). The scenario fixes the shapes (peaks, ~2 800 ms, ~6 %, ~0,5 %,
 * ~1 200 series, the blips); the remaining numbers are the builder's, recorded in the task-2
 * report.
 */
export const MODEL = {
  /**
   * Weekday mean lượt hỏi per 5 minutes at each hour's start, linearly interpolated between hours.
   * Peaks 9–11, 14–16, 19–22; the night is near 0 against the peaks (about 5 %). The night
   * floor keeps an hour of night at ~200 lượt hỏi: few enough that a 5-minute rate is noise, enough
   * that an hour's rate is not (task-2 report).
   */
  loadByHour: [
    20, 18, 16, 15, 15, 18, 35, 80, 160, 300, 300, 220, 150, 180, 300, 300, 220, 160, 180, 280, 280,
    260, 90, 40,
  ] as const,
  /** The busiest weekday load, which earns the full peak latency boost. */
  peakLoad: 300,
  /** Weekends keep about 40 % of the load, never below the night floor. */
  weekendFactor: 0.4,
  nightFloor: 15,
  /** Day-to-day load wobble: σ of a lognormal day factor. */
  loadDaySigma: 0.08,

  /** P95: ~2 800 ms, up to +15 % at the peak, lognormal noise that grows as samples shrink. */
  /** The sample night's normal; every other night draws its own (NORMAL_RANGE). */
  p95BaseMs: 2_800,
  p95PeakBoost: 0.15,
  /** σ of the bucket's log-P95: floor + perSample / √(lượt hỏi + 1): 0,10 at night, 0,05 at peaks. */
  p95SigmaFloor: 0.03,
  p95SigmaPerSample: 0.3,
  /**
   * Organic growth: the quy chế corpus grows a little every day, so P95 creeps up 0,6 % a day
   * (about +8 % over the 14 days, still "khoảng 2 800 ms"). A static line must sit above the last
   * day's normal; the baseline moves with it. A is the same growth gone wrong: tens of times faster.
   */
  p95TrendPerDay: 0.006,
  /** Day-to-day drift of the latency level (σ of a lognormal anchor at each noon). */
  p95DaySigma: 0.02,

  /** Refusals: binomial on lượt hỏi around ~6 %, with a day-to-day drift (percentage points). */
  refusalPct: 6,
  refusalDaySd: 0.7,

  /**
   * 5xx: the provider's error rate, ~0,5 % with a small lognormal wobble per bucket. It is a
   * rate the provider has, not drawn request by request, so the only 5xx false-alarm bait is the
   * blips the scenario names.
   */
  errorPct: 0.5,
  errorSigma: 0.2,
  /** Provider blips: a single point at 3–8 % for 5–10 minutes, several times in 14 days. */
  blips: { min: 6, max: 10, minPct: 3, maxPct: 8, minBuckets: 1, maxBuckets: 2 },

  /** Metric series: flat ~1 200, ± a few tens. */
  seriesBase: 1_200,
  seriesSd: 15,
  /** C's level wobbles ±1 % around its plateau. */
  seriesIncidentSd: 0.01,
} as const;

/** A day and an hour (both as copy reads them: day 1-based) to a bucket. */
export const at = (day: number, hour: number, minute = 0): number =>
  (day - 1) * DAY + hour * HOUR + Math.floor(minute / BUCKET_MIN);

/**
 * The incidents of a night. `end` is the last affected bucket, inclusive (the fix lands on the
 * bucket after). A ramps linearly from `start` to `rampEnd`, then holds its magnitude.
 */
export interface IncidentPlan {
  A: { start: number; rampEnd: number; end: number; magnitude: number };
  B: { start: number; end: number; levelPct: number };
  C: { start: number; level: number };
  D: { start: number; end: number; levelPct: number } | null;
}

/** §4 as written: the sample night's incidents. */
export const SAMPLE_PLAN: IncidentPlan = {
  // Ngày 3 10:00, +60 % at the start of ngày 7, fixed at ngày 8 18:00.
  A: { start: at(3, 10), rampEnd: at(7, 0), end: at(8, 18) - 1, magnitude: 0.6 },
  // Ngày 9 14:00, 6 % → 18 %, rolled back at ngày 10 10:00.
  B: { start: at(9, 14), end: at(10, 10) - 1, levelPct: 18 },
  // Ngày 11 08:00, 1 200 → 9 000 to the end of the 14 days.
  C: { start: at(11, 8), level: 9_000 },
  D: null,
};

/**
 * The hidden seeds' jitter (§4: "seed ẩn lệch thời điểm và độ lớn trong một khoảng"). Days are
 * copy days; hours are start hours. A plan is redrawn until the incidents keep the gaps, so they
 * never overlap (or touch each other's 2 h grace).
 */
export const JITTER = {
  A: {
    days: [2, 4],
    hours: [9, 12],
    rampHours: [60, 86],
    magnitude: [0.55, 0.75],
    plateauHours: [24, 44],
  },
  B: { days: [8, 10], hours: [10, 16], durationHours: [16, 22], levelPct: [15, 20] },
  C: { days: [10, 12], hours: [8, 11], level: [7_000, 11_000] },
  /** The variant's 4th incident: a real 5xx rise for 3 h, between B and C, in working hours. */
  D: { hours: 3, levelPct: [4, 6], startHours: [9, 16] },
  /** The smallest gaps between incidents, in hours. */
  gapHours: 12,
} as const;

/**
 * Each night's own normal (sửa 2026-12-02): in real deployments the usual P95 differs between
 * periods and services, so every night but the sample draws its own base level and its own
 * peak boost. A static line fitted to one night's peak either pages all through a night with a
 * higher normal or finds A late on a night with a lower one; `so_voi_nen` reads each night
 * against itself. The sample keeps §4's ~2 800 ms and +15 %.
 */
export interface NightNormal {
  p95BaseMs: number;
  peakBoost: number;
}
export const SAMPLE_NORMAL: NightNormal = {
  p95BaseMs: MODEL.p95BaseMs,
  peakBoost: MODEL.p95PeakBoost,
};
export const NORMAL_RANGE = { p95BaseMs: [2_300, 3_300], peakBoost: [0.1, 0.25] } as const;

/** The sample seed the learner plays on; the hidden seeds grade; the variant follows hint 3. */
export const SAMPLE_SEED = 20_261_202;
export const HIDDEN_SEEDS: readonly [number, number, number] = [4_127, 61_403, 88_211];
export const VARIANT_SEED = 77_019;

/**
 * The threshold slider per metric and kind. `so_voi_nen` is the same ratio slider for every
 * metric. Units: lượt/5 phút, ms, %, %, chuỗi.
 */
export interface Domain {
  min: number;
  max: number;
  step: number;
  /** Where a new rule's slider starts. */
  initial: number;
}

export const RATIO_DOMAIN: Domain = { min: 1.05, max: 3, step: 0.05, initial: 1.5 };

export const THRESHOLD_DOMAINS: Record<Metric, Record<RuleKind, Domain>> = {
  luot_hoi: { nguong: { min: 10, max: 600, step: 10, initial: 400 }, so_voi_nen: RATIO_DOMAIN },
  p95_ms: {
    nguong: { min: 2_000, max: 8_000, step: 100, initial: 4_000 },
    so_voi_nen: RATIO_DOMAIN,
  },
  tu_choi: { nguong: { min: 1, max: 40, step: 1, initial: 10 }, so_voi_nen: RATIO_DOMAIN },
  loi_5xx: { nguong: { min: 0.5, max: 10, step: 0.5, initial: 2 }, so_voi_nen: RATIO_DOMAIN },
  so_chuoi: {
    nguong: { min: 1_000, max: 20_000, step: 100, initial: 2_000 },
    so_voi_nen: RATIO_DOMAIN,
  },
};

/** The rule a "Thêm luật" card starts with for a metric. */
export const defaultRule = (metric: Metric): Rule => ({
  metric,
  kind: "nguong",
  threshold: THRESHOLD_DOMAINS[metric].nguong.initial,
  window: 5,
  hold: 0,
});

/**
 * §5 lời giải mẫu, tuned at the calibration gate (task-2 report): the scenario's three rules,
 * plus a 5xx rule the variant's incident D needs, slow enough (1 h, held 15 min) that a blip of
 * 5–10 minutes never moves its window past the line.
 *
 * Tuned: the P95 ratio 1,25 → 1,10. At 1,25 A is caught 27–34 h after it starts on the hidden
 * nights and the reference loses star 2 (mean TTD 11,5 h on the slowest night); at 1,10 it is
 * caught in 9–12 h with no false alarm.
 */
export const REFERENCE: readonly [Rule, Rule, Rule, Rule] = [
  { metric: "p95_ms", kind: "so_voi_nen", threshold: 1.1, window: 60, hold: 60 },
  { metric: "tu_choi", kind: "nguong", threshold: 12, window: 60, hold: 15 },
  { metric: "so_chuoi", kind: "nguong", threshold: 3_000, window: 5, hold: 15 },
  { metric: "loi_5xx", kind: "nguong", threshold: 3, window: 60, hold: 15 },
];

/**
 * Hint 3's worked example (overview §4 rule 5): the reference's three rules for A, B and C, and
 * not its 5xx rule, which is what the variant's D asks the learner to find unaided. Applied as
 * is, it earns 3 stars on the hidden nights and fails the variant (controlNights.test).
 */
export const WORKED_EXAMPLE: readonly Rule[] = REFERENCE.slice(0, 3);

export type NaiveId = "CR-N1" | "CR-N2" | "CR-N3" | "CR-N4" | "CR-N5";

const [REF_P95, REF_TU_CHOI, REF_SO_CHUOI, REF_5XX] = REFERENCE;

/** §5 cấu hình ngây thơ. */
export const NAIVE: Record<NaiveId, readonly Rule[]> = {
  // "Đặt ngưỡng 4 giây là đủ cho độ trễ."
  "CR-N1": [{ metric: "p95_ms", kind: "nguong", threshold: 4_000, window: 5, hold: 0 }],
  // "Không có lỗi 500 là hệ thống ổn."
  "CR-N2": [{ metric: "loi_5xx", kind: "nguong", threshold: 2, window: 5, hold: 0 }],
  // The right metrics, 5 minutes, no hold, lines near normal. (Lower lines on tu_choi fire so
  // often by day that an episode already running swallows B's start: then it misses star 1, not
  // star 3; task-2 report.)
  "CR-N3": [
    { metric: "p95_ms", kind: "so_voi_nen", threshold: 1.15, window: 5, hold: 0 },
    { metric: "tu_choi", kind: "nguong", threshold: 11, window: 5, hold: 0 },
    { metric: "so_chuoi", kind: "nguong", threshold: 1_300, window: 5, hold: 0 },
  ],
  // The reference's three rules on 1-day windows.
  "CR-N4": [REF_P95, REF_TU_CHOI, REF_SO_CHUOI].map((r) => ({ ...r, window: 1440 as const })),
  // The reference without its tu_choi rule.
  "CR-N5": [REF_P95, REF_SO_CHUOI, REF_5XX],
};

/** The opening rules: the two alarms a team sets first, 4 s on latency and 2 % of 5xx. */
export const STARTER: readonly Rule[] = [
  { metric: "p95_ms", kind: "nguong", threshold: 4_000, window: 5, hold: 0 },
  { metric: "loi_5xx", kind: "nguong", threshold: 2, window: 5, hold: 0 },
];
