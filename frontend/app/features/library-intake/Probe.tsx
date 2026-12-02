import { useId, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";
import { VIZ_STAMP } from "~/features/workbench/copy";

import { CASES, type Case } from "./content";
import { cosineVi, PROBE_VI, readable } from "./copy";
import type { StoredRecord } from "./pipeline";
import { top3 } from "./retrieve";

type Visible = Case & { readonly question: string };

/**
 * The cases the probe may light: the 3 visible ones (scenario §6). Hidden and trap cases carry no
 * question text in the client, and the probe never names them either.
 */
export const VISIBLE_CASES: readonly Visible[] = CASES.filter(
  (c): c is Visible => c.kind === "visible" && typeof c.question === "string",
);

/**
 * "Chiếu câu mẫu" (scenario §5; design §3.2): each visible case's top 3 on the store on show,
 * with rank, id, title and cosine, under the stamp "Tính sẵn từ chỉ mục". Never which record is
 * the answer (X11): `answer_id` is not read here.
 *
 * The light is a snapshot of one run: every press of "Chạy dây chuyền" and every edit gives the
 * page a new `serial`, and the results go until the learner lights it again, even when a later
 * press shows the very store that was lit before (run 1, 2, then 1 again).
 */
export function Probe({
  store,
  run,
  serial,
  onLight,
}: {
  /** The store after the run on show, or null before a run. */
  store: readonly StoredRecord[] | null;
  run: number;
  /** Which run press (or edit) the store on show comes from. */
  serial: number;
  /** A press of the light: a look for the hint ladder. */
  onLight?: () => void;
}): ReactElement {
  const id = useId();
  const [lit, setLit] = useState<number | null>(null);
  const shown = store !== null && lit === serial;
  return (
    <div data-intake-probe="">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          data-intake-probe-button=""
          disabled={store === null}
          aria-describedby={store === null ? `${id}-need` : undefined}
          onClick={() => {
            setLit(serial);
            onLight?.();
          }}
          className={buttonClass("secondary", "motion-reduce:transition-none")}
        >
          {PROBE_VI.button}
        </button>
        {store === null && (
          <p id={`${id}-need`} className="text-sm text-fg-muted">
            {PROBE_VI.needRun}
          </p>
        )}
      </div>
      <p role="status" className="sr-only">
        {shown ? PROBE_VI.against(run) : ""}
      </p>
      {shown && (
        <div data-intake-probe-results="" className="mt-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span
              data-intake-index-stamp=""
              className="inline-flex items-center rounded-sm bg-brand-tint px-2 py-0.5 text-xs font-semibold text-ink"
            >
              {VIZ_STAMP.index}
            </span>
            <p className="text-sm text-fg-muted">{PROBE_VI.against(run)}</p>
          </div>
          <div className="mt-3 grid gap-4 lg:grid-cols-3">
            {VISIBLE_CASES.map((c, i) => (
              <ProbeCase key={c.id} n={i + 1} question={c.question} id={c.id} store={store} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ProbeCase({
  n,
  id,
  question,
  store,
}: {
  n: number;
  id: string;
  question: string;
  store: readonly StoredRecord[];
}): ReactElement {
  const headingId = useId();
  const hits = top3(id, store);
  return (
    <section
      aria-labelledby={headingId}
      data-intake-probe-case={n}
      className="min-w-0 rounded-md border border-line bg-surface p-4"
    >
      <h3 id={headingId} className="text-sm font-semibold">
        {PROBE_VI.question(n)}
      </h3>
      <p className="mt-1 text-sm">{question}</p>
      {hits.length === 0 ? (
        <p className="mt-3 text-sm text-fg-muted">{PROBE_VI.none}</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {hits.map((hit, rank) => (
            <li
              key={hit.id}
              data-intake-hit={hit.id}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-3 border-t border-line pt-2 text-sm"
            >
              <span className="text-xs font-semibold text-fg-muted">{PROBE_VI.rank(rank + 1)}</span>
              <span className="min-w-0">
                <span className="font-mono font-semibold">{hit.id}</span>
                <span className="block break-words text-fg-muted">
                  {readable(store[hit.index]?.tieu_de ?? "")}
                </span>
              </span>
              <span data-intake-cos="" className="font-semibold tabular-nums">
                <span className="sr-only">{PROBE_VI.cosine} </span>
                {cosineVi(hit.cos)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
