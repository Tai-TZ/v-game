/**
 * The knob panel's state, one field per control. A toy that is off keeps its slider's value, so
 * turning it back on returns the learner's last choice, except Ray dự phòng: it always comes
 * back at 15 s (Task 4 ruling 5).
 */

import { RANGES, type OpsConfig, type RetryConfig } from "./config";

export interface KnobState {
  warmup: boolean;
  limitOn: boolean;
  limit: number;
  retryMax: RetryConfig["max"];
  /** An index into RANGES.backoff_s: the slider walks 0, 1, 2, 4 s in four even steps. */
  backoffIndex: number;
  jitter: boolean;
  respect: boolean;
  breakerOn: boolean;
  breakerAfter: number;
  breakerOpenS: number;
  fallbackOn: boolean;
  minTimeLeftS: number;
  queueMaxWaitS: number;
}

/** What a toy's slider shows the first time it is switched on. */
export const TOY_DEFAULTS = {
  limit: 5,
  breakerAfter: 3,
  breakerOpenS: 20,
  /** Every time Ray dự phòng is switched on (ruling 5). */
  minTimeLeftS: 15,
} as const;

export const BREAKER_OPEN_STEP_S = 5;

export function knobsOf(config: OpsConfig): KnobState {
  return {
    warmup: config.warmup,
    limitOn: config.per_user_limit !== null,
    limit: config.per_user_limit ?? TOY_DEFAULTS.limit,
    retryMax: config.retry.max,
    backoffIndex: Math.max(0, RANGES.backoff_s.indexOf(config.retry.backoff_s)),
    jitter: config.retry.jitter,
    respect: config.retry.respect_retry_after,
    breakerOn: config.breaker !== null,
    breakerAfter: config.breaker?.after ?? TOY_DEFAULTS.breakerAfter,
    breakerOpenS: config.breaker?.open_s ?? TOY_DEFAULTS.breakerOpenS,
    fallbackOn: config.fallback !== null,
    minTimeLeftS: config.fallback?.min_time_left_s ?? TOY_DEFAULTS.minTimeLeftS,
    queueMaxWaitS: config.queue_max_wait_s,
  };
}

export function configOf(knobs: KnobState): OpsConfig {
  return {
    warmup: knobs.warmup,
    per_user_limit: knobs.limitOn ? knobs.limit : null,
    retry: {
      max: knobs.retryMax,
      backoff_s: RANGES.backoff_s[knobs.backoffIndex] ?? 0,
      jitter: knobs.jitter,
      respect_retry_after: knobs.respect,
    },
    breaker: knobs.breakerOn ? { after: knobs.breakerAfter, open_s: knobs.breakerOpenS } : null,
    fallback: knobs.fallbackOn ? { min_time_left_s: knobs.minTimeLeftS } : null,
    queue_max_wait_s: knobs.queueMaxWaitS,
  };
}

/** Same simulation input: a change that alters nothing (a hidden slider) re-runs nothing. */
export const sameConfig = (a: OpsConfig, b: OpsConfig): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** Switching Ray dự phòng on always starts it at 15 s (ruling 5). */
export function withFallback(knobs: KnobState, on: boolean): KnobState {
  return on
    ? { ...knobs, fallbackOn: true, minTimeLeftS: TOY_DEFAULTS.minTimeLeftS }
    : { ...knobs, fallbackOn: false };
}
