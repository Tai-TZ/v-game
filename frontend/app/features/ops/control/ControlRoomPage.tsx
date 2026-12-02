import { useId, useMemo, useState, type ReactElement } from "react";

import { PageFrame } from "~/components/PageFrame";
import { buttonClass } from "~/components/ui/button";
import type { SimulationLevel } from "~/features/workbench/api";
import { BACK_TO_LEVELS, VIZ_STAMP } from "~/features/workbench/copy";

import { SAMPLE_SEED, STARTER, type Rule } from "./config";
import { bucketLabel, CONTROL_PAGE_VI, ruleText, SUMMARY_TIMES, SUMMARY_VI } from "./copy";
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

/**
 * Trạm vận hành · Phòng điều khiển (control-room.md), a lazy chunk of `/play/:zoneId/:levelId`.
 * The whole level runs in the browser, so it opens while the API sleeps.
 *
 * Top to bottom: the title with its "Mô phỏng" stamp, the story with the operator's line, the
 * rule builder, the live result on the sample, then the 14-day table with the d3 strips (beside
 * it from `xl`, below `xl` behind "Xem biểu đồ").
 *
 * Task 4 adds the grade on the hidden nights, the hints and Lật mặt sau below the board, and
 * flips `showIncidents` after the first grade; `play.night` is ready for it.
 */
export default function ControlRoomPage({ level }: { level: SimulationLevel }): ReactElement {
  // The sample night: generated once (telemetry caches it), read-only.
  const series = useMemo(() => telemetry(SAMPLE_SEED), []);
  const [play, setPlay] = useState<Play>(() => playOf(series, [...STARTER]));
  const [edited, setEdited] = useState(false);
  const [chartOpen, setChartOpen] = useState(false);
  const ids = useId();
  const chartId = `${ids}-chart`;
  const rows = useMemo(
    () => dayRows(series, play.evaluation.episodes),
    [series, play.evaluation.episodes],
  );
  // Task 4: true once the learner has graded (sample bands only, never a hidden night's).
  const showIncidents = false;

  const change = (rules: Rule[]) => {
    setPlay(playOf(series, rules));
    setEdited(true);
  };
  const count = play.evaluation.episodes.length;

  return (
    <PageFrame back={`/play/${level.zoneId}`} backLabel={BACK_TO_LEVELS} width="6xl">
      <div data-ops-control-page="">
        <div className="max-w-prose">
          <div aria-hidden="true" className="h-[5px] w-12 bg-brand" />
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{level.title}</h1>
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
            <DayTable rows={rows} />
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
        </section>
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
