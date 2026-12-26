import { useId, useMemo, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";
import type { SimulationLevel } from "~/features/workbench/api";

import { Flip } from "../ops/Flip";
import { SimAfter, SimGrading, type GradeWords } from "../ops/SimGrading";
import { SimPage, SimSection, Speaker } from "../ops/SimPage";
import { useSim } from "../ops/useSim";
import { Backside } from "./Backside";
import { STARTER, type Pipeline, type StationKind } from "./config";
import { RECORDS } from "./content";
import { Conveyor } from "./Conveyor";
import {
  CONVEYOR_VI,
  evidence,
  GRADE_VI,
  ladderCopy,
  LINEAGE_VI,
  NPC_VI,
  PAGE_VI,
  PROBE_VI,
  RUN_VI,
  VARIANT_VI,
} from "./copy";
import { gradeIntake, hintCase, pipelineFromKey, type IntakeView } from "./graded";
import { Lineage } from "./Lineage";
import { evaluateLot } from "./lot";
import { runTwice, type RunResult } from "./pipeline";
import { Probe } from "./Probe";
import { QuarantineBin } from "./QuarantineBin";
import type { Reason } from "./stations";
import { useIntakeRecord } from "./storage";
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

export const words = ({ totals, diagnosis, lineage, praise, on }: IntakeView): GradeWords => ({
  evidence: (star) => evidence(totals, star),
  win: GRADE_VI.win(praise),
  quiet: GRADE_VI.quiet(lineage.length > 0),
  sampleOnly: [],
  diagnosis,
  more: (
    <Flip words={LINEAGE_VI} data-intake-lineage-toggle="">
      <Lineage rows={lineage} on={on} />
    </Flip>
  ),
});

/**
 * Thư viện · Cổng nạp liệu (intake-gate.md; library-intake design §3), the level route's lazy
 * chunk for `library-intake`. The whole level runs in the browser, so it opens while the API
 * sleeps.
 *
 * "Chạy dây chuyền" runs once from an empty store; pressed again it is the next day's cron run on
 * what the first left; a third press starts over. Both runs are computed with the pipeline (pure,
 * 30 records), and the button only decides how many are on show. Any edit empties the store.
 *
 * Chấm sao grades the same two runs on the 10 cases, totals only (`useSim`), with the librarian's
 * diagnosis and the lineage of the failed cases. A run or a light is a look for the hint ladder,
 * whose variant is another lot.
 */
export default function IntakePage({ level }: { level: SimulationLevel }): ReactElement {
  const [pipeline, setPipeline] = useState<Pipeline>(starter);
  const [runs, setRuns] = useState<Runs>(0);
  /** An edit emptied a store the learner had run: say why it is gone. */
  const [reset, setReset] = useState(false);
  /** Bumped by every run press and every edit: the light is a snapshot of one of them. */
  const [serial, setSerial] = useState(0);
  const twice = useMemo(() => runTwice(pipeline, RECORDS), [pipeline]);
  /** Chấm sao of the pipeline on the conveyor: pure, so it follows every edit. */
  const current = useMemo(() => gradeIntake(pipeline, twice), [pipeline, twice]);
  const nextId = useId();

  const sim = useSim(level, useIntakeRecord(), {
    grade: () => current,
    variant: () => {
      const { matches, rows, okCount } = evaluateLot(pipeline, twice.second.store);
      return { passed: matches, evidence: VARIANT_VI.evidence(rows, okCount) };
    },
  });
  const change = (next: Pipeline) => {
    setPipeline(next);
    if (runs > 0) setReset(true);
    setRuns(0);
    setSerial((k) => k + 1);
    sim.clearVariant();
  };
  // Scenario §8: a run (which opens the bin) or a light is a look for the hint ladder.
  const run = () => {
    setReset(false);
    setRuns((n) => (n === 1 ? 2 : 1));
    setSerial((k) => k + 1);
    sim.look();
  };

  // Hint 1 reads the last graded pipeline, as the record keeps it (its key is canonical, so the
  // pipeline read back grades the same): never the conveyor's live state, which may not be graded
  // yet, nor another visit's star.
  const lastKey = sim.record.grades.at(-1)?.configKey;
  const hint1 = useMemo(() => {
    const p = lastKey === undefined ? null : pipelineFromKey(lastKey);
    return p ? hintCase(gradeIntake(p)) : undefined;
  }, [lastKey]);

  const shown: RunResult | null = runs === 2 ? twice.second : runs === 1 ? twice.first : null;

  return (
    <SimPage
      level={level}
      copy={PAGE_VI}
      goals={GRADE_VI.rules}
      scene={
        <>
          <ol data-intake-complaints="" className="list-decimal space-y-1 pl-5">
            {PAGE_VI.complaints.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
          <Speaker id="apprentice" {...NPC_VI.apprentice} line={PAGE_VI.apprenticeLine} />
          <Speaker id="librarian" {...NPC_VI.librarian} line={PAGE_VI.librarianLine} />
        </>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <SimSection title={CONVEYOR_VI.heading} lede={CONVEYOR_VI.lede}>
          <div className="mt-4">
            <Conveyor
              pipeline={pipeline}
              dropped={shown ? droppedBy(shown) : null}
              onChange={change}
            />
          </div>
        </SimSection>

        <SimSection title={RUN_VI.heading}>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              data-intake-run=""
              aria-describedby={nextId}
              onClick={run}
              className={buttonClass("primary", "motion-reduce:transition-none")}
            >
              {RUN_VI.button}
            </button>
            <p id={nextId} data-intake-next="" className="text-sm text-fg-muted">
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
        </SimSection>
      </div>

      <SimSection title={PROBE_VI.heading} lede={PROBE_VI.lede}>
        <div className="mt-3">
          <Probe store={shown ? shown.store : null} run={runs} serial={serial} onLight={sim.look} />
        </div>
      </SimSection>

      <SimGrading sim={sim} copy={GRADE_VI} now={current.key} words={words} />
      <SimAfter
        sim={sim}
        hints={ladderCopy(hint1)}
        variant={VARIANT_VI}
        starLabel={() => VARIANT_VI.label}
      >
        <Backside />
      </SimAfter>
    </SimPage>
  );
}
