import { useId, useMemo, useState, type ReactElement } from "react";

import { PageFrame } from "~/components/PageFrame";
import { buttonClass } from "~/components/ui/button";
import type { SimulationLevel } from "~/features/workbench/api";
import { BACK_TO_LEVELS, VIZ_STAMP } from "~/features/workbench/copy";

import { STARTER, type Pipeline, type StationKind } from "./config";
import { RECORDS } from "./content";
import { Conveyor } from "./Conveyor";
import { CONVEYOR_VI, NPC_VI, PAGE_VI, PROBE_VI, RUN_VI } from "./copy";
import { runTwice, type RunResult } from "./pipeline";
import { Probe } from "./Probe";
import { QuarantineBin } from "./QuarantineBin";
import type { Reason } from "./stations";
import { StorePanel } from "./StorePanel";

/** How many runs the learner has pressed since the last edit: none, the first, or both. */
export type Runs = 0 | 1 | 2;

/** The station whose drops carry each reason. */
const STATION_OF: Readonly<Record<Reason, StationKind>> = {
  expired: "drop_expired",
  invalid: "validity",
  missing: "required_fields",
  short: "min_words",
  duplicate: "dedupe",
  pii: "pii",
};

/** Records each station dropped in `run`. */
export function droppedBy(run: RunResult): Partial<Record<StationKind, number>> {
  const out: Partial<Record<StationKind, number>> = {};
  for (const q of run.quarantine) {
    const kind = STATION_OF[q.reason];
    out[kind] = (out[kind] ?? 0) + 1;
  }
  return out;
}

/** A fresh copy of the starter, so no edit can reach the catalogue's object. */
const starter = (): Pipeline => ({
  ...STARTER,
  order: STARTER.order.map((s) => ({ ...s, ...(s.fields ? { fields: [...s.fields] } : {}) })),
});

/**
 * Thư viện · Cổng nạp liệu (intake-gate.md; library-intake design §3), the level route's lazy
 * chunk for `library-intake`. The whole level runs in the browser, so it opens while the API
 * sleeps.
 *
 * Top to bottom: the title with its "Mô phỏng" stamp, the story of the three complaints with the
 * apprentice's and the librarian's lines, then (beside each other from `xl`) the conveyor with
 * Công tắc ghi, and the run: "Chạy dây chuyền", the store after run 1 and run 2, and Thùng cách
 * ly. Below, "Chiếu câu mẫu" lights the 3 visible cases on the store on show.
 *
 * "Chạy dây chuyền" runs once from an empty store; pressed again it is the next day's cron run on
 * what the first left; a third press starts over. Both runs are computed with the pipeline (pure,
 * 30 records), and the button only decides how many are on show. Any edit empties the store.
 */
