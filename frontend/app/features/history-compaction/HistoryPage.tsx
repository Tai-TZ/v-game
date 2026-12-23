import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from "react";

import { PageFrame } from "~/components/PageFrame";
import { buttonClass } from "~/components/ui/button";
import { recordStars } from "~/features/progress/progress";
import type { SimulationLevel } from "~/features/workbench/api";
import { BACK_TO_LEVELS, VIZ_STAMP } from "~/features/workbench/copy";

import { HintLadder } from "../ops/HintLadder";
import { addGrade, gradedBefore, look, openHint, variantRan } from "../ops/ladder";
import { Answers } from "./Answers";
import { historyKey, STARTER, type HistoryConfig } from "./config";
import {
  ANSWERS_VI,
  BACKSIDE_VI,
  BOX_VI,
  CHART_VI,
  evidence,
  GRADE_VI,
  HINTS_VI,
  KNOBS_VI,
  PAGE_VI,
  VARIANT_VI,
} from "./copy";
import { gradeHistory, gradeVariant, SAMPLE, starOf, type GradeView } from "./grade";
import { HistoryGrade } from "./HistoryGrade";
import { Knobs } from "./Knobs";
import { play } from "./simulate";
import { useHistoryRecord } from "./storage";
import { TurnBox } from "./TurnBox";
import { TurnChart } from "./TurnChart";

/** The question the story is about: which yard the stage is in. */
const FIRST_TURN = 27;

/**
 * Chợ model · Lịch sử phình to (history-compaction.md), the level route's lazy chunk for
 * `history-compaction`. It runs in the browser, so it opens while the API sleeps.
 *
 * The knobs replay the 30 sample turns on every change: the bars, one request's box and the
 * questions that needed memory. Chấm sao grades three hidden conversations, totals only, then the
 * shared hint ladder, its variant, and Lật mặt sau. The projector neither reads nor writes storage.
 */
