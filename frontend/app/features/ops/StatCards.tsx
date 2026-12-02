import type { ReactElement } from "react";

import { CARDS_VI, percent, seconds } from "./copy";
import type { SimResult } from "./simulate";

/** Regular students' questions the turnstile refused: the star-1 share leaves them out. */
export const blockedRegulars = (result: SimResult): number =>
  result.events.filter((e) => e.final && e.who === "regular" && e.outcome === "blocked").length;

interface Card {
  key: string;
  label: string;
  value: (r: SimResult) => string;
  notes?: (r: SimResult) => string[];
  wide?: boolean;
}

const CARDS: readonly Card[] = [
  {
    key: "answered",
    label: CARDS_VI.answered,
    value: (r) => `${percent(r.stats.answeredIn20Pct)} %`,
    // Ruling 3: the share counts only questions past Cửa xoay; the table counts every arrival.
    // Both the base and the refused count sit under the number, so the two never disagree.
    notes: (r) => [
      CARDS_VI.answeredOf(r.stats.regularQuestions),
      CARDS_VI.blocked(blockedRegulars(r)),
    ],
    wide: true,
  },
  { key: "p50", label: CARDS_VI.p50, value: (r) => `${seconds(r.stats.p50)} s` },
  { key: "p95", label: CARDS_VI.p95, value: (r) => `${seconds(r.stats.p95)} s` },
  { key: "p99", label: CARDS_VI.p99, value: (r) => `${seconds(r.stats.p99)} s` },
  {
    key: "calls",
    label: CARDS_VI.calls,
    value: (r) => String(r.stats.providerCalls),
    notes: (r) => [CARDS_VI.cap(percent(r.stats.capUsedPct))],
  },
];

/**
 * The number cards of rush-hour.md §6: the star-1 share, the wait tail and the provider bill.
 * With a previous run each card adds "trước: x", the ghost the overlay draws as faded marks.
 */
export function StatCards({
  result,
  previous,
}: {
  result: SimResult;
  previous: SimResult | null;
}): ReactElement {
  return (
    <dl
      data-ops-cards=""
      className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,1.5fr)_repeat(4,minmax(0,1fr))]"
    >
      {CARDS.map((card) => (
        <div
          key={card.key}
          data-ops-card={card.key}
          className={`rounded-md border border-line bg-surface p-3 ${card.wide ? "col-span-2 lg:col-span-1" : ""}`.trim()}
        >
          <dt className="text-sm text-fg-muted">{card.label}</dt>
          <dd data-ops-value="" className="mt-1 text-2xl font-bold tabular-nums">
            {card.value(result)}
          </dd>
          {card.notes?.(result).map((note) => (
            <dd key={note} className="text-xs text-fg-muted">
              {note}
            </dd>
          ))}
          {previous && (
            <dd data-ops-before="" className="mt-1 text-xs text-fg-muted tabular-nums">
              {CARDS_VI.before(card.value(previous))}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}
