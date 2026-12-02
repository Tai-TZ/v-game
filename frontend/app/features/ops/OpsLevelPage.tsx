import { useEffect, useId, useRef, useState, type ReactElement } from "react";

import { PageFrame } from "~/components/PageFrame";
import { buttonClass } from "~/components/ui/button";
import { recordStars } from "~/features/progress/progress";
import { useProjector } from "~/features/projector/projector";
import type { SimulationLevel } from "~/features/workbench/api";
import { BACK_TO_LEVELS, VIZ_STAMP } from "~/features/workbench/copy";

import { Backside } from "./Backside";
import { Board } from "./Board";
import { SAMPLE_SEED, STARTER } from "./config";
import { BACKSIDE_VI, CARDS_VI, GRADE_VI, PAGE_VI, percent, seconds } from "./copy";
import { GradePanel } from "./GradePanel";
import { Hints } from "./Hints";
import { configOf, knobsOf, sameConfig, type KnobState } from "./knobState";
import { Knobs } from "./Knobs";
import {
  addGrade,
  configKey,
  emptyRecord,
  gradedBefore,
  look,
  openHint,
  variantRan,
  type OpsRecord,
} from "./ladder";
import { gradeNights, runVariant, type NightsGrade, type VariantRun } from "./nights";
import { Overlay } from "./Overlay";
import { simulate, type SimResult } from "./simulate";
import { StatCards } from "./StatCards";
import { readOps, saveOps } from "./storage";

interface Play {
  knobs: KnobState;
  result: SimResult;
  /** The run before the last knob change: the ghost on the overlay and the cards. */
  previous: SimResult | null;
}

const opening = (): Play => ({
  knobs: knobsOf(STARTER),
  result: simulate(STARTER, SAMPLE_SEED),
  previous: null,
});

/** A knob change re-runs the sample seed at once (0 calls); one that changes nothing does not. */
export function nextPlay(play: Play, knobs: KnobState): Play {
  const config = configOf(knobs);
  if (sameConfig(config, configOf(play.knobs))) return { ...play, knobs };
  return { knobs, result: simulate(config, SAMPLE_SEED), previous: play.result };
}

/**
 * The level's record (`ladder.ts`): from this browser's storage, and saved on every change, except
 * on the projector (`?chieu=1`), where it lives in memory only. A page that opened on the
 * projector stays quiet even if the mode is left: its record is the room's demo.
 */
