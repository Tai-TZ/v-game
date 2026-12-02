/**
 * The rush-hour catalogue (docs/content/scenarios/rush-hour.md §4, §5, §7): the model defaults,
 * the knob ranges, the seeds, the reference solution, the naive configs and the starter.
 * Every time is in integer milliseconds unless the field name says seconds.
 */

export interface RetryConfig {
  max: 0 | 1 | 2 | 3 | 4 | 5;
  backoff_s: 0 | 1 | 2 | 4;
  jitter: boolean;
  respect_retry_after: boolean;
}

export interface OpsConfig {
  /** Chuông đánh thức: the page pings /api/health on open, so the API is awake at 19:00. */
  warmup: boolean;
  /** Cửa xoay: questions per user per sliding minute (1–10), or off. */
  per_user_limit: number | null;
  /** Đồng hồ cát. */
  retry: RetryConfig;
  /** Cầu dao: opens after `after` consecutive failures (1–10) for `open_s` seconds (10–60). */
  breaker: { after: number; open_s: number } | null;
  /** Ray dự phòng: switch to the fallback model only with this many seconds left (0–20). */
  fallback: { min_time_left_s: number } | null;
  /** Quầy chờ: the longest wait in the gateway queue (5–30 s) before "đang quá tải". */
  queue_max_wait_s: number;
}

/** §4 model defaults. The 20 s SLO and the 15/min limit are fixed by the scenario. */
export const MODEL = {
  simMs: 600_000, // 19:00–19:10
  minutes: 10,
  sloMs: 20_000,
  windowMs: 60_000,
  perModelPerWindow: 15,
  dailyCap: 500,
  apiWakeMs: 60_000,
  rate503: 0.02,
  regulars: 30,
  regularQuestions: { min: 2, max: 4 },
  firstQuestionSpreadMs: 180_000, // 19:00–19:03
  readingGapMs: { min: 20_000, max: 60_000 },
  riderStartMs: 60_000, // 19:01
  riderEveryMs: 2_000,
  riderForMs: 180_000, // 3 minutes
  /** How long a 429 and a 503 take to come back. */
  r429Ms: { min: 150, max: 300 },
  r503Ms: { min: 300, max: 1_200 },
  /** A respectful gateway's queue sends at most one call per model this often. */
  paceMs: 400,
} as const;

/**
 * Provisional latencies (spec §4 decision 7, rush-hour.md §11 open question 1): no engine log
 * per model yet, so these are "tạm" and the backside says so. Log-normal around the median,
 * cut at the tail.
 */
export const LATENCY = {
  TAM: true,
  primary: { medianMs: 3_000, sigma: 0.42, minMs: 1_000, maxMs: 8_000, outputTokens: 411 },
  fallback: { medianMs: 7_000, sigma: 0.36, minMs: 3_000, maxMs: 16_000, outputTokens: 478 },
  /** The fallback writes about 15 % more tokens (engine §14: 478 vs 411 median). */
  fallbackOutputFactor: 1.15,
} as const;

/** The knob ranges of §5, for the sliders. */
export const RANGES = {
  per_user_limit: { min: 1, max: 10 },
  retry_max: [0, 1, 2, 3, 4, 5] as const,
  backoff_s: [0, 1, 2, 4] as const,
  breaker_after: { min: 1, max: 10 },
  breaker_open_s: { min: 10, max: 60 },
  min_time_left_s: { min: 0, max: 20 },
  queue_max_wait_s: { min: 5, max: 30 },
} as const;

/** The sample seed the learner plays on; the hidden seeds grade; the variant follows hint 3. */
export const SAMPLE_SEED = 20_261_201;
export const HIDDEN_SEEDS: readonly [number, number, number] = [7_411, 52_019, 90_313];
export const VARIANT_SEED = 31_337;

export interface LoadShape {
  /** When each rider starts asking (one question every 2 s for 3 minutes). */
  riderStartsMs: readonly number[];
  apiAwake: boolean;
  rate503: number;
}

export const DEFAULT_SHAPE: LoadShape = {
  riderStartsMs: [MODEL.riderStartMs],
  apiAwake: false,
  rate503: MODEL.rate503,
};

/**
 * The variant (§8): two riders, the API already awake, 503 on 5 % of calls. The scenario does
 * not time the second rider; it starts at 19:04, as the first one stops, so the night has a
 * different shape (six rider minutes, not three) rather than one doubled spike.
 */
export const VARIANT_SHAPE: LoadShape = {
  riderStartsMs: [MODEL.riderStartMs, MODEL.riderStartMs + MODEL.riderForMs],
  apiAwake: true,
  rate503: 0.05,
};

export function loadShape(seed: number): LoadShape {
  return seed === VARIANT_SEED ? VARIANT_SHAPE : DEFAULT_SHAPE;
}

/**
 * §7 lời giải mẫu.
 *
 * Ruling (Task 3 review): the hourglass fix the grade rewards is "tôn trọng thời gian chờ của
 * 429": respect retry-after, so a 429 is never resent to the model that refused it. The
 * provider window is a sliding 60 s count with no synchronised herd, so jitter has no herd to
 * break here; it is taught on the backside (Task 5).
 *
 * Ruling (final review I1): a primary 429 or 503 goes to Ray dự phòng before any same-model
 * retry (simulate.ts rule 6), so the backoff only delays resends that come after the switch.
 * Waiting longer before a resend then never hurts: with retry-after off, raising the backoff
 * from 0 to 1 s never lowers the reference's stars, and from 2 s it can earn star 2, because a
 * later resend finds the window emptier. Equal jitter waits 0.5–1× the backoff, so with
 * retry-after off it can resend sooner into a full window and cost star 2; with retry-after
 * on, the graded fix, the reference and hint 3 grade the same with and without it
 * (calibration.test.ts).
 */
export const REFERENCE: OpsConfig = {
  warmup: true,
  per_user_limit: 3,
  retry: { max: 1, backoff_s: 1, jitter: true, respect_retry_after: true },
  breaker: { after: 5, open_s: 30 },
  fallback: { min_time_left_s: 15 },
  queue_max_wait_s: 20,
};

export type NaiveId = "G-N1" | "G-N2" | "G-N3" | "G-N4" | "G-N5" | "G-N6";

/** §7 cấu hình ngây thơ: each is the reference with one toy set the naive way. */
export const NAIVE: Record<NaiveId, OpsConfig> = {
  // Thử lại 5 lần, giãn cách 0, không jitter (and so no waiting for retry-after either). The
  // fallback still takes each primary refusal first; the storm is the fallback's own 429s
  // resent at once.
  "G-N1": {
    ...REFERENCE,
    retry: { max: 5, backoff_s: 0, jitter: false, respect_retry_after: false },
  },
  "G-N2": { ...REFERENCE, per_user_limit: null },
  "G-N3": { ...REFERENCE, fallback: { min_time_left_s: 0 } },
  "G-N4": { ...REFERENCE, breaker: { after: 1, open_s: 60 } },
  "G-N5": { ...REFERENCE, per_user_limit: 1 },
  "G-N6": { ...REFERENCE, warmup: false },
};

/** The opening config (§3): retry at once, no turnstile, nobody rang the bell. */
export const STARTER: OpsConfig = {
  warmup: false,
  per_user_limit: null,
  retry: { max: 3, backoff_s: 0, jitter: false, respect_retry_after: false },
  breaker: null,
  fallback: null,
  queue_max_wait_s: 10,
};
