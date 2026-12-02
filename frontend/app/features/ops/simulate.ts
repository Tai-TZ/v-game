/**
 * The rush-hour simulator (rush-hour.md §4): a pure, seeded, discrete-event simulation of
 * 19:00–19:10 at the help desk. Integer milliseconds, a binary-heap event queue, no Date and
 * no Math.random. Same config and seed, same result.
 *
 * The modelling rules, in the order a question meets them:
 * 1. The API sleeps until 60 s unless `warmup` (the variant's API starts awake). A question
 *    asked while it sleeps is held by the host and reaches the gateway at the wake time.
 * 2. Cửa xoay: per user, at most `per_user_limit` admitted questions in any sliding 60 s.
 *    A refused question is answered at once ("blocked") and never reaches a model.
 * 3. Each provider model accepts 15 calls in a sliding 60 s. Over that it answers 429 with
 *    retry-after = the time until its oldest call leaves the window, in whole seconds. A 429
 *    takes no slot. An accepted call fails with 503 at the shape's rate, else answers after a
 *    sampled latency (config LATENCY, provisional).
 * 4. A retry is a resend of a question to a model it was already sent to; switching to the
 *    fallback is not a retry. `retry.max` caps resends per question. The k-th retry waits
 *    backoff_s × 2^(k-1). With `jitter` it is "equal jitter": half that delay plus a uniform
 *    share of the other half, so jitter spreads resends but never waits longer than the
 *    same config without it.
 * 5. `respect_retry_after` on: a 429 makes that model rest until its retry-after, and the
 *    question is never resent to the model that refused it (no 429 retries; 503 retries
 *    still follow the hourglass). Every question goes through the gateway queue (Quầy chờ)
 *    and leaves it for the first usable model that is not resting, one call per model every
 *    `paceMs`, so a rest ending releases a trickle, not a herd. A question still queued
 *    `queue_max_wait_s` after it reached the gateway gets "đang quá tải"; so does one that no
 *    usable model can take before then, at once.
 *    Off: there is no rest and no queue; a 429 is resent after the backoff like a 503.
 * 6. Ray dự phòng (rush-hour.md §5, the engine): a primary 429 or 503 switches the question to
 *    the fallback BEFORE any same-model retry, when the fallback is on, untried for this
 *    question, not resting, and the question has at least `min_time_left_s` left before its
 *    20 s deadline. Only when it is off or not eligible do the hourglass's same-model retries
 *    run. Every send to the fallback, a resend included, keeps that guard. Answers that land
 *    after 20 s count as answered and as SLO misses.
 * 7. Cầu dao: N consecutive server errors (503, either model) open it for `open_s`; while
 *    open every send fails fast ("breaker"). It closes by itself after `open_s`. A 429 is a
 *    rate limit, not a fault: it neither counts nor resets the run; a success resets it.
 * 8. The daily cap: from the 500th provider call on, sends fail fast ("cap").
 * 9. Regular students: 30, 2–4 questions each. First questions are spread over 19:00–19:03,
 *    one student per 6 s slot at a random point in it; each next question comes 20–60 s
 *    after the previous answer (or refusal). Riders ask every 2 s for 3 minutes, whatever
 *    comes back.
 */

import { LATENCY, MODEL, loadShape, type LoadShape, type OpsConfig } from "./config";
import { mulberry32, streamSeed, type Rng } from "./rng";

export type Who = "regular" | "rider";
export type ModelId = "primary" | "fallback";
export type Outcome = "ok" | "429" | "503" | "blocked" | "overloaded" | "breaker" | "cap";

/** One record per question attempt: a provider call, or a gateway answer that made no call. */
export interface SimEvent {
  question: number;
  who: Who;
  user: number;
  /** The minute of `t_sent`, 0–9 (19:00–19:09); later times count in minute 9. */
  minute: number;
  t_arrived: number;
  t_sent: number;
  t_done: number;
  outcome: Outcome;
  /** null when the gateway answered without calling a model. */
  model: ModelId | null;
  /** 0 for the first send of this question to this model, 1 for the first resend, … */
  retry: number;
  /** A 429's retry-after in ms (whole seconds); 0 otherwise. */
  retryAfter: number;
  /** The attempt that settled the question. Exactly one per question. */
  final: boolean;
}

