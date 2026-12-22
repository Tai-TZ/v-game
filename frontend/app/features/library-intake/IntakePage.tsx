import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from "react";

import { PageFrame } from "~/components/PageFrame";
import { buttonClass } from "~/components/ui/button";
import { recordStars } from "~/features/progress/progress";
import type { SimulationLevel } from "~/features/workbench/api";
import { BACK_TO_LEVELS, VIZ_STAMP } from "~/features/workbench/copy";

import { HintLadder } from "../ops/HintLadder";
import { addGrade, gradedBefore, look, openHint, variantRan } from "../ops/ladder";
import { Backside } from "./Backside";
import { STARTER, type Pipeline, type StationKind } from "./config";
import { RECORDS } from "./content";
import { Conveyor } from "./Conveyor";
import {
  BACKSIDE_VI,
  CONVEYOR_VI,
  GRADE_VI,
  ladderCopy,
  NPC_VI,
  PAGE_VI,
  PROBE_VI,
  RUN_VI,
  VARIANT_VI,
} from "./copy";
import { gradeIntake, hintCase, pipelineFromKey, type IntakeView } from "./graded";
import { IntakeGrade } from "./IntakeGrade";
import { evaluateLot, type LotResult } from "./lot";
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

interface Graded {
  view: IntakeView;
  repeat: boolean;
  /** Counts the clicks, so re-grading the same pipeline still moves focus to the result. */
  n: number;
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
 *
 * Then Chấm sao: the same two runs from an empty store, the 10 cases graded, totals only, with the
 * librarian's diagnosis and the lineage of the failed cases; the hint ladder with the variant lot
 * after hint 3 (a run or a light is a look); and Lật mặt sau. Stars go to `recordStars` (best
 * kept) and the ladder to `vg.intake.v1.library-intake`; the projector writes neither, reads no
 * learner storage, and still grades in memory.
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
  const { record, commit, quiet } = useIntakeRecord();
  const [graded, setGraded] = useState<Graded | null>(null);
  const [lot, setLot] = useState<LotResult | null>(null);
  const [backOpen, setBackOpen] = useState(false);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const ids = useId();
  const backId = `${ids}-back`;

  const change = (next: Pipeline) => {
    setPipeline(next);
    if (runs > 0) setReset(true);
    setRuns(0);
    setSerial((k) => k + 1);
    setLot(null); // the lot's result was the previous pipeline's
  };
  // Scenario §8: a run (which opens the bin) or a light is a look for the hint ladder.
  const run = () => {
    setReset(false);
    setRuns((n) => (n === 1 ? 2 : 1));
    setSerial((k) => k + 1);
    commit(look);
  };

  const grade = () => {
    const view = current;
    const { s1, s2, s3, stars } = view.grade;
    let repeat = false;
    commit((now) => {
      repeat = gradedBefore(now, view.key);
      return addGrade(now, { configKey: view.key, s1, s2, s3, at: Date.now() });
    });
    if (!quiet) {
      try {
        recordStars(level.zoneId, level.id, stars); // keeps the best; validates the ids
      } catch (error) {
        console.warn("Không lưu được số sao của màn.", error);
      }
    }
    setGraded((last) => ({ view, repeat, n: (last?.n ?? 0) + 1 }));
  };
  const gradeCount = graded?.n ?? 0;
  useEffect(() => {
    if (gradeCount > 0) resultRef.current?.focus();
  }, [gradeCount]);

  // Hint 1 reads the last graded pipeline, as the record keeps it (its key is canonical, so the
  // pipeline read back grades the same): never the conveyor's live state, which may not be graded
  // yet, nor another visit's star.
  const lastKey = record.grades.at(-1)?.configKey;
  const hint1 = useMemo(() => {
    const p = lastKey === undefined ? null : pipelineFromKey(lastKey);
    return p ? hintCase(gradeIntake(p)) : undefined;
  }, [lastKey]);

  const runLot = () => {
    if (!record.variant) return;
    const result = evaluateLot(pipeline, twice.second.store);
    setLot(result);
    commit((now) => variantRan(now, result.matches));
  };

  const shown: RunResult | null = runs === 2 ? twice.second : runs === 1 ? twice.first : null;

  return (
    <PageFrame back={`/play/${level.zoneId}`} backLabel={BACK_TO_LEVELS} width="6xl">
      <div data-intake-page="">
        <div className="max-w-prose">
          <div aria-hidden="true" className="h-[5px] w-12 bg-brand" />
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl sm:leading-tight">
              {level.title}
            </h1>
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
            <Probe
              store={shown ? shown.store : null}
              run={runs}
              serial={serial}
              onLight={() => commit(look)}
            />
          </div>
        </section>

        <section aria-labelledby={`${ids}-grade`} className="mt-10">
          <h2 id={`${ids}-grade`} className="text-lg font-semibold">
            {GRADE_VI.heading}
          </h2>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">{GRADE_VI.lede}</p>
          <button
            type="button"
            data-intake-grade-button=""
            onClick={grade}
            className={buttonClass("primary", "mt-3 motion-reduce:transition-none")}
          >
            {GRADE_VI.button}
          </button>
          {graded && (
            <IntakeGrade
              view={graded.view}
              repeat={graded.repeat}
              stale={graded.view.key !== current.key}
              quiet={quiet}
              headingRef={resultRef}
            />
          )}
        </section>

        {record.grades.length > 0 && (
          <>
            <HintLadder
              record={record}
              copy={ladderCopy(hint1)}
              variantCopy={VARIANT_VI}
              starLabel={() => VARIANT_VI.label}
              variantRun={
                lot && record.variant
                  ? {
                      star: record.variant.star,
                      passed: lot.matches,
                      evidence: VARIANT_VI.evidence(lot.rows, lot.okCount),
                    }
                  : null
              }
              onOpen={() => commit(openHint)}
              onVariant={runLot}
            />
            <div className="mt-10">
              <button
                type="button"
                data-intake-backside-toggle=""
                aria-expanded={backOpen}
                aria-controls={backId}
                onClick={() => setBackOpen((open) => !open)}
                className={buttonClass("secondary", "motion-reduce:transition-none")}
              >
                {backOpen ? BACKSIDE_VI.close : BACKSIDE_VI.open}
              </button>
              <div id={backId} hidden={!backOpen}>
                <Backside id={`${backId}-side`} />
              </div>
            </div>
          </>
        )}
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
