import { describe, expect, it } from "vitest";

import {
  DEFAULT_SHAPE,
  HIDDEN_SEEDS,
  MODEL,
  NAIVE,
  REFERENCE,
  SAMPLE_SEED,
  STARTER,
  VARIANT_SEED,
  type OpsConfig,
} from "./config";
import { simulate, simulateShape, windowCount, type ModelId, type SimResult } from "./simulate";

const calls = (r: SimResult, model?: ModelId) =>
  r.events.filter((e) => e.model !== null && (model === undefined || e.model === model));

/** The most calls a model accepted (not 429) in any sliding 60 s. */
function maxAcceptedPerWindow(r: SimResult, model: ModelId): number {
  const sent = calls(r, model)
    .filter((e) => e.outcome !== "429")
    .map((e) => e.t_sent)
    .sort((a, b) => a - b);
  let best = 0;
  for (let lo = 0, hi = 0; hi < sent.length; hi++) {
    while ((sent[hi] ?? 0) - (sent[lo] ?? 0) >= MODEL.windowMs) lo++;
    best = Math.max(best, hi - lo + 1);
  }
  return best;
}

describe("simulate", () => {
  it("is deterministic: same config and seed, deep-equal result", () => {
    for (const seed of [SAMPLE_SEED, HIDDEN_SEEDS[0], VARIANT_SEED]) {
      expect(simulate(REFERENCE, seed)).toEqual(simulate(REFERENCE, seed));
      expect(simulate(STARTER, seed)).toEqual(simulate(STARTER, seed));
    }
  });

  it("gives another night for another seed", () => {
    expect(simulate(REFERENCE, HIDDEN_SEEDS[0]).events).not.toEqual(
      simulate(REFERENCE, HIDDEN_SEEDS[1]).events,
    );
  });

  it("meets the same students whatever the config", () => {
    const firsts = (r: SimResult) =>
      r.events
        .filter((e) => e.who === "regular" && e.t_arrived < 3 * 60_000)
        .map((e) => e.t_arrived)
        .sort((a, b) => a - b)[0];
    expect(firsts(simulate(STARTER, SAMPLE_SEED))).toBe(firsts(simulate(REFERENCE, SAMPLE_SEED)));
  });

  it("settles every question exactly once", () => {
    for (const c of [REFERENCE, STARTER, ...Object.values(NAIVE)]) {
      const r = simulate(c, SAMPLE_SEED);
      const ids = new Set(r.events.map((e) => e.question));
      const finals = r.events.filter((e) => e.final).map((e) => e.question);
      expect(finals.length).toBe(ids.size);
      expect(new Set(finals).size).toBe(ids.size);
    }
  });

  it("asks 30 students 2–4 questions, first ones in 19:00–19:03, and 90 rider questions", () => {
    const r = simulate(NAIVE["G-N2"], SAMPLE_SEED);
    const finals = r.events.filter((e) => e.final);
    const regulars = finals.filter((e) => e.who === "regular");
    const perUser = new Map<number, number[]>();
    for (const e of regulars) perUser.set(e.user, [...(perUser.get(e.user) ?? []), e.t_arrived]);
    expect(perUser.size).toBe(30);
    for (const times of perUser.values()) {
      expect(times.length).toBeGreaterThanOrEqual(2);
      expect(times.length).toBeLessThanOrEqual(4);
      expect(Math.min(...times)).toBeLessThan(180_000);
    }
    const rider = finals.filter((e) => e.who === "rider");
    expect(rider).toHaveLength(90);
    expect(Math.min(...rider.map((e) => e.t_arrived))).toBe(60_000);
    expect(Math.max(...rider.map((e) => e.t_arrived))).toBe(60_000 + 178_000);
  });

  it("never lets a model accept more than 15 calls in 60 s, and the storm reaches 15", () => {
    for (const c of [STARTER, REFERENCE, NAIVE["G-N1"], NAIVE["G-N2"]]) {
      for (const seed of [SAMPLE_SEED, VARIANT_SEED]) {
        const r = simulate(c, seed);
        expect(maxAcceptedPerWindow(r, "primary")).toBeLessThanOrEqual(15);
        expect(maxAcceptedPerWindow(r, "fallback")).toBeLessThanOrEqual(15);
      }
    }
    expect(maxAcceptedPerWindow(simulate(STARTER, SAMPLE_SEED), "primary")).toBe(15);
  });

  it("counts a window of exactly 60 s: a call leaves it 60 000 ms after it was sent", () => {
    const m = { calls: [0, 10_000, 20_000], head: 0 };
    expect(windowCount(m, 59_999)).toBe(3);
    expect(windowCount(m, 60_000)).toBe(2);
    expect(windowCount(m, 79_999)).toBe(1);
    expect(windowCount(m, 80_000)).toBe(0);
  });

  it("answers 429 with the time until the oldest call leaves, in whole seconds", () => {
    const r = simulate(STARTER, SAMPLE_SEED);
    const refused = calls(r, "primary").filter((e) => e.outcome === "429");
    expect(refused.length).toBeGreaterThan(0);
    for (const e of refused.slice(0, 20)) {
      const inWindow = calls(r, "primary").filter(
        (x) => x.outcome !== "429" && x.t_sent <= e.t_sent && x.t_sent > e.t_sent - MODEL.windowMs,
      );
      expect(inWindow).toHaveLength(15);
      const oldest = Math.min(...inWindow.map((x) => x.t_sent));
      const expected = Math.ceil((oldest + MODEL.windowMs - e.t_sent) / 1_000) * 1_000;
      expect(e.retryAfter).toBe(Math.max(1_000, expected));
    }
    expect(
      calls(r)
        .filter((e) => e.outcome !== "429")
        .every((e) => e.retryAfter === 0),
    ).toBe(true);
  });

  it("counts a resend to the same model as a retry, and a switch to the fallback as not", () => {
    for (const c of [REFERENCE, NAIVE["G-N1"], NAIVE["G-N3"]]) {
      const r = simulate(c, SAMPLE_SEED);
      const retries = calls(r).filter((e) => e.retry > 0).length;
      expect(r.stats.retries).toBe(retries);
      expect(r.perMinute.reduce((s, m) => s + m.retries, 0)).toBe(retries);
      const switches = calls(r, "fallback").filter((e) => e.retry === 0).length;
      expect(switches).toBeGreaterThan(0);
      expect(r.perMinute.reduce((s, m) => s + m.fallbacks, 0)).toBe(switches);
    }
  });

  it("does not resend a 429 to the model that refused it when retry-after is respected", () => {
    const r = simulate(REFERENCE, SAMPLE_SEED);
    const refused = new Set(
      calls(r)
        .filter((e) => e.outcome === "429")
        .map((e) => `${e.question}:${e.model}`),
    );
    expect(refused.size).toBeGreaterThan(0);
    const after429 = calls(r).filter((e) => e.retry > 0 && refused.has(`${e.question}:${e.model}`));
    expect(after429).toHaveLength(0);
  });

  it("resends at once with backoff 0, and spreads resends when jitter is on", () => {
    const at = (c: OpsConfig) => {
      const r = simulate(c, SAMPLE_SEED);
      const byQ = new Map<number, typeof r.events>();
      for (const e of calls(r)) byQ.set(e.question, [...(byQ.get(e.question) ?? []), e]);
      const gaps: number[] = [];
      for (const evs of byQ.values()) {
        for (let i = 1; i < evs.length; i++) {
          const prev = evs[i - 1];
          const cur = evs[i];
          if (prev && cur && cur.retry > 0 && cur.model === prev.model && prev.outcome === "503") {
            gaps.push(cur.t_sent - prev.t_done);
          }
        }
      }
      return gaps;
    };
    const base: OpsConfig = {
      ...REFERENCE,
      breaker: null,
      retry: { max: 3, backoff_s: 2, jitter: false, respect_retry_after: true },
    };
    const fixed = at(base);
    expect(fixed.length).toBeGreaterThan(0);
    for (const g of fixed) expect([2_000, 4_000, 8_000]).toContain(g);
    const jittered = at({ ...base, retry: { ...base.retry, jitter: true } });
    expect(jittered.length).toBeGreaterThan(0);
    for (const g of jittered) {
      expect(g).toBeGreaterThanOrEqual(1_000);
      expect(g).toBeLessThanOrEqual(12_000);
    }
    expect(jittered.some((g) => ![2_000, 4_000, 8_000].includes(g))).toBe(true);
  });

  it("holds every question until 19:01 without the bell, and none with it", () => {
    const asleep = simulate(NAIVE["G-N6"], SAMPLE_SEED);
    expect(Math.min(...calls(asleep).map((e) => e.t_sent))).toBe(MODEL.apiWakeMs);
    const awake = simulate(REFERENCE, SAMPLE_SEED);
    expect(Math.min(...calls(awake).map((e) => e.t_sent))).toBeLessThan(MODEL.apiWakeMs);
    // The variant's API is awake whatever the bell says.
    const variant = simulate(NAIVE["G-N6"], VARIANT_SEED);
    expect(Math.min(...calls(variant).map((e) => e.t_sent))).toBeLessThan(MODEL.apiWakeMs);
  });

  it("puts two riders on the variant seed", () => {
    const r = simulate(NAIVE["G-N2"], VARIANT_SEED);
    const riders = new Set(r.events.filter((e) => e.who === "rider").map((e) => e.user));
    expect(riders.size).toBe(2);
  });

  it("turns a rider away past the per-user limit, and never a student at 3 a minute", () => {
    const r = simulate(REFERENCE, SAMPLE_SEED);
    expect(r.stats.riderMaxPerMinute).toBeLessThanOrEqual(3);
    expect(r.events.some((e) => e.who === "rider" && e.outcome === "blocked")).toBe(true);
    expect(r.stats.regularsBlockedByLimit).toBe(0);
    const tight = simulate(NAIVE["G-N5"], SAMPLE_SEED);
    expect(tight.stats.regularsBlockedByLimit).toBeGreaterThan(0);
    expect(tight.stats.riderMaxPerMinute).toBeLessThanOrEqual(1);
  });

  it("opens the breaker after N failures and fails fast while it is open", () => {
    const r = simulate(NAIVE["G-N4"], SAMPLE_SEED);
    const firstFail = calls(r).find((e) => e.outcome === "429" || e.outcome === "503");
    expect(firstFail).toBeDefined();
    const opened = firstFail?.t_done ?? 0;
    const during = r.events.filter((e) => e.t_sent >= opened && e.t_sent < opened + 60_000);
    expect(during.length).toBeGreaterThan(0);
    expect(during.every((e) => e.model === null)).toBe(true);
    expect(during.some((e) => e.outcome === "breaker")).toBe(true);
  });

  it("stops at the daily cap of 500 provider calls", () => {
    const r = simulate(STARTER, SAMPLE_SEED);
    expect(r.stats.providerCalls).toBe(500);
    expect(calls(r)).toHaveLength(500);
    expect(r.stats.capUsedPct).toBe(100);
    expect(r.events.some((e) => e.outcome === "cap")).toBe(true);
  });

  it("lets a fallback answer land after 20 s when it may switch with no time left", () => {
    let late = 0;
    for (const seed of [SAMPLE_SEED, ...HIDDEN_SEEDS]) {
      const r = simulate(NAIVE["G-N3"], seed);
      late += r.stats.lateFallbackAnswers;
      for (const e of calls(r, "fallback").filter((x) => x.retry === 0)) {
        expect(e.t_arrived + MODEL.sloMs - e.t_sent).toBeGreaterThanOrEqual(0);
      }
    }
    expect(late).toBeGreaterThan(0);
    for (const seed of [SAMPLE_SEED, ...HIDDEN_SEEDS]) {
      const r = simulate(REFERENCE, seed);
      for (const e of calls(r, "fallback").filter((x) => x.retry === 0)) {
        expect(e.t_arrived + MODEL.sloMs - e.t_sent).toBeGreaterThanOrEqual(15_000);
      }
    }
  });

  it("fills the per-minute table from the events", () => {
    const r = simulate(REFERENCE, SAMPLE_SEED);
    expect(r.perMinute.map((m) => m.minute)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const finals = r.events.filter((e) => e.final);
    expect(r.perMinute.reduce((s, m) => s + m.arrived, 0)).toBe(finals.length);
    expect(r.perMinute.reduce((s, m) => s + m.r429, 0)).toBe(
      calls(r).filter((e) => e.outcome === "429").length,
    );
    expect(r.perMinute.reduce((s, m) => s + m.calls, 0)).toBe(r.stats.providerCalls);
    expect(r.stats.maxRetriesPerMinute).toBe(Math.max(...r.perMinute.map((m) => m.retries)));
  });

  it("orders the wait percentiles and keeps them in whole ms", () => {
    const { stats } = simulate(REFERENCE, SAMPLE_SEED);
    expect(stats.p50).toBeLessThanOrEqual(stats.p95);
    expect(stats.p95).toBeLessThanOrEqual(stats.p99);
    for (const v of [stats.p50, stats.p95, stats.p99, stats.mean]) {
      expect(Number.isInteger(v)).toBe(true);
    }
  });

  it("keeps simulateShape and simulate in step for a default-shape seed", () => {
    expect(simulateShape(REFERENCE, SAMPLE_SEED, DEFAULT_SHAPE)).toEqual(
      simulate(REFERENCE, SAMPLE_SEED),
    );
  });
});

describe("simulate's time budget", () => {
  const BUDGET_MS = 50;
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  const time = (c: OpsConfig, seed: number) => {
    const t0 = performance.now();
    simulate(c, seed);
    return performance.now() - t0;
  };

  it("runs in under 50 ms (median of 5)", () => {
    simulate(STARTER, SAMPLE_SEED); // warm the JIT
    for (const c of [STARTER, REFERENCE, NAIVE["G-N1"], NAIVE["G-N2"]]) {
      const ms = median(Array.from({ length: 5 }, () => time(c, SAMPLE_SEED)));
      expect(ms).toBeLessThan(BUDGET_MS);
    }
  });

  it("finishes every knob at its min and max, each run under the budget", () => {
    const toggles = [false, true];
    const breakers: OpsConfig["breaker"][] = [
      null,
      { after: 1, open_s: 10 },
      { after: 1, open_s: 60 },
      { after: 10, open_s: 10 },
      { after: 10, open_s: 60 },
    ];
    const fallbacks: OpsConfig["fallback"][] = [
      null,
      { min_time_left_s: 0 },
      { min_time_left_s: 20 },
    ];
    let runs = 0;
    let worst = 0;
    for (const warmup of toggles)
      for (const per_user_limit of [null, 1, 10])
        for (const max of [0, 5] as const)
          for (const backoff_s of [0, 4] as const)
            for (const jitter of toggles)
              for (const respect_retry_after of toggles)
                for (const breaker of breakers)
                  for (const fallback of fallbacks)
                    for (const queue_max_wait_s of [5, 30]) {
                      const c: OpsConfig = {
                        warmup,
                        per_user_limit,
                        retry: { max, backoff_s, jitter, respect_retry_after },
                        breaker,
                        fallback,
                        queue_max_wait_s,
                      };
                      const t0 = performance.now();
                      const r = simulate(c, VARIANT_SEED);
                      worst = Math.max(worst, performance.now() - t0);
                      runs++;
                      const finals = r.events.filter((e) => e.final).length;
                      expect(finals).toBe(new Set(r.events.map((e) => e.question)).size);
                      expect(r.stats.providerCalls).toBeLessThanOrEqual(MODEL.dailyCap);
                    }
    expect(runs).toBe(2 * 3 * 2 * 2 * 2 * 2 * 5 * 3 * 2);
    expect(worst).toBeLessThan(BUDGET_MS);
  }, 60_000);
});