export interface MinuteRow {
  minute: number;
  /** Questions asked in this minute (all users, blocked ones too). */
  arrived: number;
  /** Of those, answered within 20 s. */
  answeredIn20: number;
  r429: number;
  retries: number;
  /** Questions switched to the fallback in this minute. */
  fallbacks: number;
  /** Provider calls sent in this minute. */
  calls: number;
}

export interface SimStats {
  /** % of regular students' questions that passed the turnstile and were answered within 20 s. */
  answeredIn20Pct: number;
  /** Wait percentiles and mean of regular students' answered questions, in ms. */
  p50: number;
  p95: number;
  p99: number;
  mean: number;
  providerCalls: number;
  capUsedPct: number;
  maxRetriesPerMinute: number;
  /** The most questions one rider got answered among those asked in one minute. */
  riderMaxPerMinute: number;
  /** Regular students refused by the turnstile at least once. */
  regularsBlockedByLimit: number;
  /** Questions answered, any user, any time. */
  answered: number;
  /** Questions answered by the fallback after their 20 s deadline. */
  lateFallbackAnswers: number;
  regularQuestions: number;
  retries: number;
  r429: number;
  /** Questions created, every user: each one has exactly one final event. */
  questions: number;
  /** When the breaker opened (each time on a 503's arrival). */
  breakerOpenedAt: number[];
  /** True only if the MAX_STEPS guard stopped the loop early (never in range). */
  truncated: boolean;
}

export interface SimResult {
  events: SimEvent[];
  perMinute: MinuteRow[];
  stats: SimStats;
}

interface Question {
  id: number;
  who: Who;
  user: number;
  /** For regular students: which of their questions this is. */
  index: number;
  tArr: number;
  deadline: number;
  /** The gateway answers "đang quá tải" if the question is still queued at this time. */
  queueBy: number;
  retries: number;
  sends: Record<ModelId, number>;
  /** Models that answered this question 429. */
  got429: Record<ModelId, boolean>;
  settled: boolean;
  /** Non-zero while waiting in the gateway queue: the stay's serial. */
  queued: number;
  /** While queued for a switch after a 503: the only model this stay may leave for. */
  pin: ModelId | null;
}

interface ModelState {
  calls: number[];
  head: number;
  restUntil: number;
  nextFree: number;
}

/** A model's provider-side sliding window: calls accepted in the last `windowMs`. */
export function windowCount(m: { calls: number[]; head: number }, t: number): number {
  while (m.head < m.calls.length && (m.calls[m.head] ?? 0) <= t - MODEL.windowMs) m.head++;
  return m.calls.length - m.head;
}

export const minuteOf = (t: number): number => Math.min(MODEL.minutes - 1, Math.floor(t / 60_000));

type Ev =
  | { t: number; seq: number; k: "arrive" | "gateway"; q: Question }
  | { t: number; seq: number; k: "resend"; q: Question; model: ModelId }
  | { t: number; seq: number; k: "expire"; q: Question; serial: number }
  | { t: number; seq: number; k: "pump" }
  | {
      t: number;
      seq: number;
      k: "done";
      q: Question;
      model: ModelId;
      ev: SimEvent;
    };

type EvInput = Ev extends infer E ? (E extends Ev ? Omit<E, "seq"> : never) : never;

/** A binary min-heap on (time, insertion order): ties run in the order they were scheduled. */
class Heap {
  private items: Ev[] = [];
  private seq = 0;
  get size(): number {
    return this.items.length;
  }
  push(e: EvInput): void {
    const item: Ev = { ...e, seq: this.seq++ };
    const a = this.items;
    let i = a.length;
    a.push(item);
    while (i > 0) {
      const p = (i - 1) >> 1;
      const parent = a[p];
      if (!parent || !less(item, parent)) break;
      a[i] = parent;
      i = p;
    }
    a[i] = item;
  }
  pop(): Ev | undefined {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length === 0 || !last) return top;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const left = a[l];
      if (!left) break;
      const right = a[l + 1];
      const [child, ci] = right && less(right, left) ? [right, l + 1] : [left, l];
      if (!less(child, last)) break;
      a[i] = child;
      i = ci;
    }
    a[i] = last;
    return top;
  }
}