export default function IntakePage({ level }: { level: SimulationLevel }): ReactElement {
  const [pipeline, setPipeline] = useState<Pipeline>(starter);
  const [runs, setRuns] = useState<Runs>(0);
  /** An edit emptied a store the learner had run: say why it is gone. */
  const [reset, setReset] = useState(false);
  const twice = useMemo(() => runTwice(pipeline, RECORDS), [pipeline]);
  const ids = useId();

  const change = (next: Pipeline) => {
    setPipeline(next);
    if (runs > 0) setReset(true);
    setRuns(0);
  };
  const run = () => {
    setReset(false);
    setRuns((n) => (n === 1 ? 2 : 1));
  };

  const shown: RunResult | null = runs === 2 ? twice.second : runs === 1 ? twice.first : null;

  return (
    <PageFrame back={`/play/${level.zoneId}`} backLabel={BACK_TO_LEVELS} width="6xl">
      <div data-intake-page="">
        <div className="max-w-prose">
          <div aria-hidden="true" className="h-[5px] w-12 bg-brand" />
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{level.title}</h1>
            <span
              data-intake-stamp=""
              className="inline-flex items-center rounded-sm bg-brand-tint px-2 py-0.5 text-xs font-semibold text-ink"
            >
              {VIZ_STAMP.simulation}
            </span>
          </div>
          <p className="mt-3 text-lg text-fg-muted">{level.brief}</p>
          <p className="mt-2 text-sm text-fg-muted">{PAGE_VI.stampNote}</p>

          <section
            aria-labelledby={`${ids}-scene`}
            data-intake-scene=""
            className="mt-6 rounded-md border border-line bg-surface p-4"
          >
            <h2 id={`${ids}-scene`} className="text-sm font-semibold">
              {PAGE_VI.sceneHeading}
            </h2>
            <p className="mt-2 text-sm">{PAGE_VI.story}</p>
            <ol data-intake-complaints="" className="mt-2 list-decimal space-y-1 pl-5 text-sm">
              {PAGE_VI.complaints.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ol>
            <Line who={NPC_VI.apprentice} line={PAGE_VI.apprenticeLine} speaker="apprentice" />
            <Line who={NPC_VI.librarian} line={PAGE_VI.librarianLine} speaker="librarian" />
          </section>
        </div>

        <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section aria-labelledby={`${ids}-conveyor`} className="min-w-0">
            <h2 id={`${ids}-conveyor`} className="text-lg font-semibold">
              {CONVEYOR_VI.heading}
            </h2>
            <p className="mt-1 max-w-prose text-sm text-fg-muted">{CONVEYOR_VI.lede}</p>
            <div className="mt-4">
              <Conveyor
                pipeline={pipeline}
                dropped={shown ? droppedBy(shown) : null}
                onChange={change}
              />
            </div>
          </section>

          <section aria-labelledby={`${ids}-run`} className="min-w-0">
            <h2 id={`${ids}-run`} className="text-lg font-semibold">
              {RUN_VI.heading}
            </h2>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                type="button"
                data-intake-run=""
                aria-describedby={`${ids}-next`}
                onClick={run}
                className={buttonClass("primary", "motion-reduce:transition-none")}
              >
                {RUN_VI.button}
              </button>
              <p id={`${ids}-next`} data-intake-next="" className="text-sm text-fg-muted">
                {RUN_VI.next[runs]}
              </p>
            </div>
            <p role="status" data-intake-run-status="" className="sr-only">
              {shown ? RUN_VI.done(runs, shown.store.length, shown.quarantine.length) : ""}
            </p>
            {shown ? (
              <div data-intake-runs="" className="mt-6 space-y-8">
                <StorePanel
                  first={twice.first}
                  second={runs === 2 ? twice.second : null}
                  upsert={pipeline.upsert}
                />
                <QuarantineBin run={runs} quarantine={shown.quarantine} />
              </div>
            ) : (
              <p data-intake-not-run="" className="mt-6 text-sm text-fg-muted">
                {reset ? RUN_VI.reset : RUN_VI.notRun}
              </p>
            )}
          </section>
        </div>

        <section aria-labelledby={`${ids}-probe`} className="mt-10">
          <h2 id={`${ids}-probe`} className="text-lg font-semibold">
            {PROBE_VI.heading}
          </h2>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">{PROBE_VI.lede}</p>
          <div className="mt-3">
            <Probe store={shown ? shown.store : null} run={runs} />
          </div>
        </section>

        {/* Plan Task 4 goes here: Chấm sao with the librarian's diagnosis, the lineage, the hint
            ladder with the variant lot, and Lật mặt sau. */}
      </div>
    </PageFrame>
  );
}

/** One NPC's line, credited by name and role as the Library's pages do. */
function Line({
  who,
  line,
  speaker,
}: {
  who: { name: string; role: string };
  line: string;
  speaker: keyof typeof NPC_VI;
}): ReactElement {
  return (
    <figure className="mt-3 text-sm">
      <figcaption>
        <span className="font-bold">{who.name}</span>
        <span className="text-fg-muted">, {who.role.toLocaleLowerCase("vi")}</span>
      </figcaption>
      <blockquote data-intake-npc-line={speaker} className="mt-1">
        {line}
      </blockquote>
    </figure>
  );
}
