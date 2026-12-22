import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from "react";

import { PageFrame } from "~/components/PageFrame";
import { buttonClass } from "~/components/ui/button";
import { recordStars } from "~/features/progress/progress";
import type { SimulationLevel } from "~/features/workbench/api";
import { BACK_TO_LEVELS, VIZ_STAMP } from "~/features/workbench/copy";

import { HintLadder } from "../HintLadder";
import { addGrade, gradedBefore, look, openHint, variantRan } from "../ladder";
import { useOpsRecord } from "../record";
import { Backside } from "./Backside";
import { SAMPLE_SEED, STARTER, type Rule } from "./config";
import { ControlGrade, evidence } from "./ControlGrade";
import {
  gradeNights,
  ruleSetKey,
  runVariant,
  type ControlGrade as GradeView,
  type ControlVariantRun,
} from "./controlNights";
import {
  bucketLabel,
  CONTROL_BACKSIDE_VI,
  CONTROL_GRADE_VI,
  CONTROL_HINTS_VI,
  CONTROL_PAGE_VI,
  CONTROL_VARIANT_VI,
  INCIDENTS_VI,
  ruleText,
  SUMMARY_TIMES,
  SUMMARY_VI,
} from "./copy";
import { DayTable } from "./DayTable";
import { scoreNight, type NightScore } from "./grade";
import { RuleBuilder } from "./RuleBuilder";
import { evaluate, type Evaluation } from "./rules";
import { dayRows } from "./stripGeometry";
import { Strips } from "./Strips";
import { telemetry, type Series } from "./telemetry";

export interface Play {
  rules: Rule[];
  evaluation: Evaluation;
  /**
   * The sample night's score. Never shown before a grade (it would point at the incidents);
   * computed with every edit for the grade panel and the diagnosis (Task 4).
   */
  night: NightScore;
}

/** One replay of the sample: only the rules are evaluated again; the series is cached. */
export function playOf(series: Series, rules: Rule[]): Play {
  const evaluation = evaluate(series, rules);
  return { rules, evaluation, night: scoreNight(series, evaluation.episodes) };
}

interface Graded {
  view: GradeView;
  repeat: boolean;
  /** Counts the clicks, so re-grading the same set still moves focus to the result. */
  n: number;
}

/** Hint 2 (§6): the table marks the two columns no 5xx alarm speaks for. */
const HINT2_COLUMNS = ["tu_choi", "so_chuoi"] as const;

/**
 * Trạm vận hành · Phòng điều khiển (control-room.md), a lazy chunk of `/play/:zoneId/:levelId`.
 * The whole level runs in the browser, so it opens while the API sleeps.
 *
 * Top to bottom: the title with its "Mô phỏng" stamp, the story with the operator's line, the
 * rule builder, the live result on the sample, the 14-day table with the d3 strips (beside it from
 * `xl`, below `xl` behind "Xem biểu đồ"), then the grade on the hidden nights with the operator's
 * reading of the sample, the hint ladder with the variant night, and Lật mặt sau.
 *
 * The sample's incidents are drawn (and listed for the table) only once the learner has graded:
 * finding them is part of the task (spec §6). Stars go to `recordStars` (best kept) and the ladder
 * to `vg.ops.v1.ops-control-room`; the projector writes neither and still grades in memory.
 */
