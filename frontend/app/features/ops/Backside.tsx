import type { ReactElement } from "react";

import { LATENCY, type OpsConfig } from "./config";
import { BACKSIDE_VI, seconds } from "./copy";

type Row = keyof typeof BACKSIDE_VI.rows;
const ROWS: readonly Row[] = ["warmup", "fallback", "retry", "limits", "limit", "breaker", "queue"];

/** The learner's own setting of each toy, in words, for the left column. */
export function yours(config: OpsConfig, row: Row): string {
  const { retry } = config;
  switch (row) {
    case "warmup":
      return config.warmup ? BACKSIDE_VI.on : BACKSIDE_VI.off;
    case "fallback":
      return config.fallback
        ? BACKSIDE_VI.yourFallback(config.fallback.min_time_left_s)
        : BACKSIDE_VI.off;
    case "retry":
      return BACKSIDE_VI.yourRetry(
        retry.max,
        retry.backoff_s,
        retry.jitter,
        retry.respect_retry_after,
      );
    case "limits":
      return BACKSIDE_VI.yourLimits;
    case "limit":
      return config.per_user_limit === null
        ? BACKSIDE_VI.off
        : BACKSIDE_VI.yourLimit(config.per_user_limit);
    case "breaker":
      return config.breaker
        ? BACKSIDE_VI.yourBreaker(config.breaker.after, config.breaker.open_s)
        : BACKSIDE_VI.off;
    case "queue":
      return BACKSIDE_VI.yourQueue(config.queue_max_wait_s, retry.respect_retry_after);
  }
}

/**
 * Lật mặt sau (rush-hour.md §7 engine table, §9): the real V-Game engine beside the learner's
 * own configuration, the real-world list with the P99 arithmetic, why spacing and jitter still
 * matter where this simulation cannot show it, and the provisional ("tạm") latencies.
 *
 * The learner's column, not the reference solution: the backside opens after the first grade,
 * and the reference is hint 3's, behind its gate.
 */
export function Backside({ id, config }: { id: string; config: OpsConfig }): ReactElement {
  const s = (ms: number) => seconds(ms).replace(/,0$/, "");
  return (
    <section id={id} aria-labelledby={`${id}-heading`} data-ops-backside="" className="mt-4">
      <h2 id={`${id}-heading`} className="text-lg font-semibold">
        {BACKSIDE_VI.heading}
      </h2>
      <p className="mt-1 max-w-prose text-sm">{BACKSIDE_VI.lede}</p>

      <table className="mt-4 w-full max-w-4xl table-fixed border-collapse text-sm">
        <caption className="mb-2 text-left text-sm text-fg-muted">{BACKSIDE_VI.caption}</caption>
        <thead>
          <tr className="border-b border-line-strong text-left align-bottom">
            <th scope="col" className="w-[28%] py-2 pr-2 font-semibold">
              {BACKSIDE_VI.knob}
            </th>
            <th scope="col" className="w-[32%] px-2 py-2 font-semibold">
              {BACKSIDE_VI.yours}
            </th>
            <th scope="col" className="py-2 pl-2 font-semibold">
              {BACKSIDE_VI.engine}
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row} data-ops-backside-row={row} className="border-b border-line align-top">
              <th scope="row" className="py-2 pr-2 text-left font-medium break-words">
                {BACKSIDE_VI.rows[row].name}
              </th>
              <td className="px-2 py-2 break-words">{yours(config, row)}</td>
              <td className="py-2 pl-2 break-words">{BACKSIDE_VI.rows[row].engine}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="mt-6 font-semibold">{BACKSIDE_VI.realHeading}</h3>
      <ul className="mt-2 max-w-prose list-disc space-y-2 pl-5 text-sm">
        {BACKSIDE_VI.real.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>

      <h3 className="mt-6 font-semibold">{BACKSIDE_VI.jitterHeading}</h3>
      <p data-ops-jitter="" className="mt-2 max-w-prose text-sm">
        {BACKSIDE_VI.jitter}
      </p>

      <h3 className="mt-6 font-semibold">{BACKSIDE_VI.latencyHeading}</h3>
      <p data-ops-latency="" className="mt-2 max-w-prose text-sm">
        {BACKSIDE_VI.latency(
          s(LATENCY.primary.medianMs),
          s(LATENCY.primary.maxMs),
          s(LATENCY.fallback.medianMs),
          s(LATENCY.fallback.maxMs),
        )}
      </p>
    </section>
  );
}
