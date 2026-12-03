import { useId, type ReactElement } from "react";

import { RECORDS } from "./content";
import { BIN_VI, chipVi, readable, REASON_VI } from "./copy";
import type { QuarantineEntry } from "./pipeline";
import type { Reason } from "./stations";

/** Each id's title as the trường sent it (tb-12's two copies share one). */
const TITLE = new Map(RECORDS.map((r) => [r.id, r.tieu_de]));

/** The groups in a fixed order, so a group never jumps when another one empties. */
const REASONS = Object.keys(REASON_VI) as Reason[];

/** The run's rejects by reason, in arrival order within a group. */
export function groupByReason(
  quarantine: readonly QuarantineEntry[],
): { reason: Reason; entries: QuarantineEntry[] }[] {
  return REASONS.map((reason) => ({
    reason,
    entries: quarantine.filter((q) => q.reason === reason),
  })).filter((group) => group.entries.length > 0);
}

/**
 * Thùng cách ly (intake-gate.md §5, §8): the records the run on show dropped, grouped by reason,
 * each a chip with its id, its title and why ("hết hạn 30/06/2026", "ký tự hỏng", "trùng tb-07").
 *
 * A broken record's offending characters are never shown on their own: the chip says "ký tự
 * hỏng", and the title goes through `readable`, so a control character shows as U+FFFD instead
 * of hiding in the page.
 */
export function QuarantineBin({
  run,
  quarantine,
}: {
  run: number;
  quarantine: readonly QuarantineEntry[];
}): ReactElement {
  const id = useId();
  const groups = groupByReason(quarantine);
  return (
    <section aria-labelledby={`${id}-bin`} data-intake-bin="" className="min-w-0">
      <h3 id={`${id}-bin`} className="text-base font-semibold">
        {BIN_VI.heading(run)}
      </h3>
      {groups.length === 0 ? (
        <p data-intake-bin-empty="" className="mt-2 text-sm text-fg-muted">
          {BIN_VI.empty}
        </p>
      ) : (
        <div className="mt-2 space-y-4">
          {groups.map(({ reason, entries }) => (
            <div key={reason} data-intake-bin-group={reason}>
              <h4 id={`${id}-${reason}`} className="text-sm font-semibold">
                {BIN_VI.group(REASON_VI[reason], entries.length)}
              </h4>
              <ul aria-labelledby={`${id}-${reason}`} className="mt-1 space-y-1.5">
                {entries.map((entry, index) => (
                  <li
                    key={`${entry.id}-${index}`}
                    data-intake-chip={entry.id}
                    className="rounded-sm border border-line bg-subtle px-3 py-2 text-sm"
                  >
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-mono font-semibold">{entry.id}</span>
                      <span className="rounded-sm bg-warning-tint px-1.5 text-xs font-semibold text-fg">
                        {chipVi(entry.detail)}
                      </span>
                    </p>
                    <p className="mt-0.5 break-words text-fg-muted">
                      {readable(TITLE.get(entry.id) ?? "")}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
