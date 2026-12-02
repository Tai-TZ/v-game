import type { MinuteRow, SimEvent, SimResult, SimStats } from "./simulate";

/** A hand-made result: passing stats by default, override what the test is about. */
export function fakeResult(
  stats: Partial<SimStats> = {},
  extra: { events?: SimEvent[]; perMinute?: MinuteRow[] } = {},
): SimResult {
  return {
    events: extra.events ?? [],
    perMinute:
      extra.perMinute ??
      Array.from({ length: 10 }, (_, minute) => ({
        minute,
        arrived: 0,
        answeredIn20: 0,
        r429: 0,
        retries: 0,
        fallbacks: 0,
        calls: 0,
      })),
    stats: {
      answeredIn20Pct: 100,
      p50: 3_000,
      p95: 8_000,
      p99: 10_000,
      mean: 4_000,
      providerCalls: 100,
      capUsedPct: 20,
      maxRetriesPerMinute: 0,
      riderMaxPerMinute: 3,
      regularsBlockedByLimit: 0,
      answered: 100,
      lateFallbackAnswers: 0,
      regularQuestions: 90,
      retries: 0,
      r429: 0,
      questions: 100,
      breakerOpenedAt: [],
      truncated: false,
      ...stats,
    },
  };
}

let nextQ = 0;
/** One attempt record; `question` defaults to a fresh id. */
export function ev(partial: Partial<SimEvent>): SimEvent {
  return {
    question: nextQ++,
    who: "regular",
    user: 0,
    minute: 0,
    t_arrived: 0,
    t_sent: 0,
    t_done: 1_000,
    outcome: "ok",
    model: "primary",
    retry: 0,
    retryAfter: 0,
    final: false,
    ...partial,
  };
}