const less = (a: Ev, b: Ev): boolean => a.t < b.t || (a.t === b.t && a.seq < b.seq);

function sampleLatency(rng: Rng, model: ModelId): number {
  const m = LATENCY[model];
  const ms = m.medianMs * Math.exp(m.sigma * rng.normal());
  return Math.round(Math.min(m.maxMs, Math.max(m.minMs, ms)));
}

/** Hard ceiling on processed events: a guard, never reached by any config in range. */
export const MAX_STEPS = 200_000;

export function simulate(config: OpsConfig, seed: number): SimResult {
  return simulateShape(config, seed, loadShape(seed));
}

/** `simulate` with the load shape given, so tests can put any seed under the variant's shape. */
export function simulateShape(config: OpsConfig, seed: number, shape: LoadShape): SimResult {
  const load = mulberry32(streamSeed(seed, 1));
  const calls = mulberry32(streamSeed(seed, 2));
  const respect = config.retry.respect_retry_after;
  const apiAwakeAt = config.warmup || shape.apiAwake ? 0 : MODEL.apiWakeMs;

  const heap = new Heap();
  const events: SimEvent[] = [];
  const models: Record<ModelId, ModelState> = {
    primary: { calls: [], head: 0, restUntil: 0, nextFree: 0 },
    fallback: { calls: [], head: 0, restUntil: 0, nextFree: 0 },
  };
  const admitted = new Map<number, number[]>();
  const retriesPerMinute = new Array<number>(MODEL.minutes).fill(0);
  const r429PerMinute = new Array<number>(MODEL.minutes).fill(0);
  const fallbacksPerMinute = new Array<number>(MODEL.minutes).fill(0);
  const callsPerMinute = new Array<number>(MODEL.minutes).fill(0);
  let providerCalls = 0;
  let consecutiveFailures = 0;
  const breakerOpenedAt: number[] = [];
  let breakerOpenUntil = -1;
  let queue: Question[] = [];
  let queueSerial = 0;
  let pendingPumpAt = Number.POSITIVE_INFINITY;
  let nextId = 0;

  // The load is drawn up front from its own stream, so every config meets the same students.
  const slot = MODEL.firstQuestionSpreadMs / MODEL.regulars;
  const students = Array.from({ length: MODEL.regulars }, (_, i) => {
    const count = load.int(MODEL.regularQuestions.min, MODEL.regularQuestions.max);
    const first = Math.floor((i + load.next()) * slot);
    const gaps = Array.from({ length: MODEL.regularQuestions.max }, () =>
      load.int(MODEL.readingGapMs.min, MODEL.readingGapMs.max),
    );
    return { count, first, gaps };
  });

  const newQuestion = (who: Who, user: number, index: number, tArr: number): Question => ({
    id: nextId++,
    who,
    user,
    index,
    tArr,
    deadline: tArr + MODEL.sloMs,
    queueBy: Number.POSITIVE_INFINITY,
    retries: 0,
    sends: { primary: 0, fallback: 0 },
    got429: { primary: false, fallback: false },
    settled: false,
    queued: 0,
    pin: null,
  });

  shape.riderStartsMs.forEach((start, r) => {
    for (let t = 0; t < MODEL.riderForMs; t += MODEL.riderEveryMs) {
      const tArr = start + t;
      heap.push({ t: tArr, k: "arrive", q: newQuestion("rider", MODEL.regulars + r, 0, tArr) });
    }
  });
  students.forEach((s, user) => {
    heap.push({ t: s.first, k: "arrive", q: newQuestion("regular", user, 0, s.first) });
  });

  const breakerOpen = (t: number): boolean => t < breakerOpenUntil;
  const resting = (m: ModelId, t: number): boolean => respect && models[m].restUntil > t;
  const availableAt = (m: ModelId): number =>
    Math.max(respect ? models[m].restUntil : 0, models[m].nextFree);
  const fallbackEligible = (q: Question, t: number): boolean =>
    config.fallback !== null && q.deadline - t >= config.fallback.min_time_left_s * 1_000;
  const canUse = (q: Question, m: ModelId, t: number): boolean =>
    !(respect && q.got429[m]) &&
    (q.sends[m] === 0 || q.retries < config.retry.max) &&
    (m === "primary" || fallbackEligible(q, t));

  const record = (e: SimEvent): SimEvent => {
    events.push(e);
    return e;
  };

  const next = (q: Question, t: number): void => {
    if (q.who !== "regular") return;
    const s = students[q.user];
    if (!s || q.index + 1 >= s.count) return;
    const tArr = t + (s.gaps[q.index] ?? MODEL.readingGapMs.min);
    if (tArr >= MODEL.simMs) return;
    heap.push({ t: tArr, k: "arrive", q: newQuestion("regular", q.user, q.index + 1, tArr) });
  };

  const settleWithoutCall = (q: Question, t: number, outcome: Outcome): void => {
    if (q.settled) return;
    q.settled = true;
    q.queued = 0;
    record({
      question: q.id,
      who: q.who,
      user: q.user,
      minute: minuteOf(t),
      t_arrived: q.tArr,
      t_sent: t,
      t_done: t,
      outcome,
      model: null,
      retry: 0,
      retryAfter: 0,
      final: true,
    });
    next(q, t);
  };

  const backoff = (k: number): number => {
    const base = config.retry.backoff_s * 1_000 * 2 ** k;
    if (base === 0) return 0;
    return config.retry.jitter ? Math.round(base / 2 + (calls.next() * base) / 2) : base;
  };

  const sendCall = (q: Question, m: ModelId, t: number): void => {
    if (q.settled) return;
    if (breakerOpen(t)) {
      settleWithoutCall(q, t, "breaker");
      return;
    }
    if (providerCalls >= MODEL.dailyCap) {
      settleWithoutCall(q, t, "cap");
      return;
    }
    const minute = minuteOf(t);
    const isRetry = q.sends[m] > 0;
    if (isRetry) {
      q.retries++;
      retriesPerMinute[minute] = (retriesPerMinute[minute] ?? 0) + 1;
    } else if (m === "fallback") {
      fallbacksPerMinute[minute] = (fallbacksPerMinute[minute] ?? 0) + 1;
    }
    const retry = q.sends[m];
    q.sends[m]++;
    providerCalls++;
    callsPerMinute[minute] = (callsPerMinute[minute] ?? 0) + 1;

    const state = models[m];
    let outcome: Outcome;
    let latency: number;
    let retryAfter = 0;
    if (windowCount(state, t) >= MODEL.perModelPerWindow) {
      outcome = "429";
      const oldest = state.calls[state.head] ?? t;
      retryAfter = Math.max(1_000, Math.ceil((oldest + MODEL.windowMs - t) / 1_000) * 1_000);
      latency = calls.int(MODEL.r429Ms.min, MODEL.r429Ms.max);
      r429PerMinute[minute] = (r429PerMinute[minute] ?? 0) + 1;
    } else {
      state.calls.push(t);
      if (calls.next() < shape.rate503) {
        outcome = "503";
        latency = calls.int(MODEL.r503Ms.min, MODEL.r503Ms.max);
      } else {
        outcome = "ok";
        latency = sampleLatency(calls, m);
      }
    }
    const ev = record({
      question: q.id,
      who: q.who,
      user: q.user,
      minute,
      t_arrived: q.tArr,
      t_sent: t,
      t_done: t + latency,
      outcome,
      model: m,
      retry,
      retryAfter,
      final: false,
    });
    heap.push({ t: t + latency, k: "done", q, model: m, ev });
  };

  const schedulePump = (at: number, now: number): void => {
    if (pendingPumpAt >= now && pendingPumpAt <= at) return;
    pendingPumpAt = at;
    heap.push({ t: at, k: "pump" });
  };

  const pump = (t: number): void => {
    const keep: Question[] = [];
    for (const q of queue) {
      if (q.settled || q.queued === 0) continue;
      // Prefer a model this question has not tried: a switch, not a retry.
      const order: ModelId[] = q.pin
        ? [q.pin]
        : q.sends.primary > 0
          ? ["fallback", "primary"]
          : ["primary", "fallback"];
      const target = order.find(
        (m) => canUse(q, m, t) && !resting(m, t) && t >= models[m].nextFree,
      );
      if (target) {
        q.queued = 0;
        q.pin = null;
        models[target].nextFree = t + MODEL.paceMs;
        sendCall(q, target, t);
      } else if (!order.some((m) => canUse(q, m, t))) {
        settleWithoutCall(q, t, "overloaded");
      } else {
        keep.push(q);
      }
    }
    queue = keep;
    if (queue.length === 0) return;
    const at = Math.min(
      ...(["primary", "fallback"] as const).map(availableAt).filter((x) => x > t),
    );
    if (Number.isFinite(at)) schedulePump(at, t);
  };

  const enqueue = (q: Question, t: number): void => {
    const expiry = q.queueBy;
    const usable = (q.pin ? [q.pin] : (["primary", "fallback"] as const)).filter((m) =>
      canUse(q, m, t),
    );
    const earliest = Math.min(...usable.map((m) => Math.max(t, availableAt(m))));
    if (!(earliest <= expiry)) {
      settleWithoutCall(q, t, "overloaded");
      return;
    }
    q.queued = ++queueSerial;
    queue.push(q);
    heap.push({ t: expiry, k: "expire", q, serial: q.queued });
    pump(t);
  };

  /** A fresh question: through the queue when the gateway respects retry-after, else straight out. */
  const route = (q: Question, t: number): void => {
    if (respect) enqueue(q, t);
    else sendCall(q, "primary", t);
  };

  /**
   * Rule 6: a primary refusal (429 or 503) switches to the fallback before any same-model
   * retry, when the fallback is on, untried for this question, not resting, and has
   * `min_time_left_s` to spare. Same as the engine: switch, do not resend.
   */
  const switchesToFallback = (q: Question, m: ModelId, t: number): boolean =>
    m === "primary" && q.sends.fallback === 0 && fallbackEligible(q, t) && !resting("fallback", t);

  const onFail = (q: Question, m: ModelId, outcome: Outcome, t: number): void => {
    if (respect && outcome === "429") {
      enqueue(q, t);
      return;
    }
    if (switchesToFallback(q, m, t)) {
      if (respect) {
        // Through the queue's pacing, to the fallback only: never a primary resend without
        // its backoff.
        q.pin = "fallback";
        enqueue(q, t);
        return;
      }
      sendCall(q, "fallback", t);
      return;
    }
    if (q.retries < config.retry.max) {
      heap.push({ t: t + backoff(q.retries), k: "resend", q, model: m });
      return;
    }
    settleWithoutCall(q, t, "overloaded");
  };

  let steps = 0;
  while (heap.size > 0 && steps++ < MAX_STEPS) {
    const e = heap.pop();
    if (!e) break;
    const t = e.t;
    switch (e.k) {
      case "arrive": {
        if (t < apiAwakeAt) heap.push({ t: apiAwakeAt, k: "gateway", q: e.q });
        else heap.push({ t, k: "gateway", q: e.q });
        break;
      }
      case "gateway": {
        const q = e.q;
        q.queueBy = t + config.queue_max_wait_s * 1_000;
        if (config.per_user_limit !== null) {
          const times = admitted.get(q.user) ?? [];
          const inWindow = times.filter((s) => s > t - MODEL.windowMs).length;
          if (inWindow >= config.per_user_limit) {
            settleWithoutCall(q, t, "blocked");
            break;
          }
          times.push(t);
          admitted.set(q.user, times);
        }
        route(q, t);
        break;
      }
      case "resend": {
        if (e.q.settled) break;
        // A resend to the slow model keeps rule 6's guard: not without `min_time_left_s`.
        if (e.model === "fallback" && !fallbackEligible(e.q, t)) {
          settleWithoutCall(e.q, t, "overloaded");
          break;
        }
        if (respect && resting(e.model, t)) enqueue(e.q, t);
        else sendCall(e.q, e.model, t);
        break;
      }
      case "expire": {
        if (e.q.queued === e.serial && !e.q.settled) {
          queue = queue.filter((q) => q !== e.q);
          settleWithoutCall(e.q, t, "overloaded");
        }
        break;
      }
      case "pump": {
        if (t !== pendingPumpAt) break;
        pendingPumpAt = Number.POSITIVE_INFINITY;
        pump(t);
        break;
      }
      case "done": {
        const { q, model, ev } = e;
        if (ev.outcome === "ok") {
          consecutiveFailures = 0;
          ev.final = true;
          q.settled = true;
          next(q, t);
          break;
        }
        if (ev.outcome === "503") {
          consecutiveFailures++;
          if (config.breaker && consecutiveFailures >= config.breaker.after) {
            breakerOpenUntil = t + config.breaker.open_s * 1_000;
            breakerOpenedAt.push(t);
            consecutiveFailures = 0;
          }
        }
        if (ev.outcome === "429") q.got429[model] = true;
        if (respect && ev.outcome === "429") {
          const state = models[model];
          state.restUntil = Math.max(state.restUntil, t + ev.retryAfter);
        }
        onFail(q, model, ev.outcome, t);
        break;
      }
    }
  }

  return summarise(events, {
    retriesPerMinute,
    r429PerMinute,
    fallbacksPerMinute,
    callsPerMinute,
    providerCalls,
    questions: nextId,
    breakerOpenedAt,
    truncated: heap.size > 0,
  });
}