export default function ControlRoomPage({ level }: { level: SimulationLevel }): ReactElement {
  // The sample night: generated once (telemetry caches it), read-only.
  const series = useMemo(() => telemetry(SAMPLE_SEED), []);
  const [play, setPlay] = useState<Play>(() => playOf(series, [...STARTER]));
  const [edited, setEdited] = useState(false);
  const [chartOpen, setChartOpen] = useState(false);
  const { record, commit, quiet } = useOpsRecord(level.id);
  const [graded, setGraded] = useState<Graded | null>(null);
  const [variant, setVariant] = useState<ControlVariantRun | null>(null);
  const [backOpen, setBackOpen] = useState(false);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const ids = useId();
  const chartId = `${ids}-chart`;
  const backId = `${ids}-back`;
  const rows = useMemo(
    () => dayRows(series, play.evaluation.episodes),
    [series, play.evaluation.episodes],
  );
  const key = ruleSetKey(play.rules);
  // After the first grade (this one, or one this browser kept): the sample's bands only. The
  // strips never draw a hidden night's, whatever they are asked (stripGeometry).
  const showIncidents = record.grades.length > 0;

  const change = (rules: Rule[]) => {
    // A set the replay can tell apart re-runs the sample: a look for the hint ladder.
    const rerun = ruleSetKey(rules) !== key;
    setPlay(playOf(series, rules));
    setEdited(true);
    if (rerun) commit(look);
  };
  const count = play.evaluation.episodes.length;

  const grade = () => {
    const view = gradeNights(play.rules, series, play.night);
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
    const run = runVariant(play.rules, record.variant.star);
    setVariant(run);
    commit((current) => variantRan(current, run.passed));
  };

  return (
    <PageFrame back={`/play/${level.zoneId}`} backLabel={BACK_TO_LEVELS} width="6xl">
      <div data-ops-control-page="">
        <div className="max-w-prose">
          <div aria-hidden="true" className="h-[5px] w-12 bg-brand" />
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl sm:leading-tight">
              {level.title}
            </h1>
            <span
              data-cr-stamp=""
              className="inline-flex items-center rounded-sm bg-brand-tint px-2 py-0.5 text-xs font-semibold text-ink"
            >
              {VIZ_STAMP.simulation}
            </span>
          </div>
          <p className="mt-3 text-lg text-fg-muted">{level.brief}</p>
          <p className="mt-2 text-sm text-fg-muted">{CONTROL_PAGE_VI.stampNote}</p>

          <section
            aria-labelledby={`${ids}-scene`}
            data-cr-scene=""
            className="mt-6 rounded-md border border-line bg-surface p-4"
          >
            <h2 id={`${ids}-scene`} className="text-sm font-semibold">
              {CONTROL_PAGE_VI.sceneHeading}
            </h2>
            <p className="mt-2 text-sm">{CONTROL_PAGE_VI.story}</p>
            <figure className="mt-3 text-sm">
              <figcaption className="font-bold">{CONTROL_PAGE_VI.npcRole}</figcaption>
              <blockquote data-cr-npc-line="" className="mt-1">
                {CONTROL_PAGE_VI.npcLine}
              </blockquote>
            </figure>
          </section>
        </div>

        <section aria-labelledby={`${ids}-rules`} className="mt-10">
          <h2 id={`${ids}-rules`} className="text-lg font-semibold">
            {CONTROL_PAGE_VI.rulesHeading}
          </h2>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">{CONTROL_PAGE_VI.rulesLede}</p>
          <RuleBuilder rules={play.rules} onChange={change} />
        </section>

        <section aria-labelledby={`${ids}-summary`} className="mt-10">
          <h2 id={`${ids}-summary`} className="text-lg font-semibold">
            {CONTROL_PAGE_VI.summaryHeading}
          </h2>
          <Summary play={play} />
          {/* One short sentence per edit, for a reader who cannot see the result change. */}
          <p role="status" className="sr-only">
            {edited ? SUMMARY_VI.live(count) : ""}
          </p>
        </section>

        <section aria-labelledby={`${ids}-board`} className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id={`${ids}-board`} className="text-lg font-semibold">
              {CONTROL_PAGE_VI.boardHeading}
            </h2>
            <button
              type="button"
              data-cr-chart-toggle=""
              aria-expanded={chartOpen}
              aria-controls={chartId}
              onClick={() => setChartOpen((open) => !open)}
              className={buttonClass("secondary", "motion-reduce:transition-none xl:hidden")}
            >
              {chartOpen ? CONTROL_PAGE_VI.hideChart : CONTROL_PAGE_VI.showChart}
            </button>
          </div>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
            <DayTable rows={rows} mark={record.hintsOpened >= 2 ? HINT2_COLUMNS : []} />
            {/* The strips are the extra (spec §6): beside the table from `xl`, below it only on
                request. Mounted either way, so the toggle is instant. */}
            <div id={chartId} className={chartOpen ? "block" : "hidden xl:block"}>
              <Strips
                series={series}
                rules={play.rules}
                episodes={play.evaluation.episodes}
                showIncidents={showIncidents}
              />
            </div>
          </div>
          {showIncidents && (
            <div data-cr-incidents="" className="mt-4 max-w-prose text-sm">
              <h3 className="font-semibold">{INCIDENTS_VI.heading}</h3>
              <p className="text-fg-muted">{INCIDENTS_VI.note}</p>
              <ul className="mt-1 list-disc pl-5">
                {series.incidents.map((inc) => (
                  <li key={inc.id} data-cr-incident-item={inc.id}>
                    {INCIDENTS_VI.item(inc.id, inc.start, inc.end)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section aria-labelledby={`${ids}-grade`} className="mt-10">
          <h2 id={`${ids}-grade`} className="text-lg font-semibold">
            {CONTROL_GRADE_VI.heading}
          </h2>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">{CONTROL_GRADE_VI.lede}</p>
          <button
            type="button"
            data-ops-grade-button=""
            onClick={grade}
            className={buttonClass("primary", "mt-3 motion-reduce:transition-none")}
          >
            {CONTROL_GRADE_VI.button}
          </button>
          {graded && (
            <ControlGrade
              view={graded.view}
              repeat={graded.repeat}
              stale={graded.view.key !== key}
              quiet={quiet}
              headingRef={resultRef}
            />
          )}
        </section>

        {record.grades.length > 0 && (
          <>
            <HintLadder
              record={record}
              copy={CONTROL_HINTS_VI}
              variantCopy={CONTROL_VARIANT_VI}
              starLabel={CONTROL_GRADE_VI.star}
              variantRun={
                variant && {
                  star: variant.star,
                  passed: variant.passed,
                  evidence: evidence(variant.totals, variant.star),
                }
              }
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
                {backOpen ? CONTROL_BACKSIDE_VI.close : CONTROL_BACKSIDE_VI.open}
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

/** "{n} đợt báo động trên đêm mẫu", then each rule with its episodes' start times. */
function Summary({ play }: { play: Play }): ReactElement {
  const { rules, evaluation } = play;
  return (
    <div data-cr-summary="" className="mt-3">
      <p data-cr-count="" className="text-2xl font-bold tracking-tight tabular-nums">
        {SUMMARY_VI.count(evaluation.episodes.length)}
      </p>
      {rules.length === 0 ? (
        <p className="mt-2 text-sm text-fg-muted">{SUMMARY_VI.noRules}</p>
      ) : (
        <ul className="mt-3 space-y-3 text-sm">
          {rules.map((rule, index) => {
            const mine = evaluation.episodes.filter((e) => e.rule === index);
            const shown = mine.slice(0, SUMMARY_TIMES);
            return (
              <li key={index} data-cr-summary-rule={index} className="max-w-prose">
                <p>
                  <span className="font-semibold">{SUMMARY_VI.rule(index)}</span>
                  {" · "}
                  {ruleText(rule)}
                </p>
                {mine.length === 0 ? (
                  <p className="text-fg-muted">{SUMMARY_VI.silent}</p>
                ) : (
                  <p className="text-fg-muted">
                    {SUMMARY_VI.episodes(mine.length)}{" "}
                    <span className="text-fg tabular-nums">
                      {shown.map((e) => bucketLabel(e.start)).join("; ")}
                    </span>
                    {mine.length > shown.length &&
                      ` ${SUMMARY_VI.more(mine.length - shown.length)}`}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
