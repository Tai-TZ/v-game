import { describe, expect, it } from "vitest";

import {
  HIDDEN_SEEDS,
  LATENCY,
  MODEL,
  NAIVE,
  RANGES,
  REFERENCE,
  SAMPLE_SEED,
  STARTER,
  VARIANT_SEED,
  VARIANT_SHAPE,
  loadShape,
  type OpsConfig,
} from "./config";

function inRange(c: OpsConfig): boolean {
  const between = (x: number, r: { min: number; max: number }) => x >= r.min && x <= r.max;
  return (
    (c.per_user_limit === null || between(c.per_user_limit, RANGES.per_user_limit)) &&
    (RANGES.retry_max as readonly number[]).includes(c.retry.max) &&
    (RANGES.backoff_s as readonly number[]).includes(c.retry.backoff_s) &&
    (c.breaker === null ||
      (between(c.breaker.after, RANGES.breaker_after) &&
        between(c.breaker.open_s, RANGES.breaker_open_s))) &&
    (c.fallback === null || between(c.fallback.min_time_left_s, RANGES.min_time_left_s)) &&
    between(c.queue_max_wait_s, RANGES.queue_max_wait_s)
  );
}

describe("the rush-hour catalogue", () => {
  it("keeps the scenario's fixed limits", () => {
    expect(MODEL.sloMs).toBe(20_000);
    expect(MODEL.perModelPerWindow).toBe(15);
    expect(MODEL.windowMs).toBe(60_000);
    expect(MODEL.dailyCap).toBe(500);
    expect(MODEL.apiWakeMs).toBe(60_000);
    expect(MODEL.rate503).toBe(0.02);
  });

  it("flags the latencies as provisional, primary faster than the fallback", () => {
    expect(LATENCY.TAM).toBe(true);
    expect(LATENCY.primary.medianMs).toBe(3_000);
    expect(LATENCY.primary.maxMs).toBe(8_000);
    expect(LATENCY.fallback.medianMs).toBe(7_000);
    expect(LATENCY.fallback.maxMs).toBe(16_000);
    expect(LATENCY.fallback.outputTokens / LATENCY.primary.outputTokens).toBeCloseTo(
      LATENCY.fallbackOutputFactor,
      1,
    );
  });

  it("is the §7 reference solution", () => {
    expect(REFERENCE).toEqual({
      warmup: true,
      per_user_limit: 3,
      retry: { max: 1, backoff_s: 1, jitter: true, respect_retry_after: true },
      breaker: { after: 5, open_s: 30 },
      fallback: { min_time_left_s: 15 },
      queue_max_wait_s: 20,
    });
  });

  it("makes each naive config the reference with its one toy set the naive way", () => {
    const diff = (c: OpsConfig) =>
      (Object.keys(REFERENCE) as (keyof OpsConfig)[]).filter(
        (k) => JSON.stringify(c[k]) !== JSON.stringify(REFERENCE[k]),
      );
    expect(diff(NAIVE["G-N1"])).toEqual(["retry"]);
    expect(NAIVE["G-N1"].retry).toEqual({
      max: 5,
      backoff_s: 0,
      jitter: false,
      respect_retry_after: false,
    });
    expect(diff(NAIVE["G-N2"])).toEqual(["per_user_limit"]);
    expect(NAIVE["G-N2"].per_user_limit).toBeNull();
    expect(diff(NAIVE["G-N3"])).toEqual(["fallback"]);
    expect(NAIVE["G-N3"].fallback).toEqual({ min_time_left_s: 0 });
    expect(diff(NAIVE["G-N4"])).toEqual(["breaker"]);
    expect(NAIVE["G-N4"].breaker).toEqual({ after: 1, open_s: 60 });
    expect(diff(NAIVE["G-N5"])).toEqual(["per_user_limit"]);
    expect(NAIVE["G-N5"].per_user_limit).toBe(1);
    expect(diff(NAIVE["G-N6"])).toEqual(["warmup"]);
  });

  it("starts the level the way §3 tells it: retry at once, no turnstile, no bell", () => {
    expect(STARTER.warmup).toBe(false);
    expect(STARTER.per_user_limit).toBeNull();
    expect(STARTER.retry.backoff_s).toBe(0);
    expect(STARTER.retry.max).toBeGreaterThan(0);
    expect(STARTER.retry.respect_retry_after).toBe(false);
  });

  it("keeps every catalogue config inside the slider ranges", () => {
    for (const c of [REFERENCE, STARTER, ...Object.values(NAIVE)]) expect(inRange(c)).toBe(true);
  });

  it("has distinct seeds, and only the variant seed takes the variant shape", () => {
    const seeds = [SAMPLE_SEED, ...HIDDEN_SEEDS, VARIANT_SEED];
    expect(new Set(seeds).size).toBe(seeds.length);
    expect(loadShape(VARIANT_SEED)).toBe(VARIANT_SHAPE);
    expect(VARIANT_SHAPE.riderStartsMs).toHaveLength(2);
    expect(VARIANT_SHAPE.apiAwake).toBe(true);
    expect(VARIANT_SHAPE.rate503).toBe(0.05);
    for (const s of [SAMPLE_SEED, ...HIDDEN_SEEDS]) {
      const shape = loadShape(s);
      expect(shape.riderStartsMs).toEqual([MODEL.riderStartMs]);
      expect(shape.apiAwake).toBe(false);
      expect(shape.rate503).toBe(MODEL.rate503);
    }
  });
});