interface Tallies {
  retriesPerMinute: number[];
  r429PerMinute: number[];
  fallbacksPerMinute: number[];
  callsPerMinute: number[];
  providerCalls: number;
  questions: number;
  breakerOpenedAt: number[];
  truncated: boolean;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[i] ?? 0;
}

function summarise(events: SimEvent[], tally: Tallies): SimResult {
  const finals = events.filter((e) => e.final);
  const inTime = (e: SimEvent): boolean =>
    e.outcome === "ok" && e.t_done - e.t_arrived <= MODEL.sloMs;

  const perMinute: MinuteRow[] = Array.from({ length: MODEL.minutes }, (_, minute) => ({
    minute,
    arrived: 0,
    answeredIn20: 0,
    r429: tally.r429PerMinute[minute] ?? 0,
    retries: tally.retriesPerMinute[minute] ?? 0,
    fallbacks: tally.fallbacksPerMinute[minute] ?? 0,
    calls: tally.callsPerMinute[minute] ?? 0,
  }));
  const riderMinute = new Map<string, number>();
  const blocked = new Set<number>();
  const waits: number[] = [];
  let regularQuestions = 0;
  let regularInTime = 0;
  let answered = 0;
  let lateFallbackAnswers = 0;
  for (const e of finals) {
    const row = perMinute[minuteOf(e.t_arrived)];
    if (row) {
      row.arrived++;
      if (inTime(e)) row.answeredIn20++;
    }
    if (e.outcome === "ok") {
      answered++;
      if (e.model === "fallback" && e.t_done - e.t_arrived > MODEL.sloMs) lateFallbackAnswers++;
    }
    if (e.who === "rider") {
      if (e.outcome === "ok") {
        const key = `${e.user}:${minuteOf(e.t_arrived)}`;
        riderMinute.set(key, (riderMinute.get(key) ?? 0) + 1);
      }
      continue;
    }
    if (e.outcome === "blocked") {
      blocked.add(e.user);
      continue;
    }
    regularQuestions++;
    if (inTime(e)) regularInTime++;
    if (e.outcome === "ok") waits.push(e.t_done - e.t_arrived);
  }
  waits.sort((a, b) => a - b);
  const mean = waits.length ? Math.round(waits.reduce((s, w) => s + w, 0) / waits.length) : 0;

  return {
    events,
    perMinute,
    stats: {
      answeredIn20Pct: regularQuestions ? (100 * regularInTime) / regularQuestions : 100,
      p50: percentile(waits, 0.5),
      p95: percentile(waits, 0.95),
      p99: percentile(waits, 0.99),
      mean,
      providerCalls: tally.providerCalls,
      capUsedPct: (100 * tally.providerCalls) / MODEL.dailyCap,
      maxRetriesPerMinute: Math.max(0, ...tally.retriesPerMinute),
      riderMaxPerMinute: Math.max(0, ...riderMinute.values()),
      regularsBlockedByLimit: blocked.size,
      answered,
      lateFallbackAnswers,
      regularQuestions,
      retries: tally.retriesPerMinute.reduce((s, x) => s + x, 0),
      r429: tally.r429PerMinute.reduce((s, x) => s + x, 0),
      questions: tally.questions,
      breakerOpenedAt: tally.breakerOpenedAt,
      truncated: tally.truncated,
    },
  };
}
