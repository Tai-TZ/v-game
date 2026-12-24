import { useId, useMemo, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";
import type { SimulationLevel } from "~/features/workbench/api";

import { useOpsRecord } from "../record";
import { SimAfter, SimGrading, type GradeWords } from "../SimGrading";
import { SimPage, SimSection, Speaker } from "../SimPage";
import { useSim } from "../useSim";
import { Backside } from "./Backside";
import { SAMPLE_SEED, STARTER, type Rule } from "./config";
import { gradeNights, ruleSetKey, runVariant, type ControlGrade } from "./controlNights";
import {
  bucketLabel,
  CONTROL_GRADE_VI,
  CONTROL_HINTS_VI,
  CONTROL_PAGE_VI,
  CONTROL_VARIANT_VI,
  evidence,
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

export const words = ({ totals, sampleOnly, diagnosis, praise }: ControlGrade): GradeWords => ({
  evidence: (star) => evidence(totals, star),
  win: CONTROL_GRADE_VI.win(praise.baselineP95),
  quiet: CONTROL_GRADE_VI.quiet,
  sampleOnly,
  diagnosis,
});

/** Hint 2 (§6): the table marks the two columns no 5xx alarm speaks for. */
const HINT2_COLUMNS = ["tu_choi", "so_chuoi"] as const;

/**
 * Trạm vận hành · Phòng điều khiển (control-room.md), a lazy chunk of `/play/:zoneId/:levelId`.
 * The whole level runs in the browser, so it opens while the API sleeps.
 *
 * Every edit of the rules replays the 14 sample days: the summary, the table and the d3 strips.
 * Chấm sao grades the hidden nights, totals only (`useSim`). The sample's incidents are drawn (and
 * listed for the table) only once the learner has graded: finding them is part of the task (§6).
 */
export default function ControlRoomPage({ level }: { level: SimulationLevel }): ReactElement {
  // The sample night: generated once (telemetry caches it), read-only.
  const series = useMemo(() => telemetry(SAMPLE_SEED), []);
  const [play, setPlay] = useState<Play>(() => playOf(series, [...STARTER]));
  const [edited, setEdited] = useState(false);
  const [chartOpen, setChartOpen] = useState(false);
  const chartId = useId();
  const { episodes } = play.evaluation;
  const rows = useMemo(() => dayRows(series, episodes), [series, episodes]);
  const key = ruleSetKey(play.rules);

  const sim = useSim(level, useOpsRecord(level.id), {
    grade: () => gradeNights(play.rules, series, play.night),
    variant: (star) => {
      const { passed, totals } = runVariant(play.rules, star);
      return { passed, evidence: evidence(totals, star) };
    },
  });
  // After the first grade (this one, or one this browser kept): the sample's bands only. The
  // strips never draw a hidden night's, whatever they are asked (stripGeometry).
  const showIncidents = sim.record.grades.length > 0;
  const change = (rules: Rule[]) => {
    // A set the replay can tell apart re-runs the sample: a look for the hint ladder.
    if (ruleSetKey(rules) !== key) {
      sim.look();
      sim.clearVariant();
    }
    setPlay(playOf(series, rules));
    setEdited(true);
  };

  return (
    <SimPage
      level={level}
      copy={CONTROL_PAGE_VI}
      goals={CONTROL_GRADE_VI.rules}
      scene={<Speaker name={CONTROL_PAGE_VI.npcRole} line={CONTROL_PAGE_VI.npcLine} />}
    >
      <SimSection
        title={CONTROL_PAGE_VI.rulesHeading}
        lede={CONTROL_PAGE_VI.rulesLede}
        strip={SUMMARY_VI.count(episodes.length)}
      >
        <RuleBuilder rules={play.rules} onChange={change} />
      </SimSection>

      <SimSection title={CONTROL_PAGE_VI.summaryHeading}>
        <Summary play={play} />
        {/* One short sentence per edit, for a reader who cannot see the result change. */}
        <p role="status" className="sr-only">
          {edited ? SUMMARY_VI.live(episodes.length) : ""}
        </p>
      </SimSection>

      <SimSection
        title={CONTROL_PAGE_VI.boardHeading}
        action={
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
        }
      >
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <DayTable rows={rows} mark={sim.record.hintsOpened >= 2 ? HINT2_COLUMNS : []} />
          {/* The strips are the extra (spec §6): beside the table from `xl`, below it only on
              request. Mounted either way, so the toggle is instant. */}
          <div id={chartId} className={chartOpen ? "block" : "hidden xl:block"}>
            <Strips
              series={series}
              rules={play.rules}
              episodes={episodes}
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
      </SimSection>

      <SimGrading sim={sim} copy={CONTROL_GRADE_VI} now={key} words={words} />
      <SimAfter sim={sim} hints={CONTROL_HINTS_VI} variant={CONTROL_VARIANT_VI}>
        <Backside />
      </SimAfter>
    </SimPage>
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
