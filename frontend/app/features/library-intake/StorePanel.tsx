import { useId, type ReactElement } from "react";

import type { UpsertMode } from "./config";
import { STORE_VI } from "./copy";
import type { RunResult, StoredRecord } from "./pipeline";

/** Copies past the first of each id: what appending a record the store holds leaves behind. */
export const sameIdCopies = (store: readonly StoredRecord[]): number =>
  store.length - new Set(store.map((r) => r.id)).size;

/**
 * Kho after each run (scenario §5): the count after run 1 and, once the second run (the next
 * day's cron) has gone, the count after it with what it added. With Nối thêm, also how many
 * copies share an id with one already stored, when there are any. The ids sit behind a native disclosure.
 */
export function StorePanel({
  first,
  second,
  upsert,
}: {
  first: RunResult;
  second: RunResult | null;
  upsert: UpsertMode;
}): ReactElement {
  const id = useId();
  return (
    <section aria-labelledby={`${id}-store`} data-intake-store="" className="min-w-0">
      <h3 id={`${id}-store`} className="text-base font-semibold">
        {STORE_VI.heading}
      </h3>
      <dl className="mt-2 grid gap-3 sm:grid-cols-2">
        <StoreRun n={1} run={first} upsert={upsert} />
        {second && <StoreRun n={2} run={second} upsert={upsert} />}
      </dl>
    </section>
  );
}

function StoreRun({
  n,
  run,
  upsert,
}: {
  n: number;
  run: RunResult;
  upsert: UpsertMode;
}): ReactElement {
  const copies = sameIdCopies(run.store);
  return (
    <div data-intake-store-run={n} className="min-w-0 rounded-md border border-line bg-surface p-3">
      <dt className="text-sm text-fg-muted">{STORE_VI.after(n)}</dt>
      <dd className="mt-0.5">
        <p data-intake-count="" className="text-2xl font-bold tracking-tight tabular-nums">
          {STORE_VI.count(run.store.length)}
        </p>
        {n === 2 && (
          <p data-intake-added="" className="text-sm font-semibold tabular-nums">
            {STORE_VI.added(run.added)}
          </p>
        )}
        {upsert === "noi_them" && copies > 0 && (
          <p data-intake-copies="" className="mt-1 text-sm tabular-nums">
            {STORE_VI.copies(copies)}
          </p>
        )}
        {run.store.length === 0 ? (
          <p className="mt-1 text-sm text-fg-muted">{STORE_VI.empty}</p>
        ) : (
          <details className="mt-2 text-sm">
            <summary className="min-h-11 cursor-pointer py-2.5 font-medium text-brand">
              {STORE_VI.list}
            </summary>
            <p className="font-mono text-xs leading-relaxed break-words">
              {run.store.map((r) => r.id).join(", ")}
            </p>
          </details>
        )}
      </dd>
    </div>
  );
}