function useOpsRecord(levelId: string) {
  const projector = useProjector().on;
  const [startedQuiet] = useState(projector);
  const quiet = projector || startedQuiet;
  const [record, setRecord] = useState<OpsRecord>(() => (quiet ? emptyRecord() : readOps(levelId)));
  // The latest record, so an update never builds on a stale render's copy (two changes in one
  // tick); saving stays in the event, out of React's (possibly repeated) state updater.
  const latest = useRef(record);
  const commit = (update: (current: OpsRecord) => OpsRecord) => {
    const next = update(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setRecord(next);
    if (!quiet) saveOps(levelId, next);
  };
  return { record, commit, quiet };
}

interface Graded {
  view: NightsGrade;
  repeat: boolean;
  /** Counts the clicks, so re-grading the same config still moves focus to the result. */
  n: number;
}

/**
 * Trạm vận hành · Giờ cao điểm (rush-hour.md), a lazy chunk of `/play/:zoneId/:levelId`. The
 * whole level runs in the browser, so it opens while the API sleeps.
 *
 * Top to bottom: the title with its "Mô phỏng" stamp, the story with anh Tùng's line, the
 * knobs, the stat cards, the board (the per-minute table, and the d3 overlay beside it from `lg`,
 * below `lg` behind "Xem biểu đồ"), then the grade on the hidden seeds with anh Tùng's
 * diagnosis, the hint ladder with the variant night, and Lật mặt sau.
 *
 * Stars go to `recordStars` (best kept) and the ladder to `vg.ops.v1.<level>`; the projector
 * writes neither and still grades in memory for a class demo.
 */
export default function OpsLevelPage({ level }: { level: SimulationLevel }): ReactElement {
  const [play, setPlay] = useState(opening);
  const [chartOpen, setChartOpen] = useState(false);
  const { record, commit, quiet } = useOpsRecord(level.id);
  const [graded, setGraded] = useState<Graded | null>(null);
  const [variant, setVariant] = useState<VariantRun | null>(null);
  const [backOpen, setBackOpen] = useState(false);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const chartId = useId();
  const backId = useId();
  const { stats } = play.result;
  const config = configOf(play.knobs);

  const change = (knobs: KnobState) => {
    // A change the simulation can see re-runs the sample seed: a look for the hint ladder.
    const rerun = !sameConfig(configOf(knobs), config);
    setPlay((p) => nextPlay(p, knobs));
    if (rerun) commit(look);
  };

  const grade = () => {
    const view = gradeNights(config, play.result);
    const { s1, s2, s3, stars } = view.grade;
    let repeat = false;
    commit((current) => {
      repeat = gradedBefore(current, view.key);
      return addGrade(current, { configKey: view.key, s1, s2, s3, at: Date.now() });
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
  const n = graded?.n ?? 0;
  useEffect(() => {
    if (n > 0) resultRef.current?.focus();
  }, [n]);

  const runVariantNight = () => {
    if (!record.variant) return;
    const run = runVariant(config, record.variant.star);
    setVariant(run);
    commit((current) => variantRan(current, run.passed));
  };

  return (
    <PageFrame back={`/play/${level.zoneId}`} backLabel={BACK_TO_LEVELS} width="6xl">
      <div data-ops-page="">
        <div className="max-w-prose">
          <div aria-hidden="true" className="h-[5px] w-12 bg-brand" />
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{level.title}</h1>
            <span
              data-ops-stamp=""
              className="inline-flex items-center rounded-sm bg-brand-tint px-2 py-0.5 text-xs font-semibold text-ink"
            >
              {VIZ_STAMP.simulation}
            </span>
          </div>
          <p className="mt-3 text-lg text-fg-muted">{level.brief}</p>
          <p className="mt-2 text-sm text-fg-muted">{PAGE_VI.stampNote}</p>

          <section
            aria-labelledby={`${chartId}-scene`}
            data-ops-scene=""
            className="mt-6 rounded-md border border-line bg-surface p-4"
          >
            <h2 id={`${chartId}-scene`} className="text-sm font-semibold">
              {PAGE_VI.sceneHeading}
            </h2>
            <p className="mt-2 text-sm">{PAGE_VI.story}</p>
            <p className="mt-2 rounded-sm bg-subtle px-3 py-2 font-mono text-sm">
              {PAGE_VI.screen}
            </p>
            <figure className="mt-3 text-sm">
              <figcaption>
                <span className="font-bold">{PAGE_VI.npc.name}</span>{" "}
                <span className="text-fg-muted">· {PAGE_VI.npc.role}</span>
              </figcaption>
              <blockquote data-ops-npc-line="" className="mt-1">
                {PAGE_VI.tung}
              </blockquote>
            </figure>
          </section>
        </div>

        <section aria-labelledby={`${chartId}-knobs`} className="mt-10">
          <h2 id={`${chartId}-knobs`} className="text-lg font-semibold">
            {PAGE_VI.knobsHeading}
          </h2>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">{PAGE_VI.knobsLede}</p>
          <Knobs value={play.knobs} onChange={change} />
        </section>

        <section aria-labelledby={`${chartId}-stats`} className="mt-10">
          <h2 id={`${chartId}-stats`} className="text-lg font-semibold">
            {PAGE_VI.statsHeading}
          </h2>
          <StatCards result={play.result} previous={play.previous} />
          {/* One short sentence per re-run, for a reader who cannot see the cards change. */}
          <p role="status" className="sr-only">
            {play.previous
              ? CARDS_VI.live(
                  percent(stats.answeredIn20Pct),
                  seconds(stats.p95),
                  stats.providerCalls,
                )
              : ""}
          </p>
        </section>

        <section aria-labelledby={`${chartId}-board`} className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id={`${chartId}-board`} className="text-lg font-semibold">
              {PAGE_VI.boardHeading}
            </h2>
            <button
              type="button"
              data-ops-chart-toggle=""
              aria-expanded={chartOpen}
              aria-controls={chartId}
              onClick={() => setChartOpen((open) => !open)}
              className={buttonClass("secondary", "motion-reduce:transition-none lg:hidden")}
            >
              {chartOpen ? PAGE_VI.hideChart : PAGE_VI.showChart}
            </button>
          </div>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
            <Board result={play.result} mark={record.hintsOpened >= 2} />
            {/* The overlay is the extra (spec §4 decision 9): always shown from `lg`, under the
                table until `xl` and beside it from there (beside it at `lg`, its labels shrank
                to about 8 px), and below `lg` only on request. Mounted either way, so the
                toggle is instant. */}
            <div id={chartId} className={chartOpen ? "block" : "hidden lg:block"}>
              <Overlay result={play.result} previous={play.previous} />
            </div>
          </div>
        </section>

        <section aria-labelledby={`${chartId}-grade`} className="mt-10">
          <h2 id={`${chartId}-grade`} className="text-lg font-semibold">
            {GRADE_VI.heading}
          </h2>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">{GRADE_VI.lede}</p>
          <button
            type="button"
            data-ops-grade-button=""
            onClick={grade}
            className={buttonClass("primary", "mt-3 motion-reduce:transition-none")}
          >
            {GRADE_VI.button}
          </button>
          {graded && (
            <GradePanel
              view={graded.view}
              repeat={graded.repeat}
              stale={graded.view.key !== configKey(config)}
              quiet={quiet}
              headingRef={resultRef}
            />
          )}
        </section>

        {record.grades.length > 0 && (
          <>
            <Hints
              record={record}
              variantRun={variant}
              onOpen={() => commit(openHint)}
              onVariant={runVariantNight}
            />
            <div className="mt-10">
              <button
                type="button"
                data-ops-backside-toggle=""
                aria-expanded={backOpen}
                aria-controls={backId}
                onClick={() => setBackOpen((open) => !open)}
                className={buttonClass("secondary", "motion-reduce:transition-none")}
              >
                {backOpen ? BACKSIDE_VI.close : BACKSIDE_VI.open}
              </button>
              <div id={backId} hidden={!backOpen}>
                <Backside id={`${backId}-side`} config={config} />
              </div>
            </div>
          </>
        )}
      </div>
    </PageFrame>
  );
}