export default function HistoryPage({ level }: { level: SimulationLevel }): ReactElement {
  const [config, setConfig] = useState<HistoryConfig>(STARTER);
  const [turn, setTurn] = useState(FIRST_TURN);
  const [graded, setGraded] = useState<{ view: GradeView; repeat: boolean; n: number } | null>(
    null,
  );
  const [variant, setVariant] = useState<ReturnType<typeof gradeVariant> | null>(null);
  const [backOpen, setBackOpen] = useState(false);
  const { record, commit, quiet } = useHistoryRecord();
  const resultRef = useRef<HTMLHeadingElement>(null);
  const boxRef = useRef<HTMLHeadingElement>(null);
  const ids = useId();
  const sample = useMemo(() => play(SAMPLE, config), [config]);
  const right = sample.answers.filter((a) => a.outcome === "dung").length;

  const change = (next: HistoryConfig) => {
    // A knob that changes nothing the simulation reads is not a look for the hint ladder.
    if (historyKey(next) !== historyKey(config)) commit(look);
    setConfig(next);
    setVariant(null);
  };

  const grade = () => {
    const view = gradeHistory(config);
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

  const openTurn = (n: number) => {
    setTurn(n);
    boxRef.current?.focus();
  };

  const runVariant = () => {
    const star = record.variant?.star;
    if (!star) return;
    const result = gradeVariant(config);
    setVariant(result);
    commit((now) => variantRan(now, starOf(result.grade, star)));
  };

  return (
    <PageFrame back={`/play/${level.zoneId}`} backLabel={BACK_TO_LEVELS} width="6xl">
      <div data-hc-page="">
        <div className="max-w-prose">
          <div aria-hidden="true" className="h-[5px] w-12 bg-brand" />
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl sm:leading-tight">
              {level.title}
            </h1>
            <span className="inline-flex items-center rounded-sm bg-brand-tint px-2 py-0.5 text-xs font-semibold text-ink">
              {VIZ_STAMP.simulation}
            </span>
          </div>
          <p className="mt-3 text-lg text-fg-muted">{level.brief}</p>
          <p className="mt-2 text-sm text-fg-muted">{PAGE_VI.stampNote}</p>
          <section aria-labelledby={`${ids}-scene`} className="mt-6 vg-card p-4 text-sm">
            <h2 id={`${ids}-scene`} className="font-semibold">
              {PAGE_VI.sceneHeading}
            </h2>
            <p className="mt-2">{PAGE_VI.story}</p>
            <figure className="mt-3">
              <figcaption className="font-bold">{PAGE_VI.npc}</figcaption>
              <blockquote className="mt-1">{PAGE_VI.npcLine}</blockquote>
            </figure>
          </section>
        </div>

        <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section aria-labelledby={`${ids}-knobs`} className="min-w-0">
            <h2 id={`${ids}-knobs`} className="text-lg font-semibold">
              {KNOBS_VI.heading}
            </h2>
            <p className="mt-1 mb-3 text-sm text-fg-muted">{KNOBS_VI.lede}</p>
            <Knobs config={config} onChange={change} />
          </section>

          <section aria-labelledby={`${ids}-chart`} className="min-w-0">
            <h2 id={`${ids}-chart`} className="text-lg font-semibold">
              {CHART_VI.heading}
            </h2>
            <p className="mt-1 text-sm text-fg-muted">{CHART_VI.lede}</p>
            <p role="status" data-hc-summary="" className="my-3 text-sm font-semibold tabular-nums">
              {ANSWERS_VI.count(right, sample.answers.length)}{" "}
              {CHART_VI.summary(sample.cost, sample.peak, sample.cachedShare, sample.compactions)}
            </p>
            <TurnChart play={sample} turn={turn} />
            <h3 ref={boxRef} tabIndex={-1} className="mt-6 mb-2 font-semibold">
              {BOX_VI.heading}
            </h3>
            <TurnBox play={sample} turns={SAMPLE.turns} turn={turn} onTurn={setTurn} />
          </section>
        </div>

        <section aria-labelledby={`${ids}-answers`} className="mt-10">
          <h2 id={`${ids}-answers`} className="text-lg font-semibold">
            {ANSWERS_VI.heading}
          </h2>
          <Answers answers={sample.answers} onTurn={openTurn} />
        </section>

        <section aria-labelledby={`${ids}-grade`} className="mt-10">
          <h2 id={`${ids}-grade`} className="text-lg font-semibold">
            {GRADE_VI.heading}
          </h2>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">{GRADE_VI.lede}</p>
          <button
            type="button"
            data-hc-grade-button=""
            onClick={grade}
            className={buttonClass("primary", "mt-3 motion-reduce:transition-none")}
          >
            {GRADE_VI.button}
          </button>
          {graded && (
            <HistoryGrade
              view={graded.view}
              repeat={graded.repeat}
              stale={graded.view.key !== historyKey(config)}
              quiet={quiet}
              headingRef={resultRef}
            />
          )}
        </section>

        {record.grades.length > 0 && (
          <>
            <HintLadder
              record={record}
              copy={HINTS_VI}
              variantCopy={VARIANT_VI}
              starLabel={GRADE_VI.star}
              variantRun={
                variant && record.variant
                  ? {
                      star: record.variant.star,
                      passed: starOf(variant.grade, record.variant.star),
                      evidence: evidence(variant.totals, record.variant.star),
                    }
                  : null
              }
              onOpen={() => commit(openHint)}
              onVariant={runVariant}
            />
            <div className="mt-10">
              <button
                type="button"
                data-hc-backside-toggle=""
                aria-expanded={backOpen}
                aria-controls={`${ids}-back`}
                onClick={() => setBackOpen((open) => !open)}
                className={buttonClass("secondary", "motion-reduce:transition-none")}
              >
                {backOpen ? BACKSIDE_VI.close : BACKSIDE_VI.open}
              </button>
              <section
                id={`${ids}-back`}
                hidden={!backOpen}
                aria-labelledby={`${ids}-back-heading`}
                data-hc-backside=""
                className="mt-4 max-w-prose"
              >
                <h2 id={`${ids}-back-heading`} className="text-lg font-semibold">
                  {BACKSIDE_VI.heading}
                </h2>
                {BACKSIDE_VI.sections.map(({ title, lines }) => (
                  <div key={title}>
                    <h3 className="mt-6 font-semibold">{title}</h3>
                    {lines.map((line) => (
                      <p key={line} className="mt-2 text-sm">
                        {line}
                      </p>
                    ))}
                  </div>
                ))}
              </section>
            </div>
          </>
        )}
      </div>
    </PageFrame>
  );
}
