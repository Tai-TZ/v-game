import { useMemo, useRef, useState, type ReactElement } from "react";

import type { SimulationLevel } from "~/features/workbench/api";
import { focusAtTop } from "~/lib/focus";

import { starOf } from "../ops/gated";
import { BacksideText, SimBackside } from "../ops/SimBackside";
import { SimAfter, SimGrading, type GradeWords } from "../ops/SimGrading";
import { SimPage, SimSection, Speaker } from "../ops/SimPage";
import { useSim } from "../ops/useSim";
import { Answers } from "./Answers";
import { historyKey, STARTER, type HistoryConfig } from "./config";
import {
  ANSWERS_VI,
  BACKSIDE_VI,
  BOX_VI,
  CHART_VI,
  diagnosisText,
  evidence,
  GRADE_VI,
  HINTS_VI,
  KNOBS_VI,
  PAGE_VI,
  VARIANT_VI,
} from "./copy";
import { gradeHistory, gradeVariant, SAMPLE } from "./grade";
import { Knobs } from "./Knobs";
import { play } from "./simulate";
import { useHistoryRecord } from "./storage";
import { TurnBox } from "./TurnBox";
import { TurnChart } from "./TurnChart";

/** The question the story is about: which yard the stage is in. */
const FIRST_TURN = 27;

const words = (view: ReturnType<typeof gradeHistory>): GradeWords => ({
  evidence: (star) => evidence(view.totals, star),
  win: GRADE_VI.win,
  sampleOnly: view.sampleOnly,
  diagnosis: view.diagnosis.map((d) => ({ kind: d.kind, text: diagnosisText(d) })),
});

/**
 * Chợ model · Lịch sử phình to (history-compaction.md), the level route's lazy chunk for
 * `history-compaction`. It runs in the browser, so it opens while the API sleeps.
 *
 * The knobs replay the 30 sample turns on every change: the bars, one request's box and the
 * questions that needed memory. Chấm sao grades three hidden conversations, totals only (`useSim`).
 */
export default function HistoryPage({ level }: { level: SimulationLevel }): ReactElement {
  const [config, setConfig] = useState<HistoryConfig>(STARTER);
  const [turn, setTurn] = useState(FIRST_TURN);
  const boxRef = useRef<HTMLHeadingElement>(null);
  const sample = useMemo(() => play(SAMPLE, config), [config]);
  const right = sample.answers.filter((a) => a.outcome === "dung").length;
  const key = historyKey(config);

  const sim = useSim(level, useHistoryRecord(), {
    grade: () => gradeHistory(config),
    variant: (star) => {
      const { grade, totals } = gradeVariant(config);
      return { passed: starOf(grade, star), evidence: evidence(totals, star) };
    },
  });
  const change = (next: HistoryConfig) => {
    // A knob that changes nothing the simulation reads is not a look for the hint ladder.
    if (historyKey(next) !== key) {
      sim.look();
      sim.clearVariant();
    }
    setConfig(next);
  };

  return (
    <SimPage
      level={level}
      copy={PAGE_VI}
      goals={GRADE_VI.rules}
      scene={<Speaker name={PAGE_VI.npc} line={PAGE_VI.npcLine} />}
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <SimSection
          title={KNOBS_VI.heading}
          lede={KNOBS_VI.lede}
          strip={ANSWERS_VI.strip(right, sample.answers.length, sample.cost)}
        >
          <Knobs config={config} onChange={change} />
        </SimSection>
        <SimSection title={CHART_VI.heading} lede={CHART_VI.lede}>
          <p role="status" data-hc-summary="" className="my-3 text-sm font-semibold tabular-nums">
            {ANSWERS_VI.count(right, sample.answers.length)}{" "}
            {CHART_VI.summary(sample.cost, sample.peak, sample.cachedShare, sample.compactions)}
          </p>
          <TurnChart play={sample} turn={turn} />
          <h3 ref={boxRef} tabIndex={-1} className="mt-6 mb-2 font-semibold">
            {BOX_VI.heading}
          </h3>
          <TurnBox play={sample} turns={SAMPLE.turns} turn={turn} onTurn={setTurn} />
        </SimSection>
      </div>

      <SimSection title={ANSWERS_VI.heading}>
        <Answers
          answers={sample.answers}
          onTurn={(n) => {
            setTurn(n);
            focusAtTop(boxRef.current);
          }}
        />
      </SimSection>

      <SimGrading sim={sim} copy={GRADE_VI} now={key} words={words} />
      <SimAfter sim={sim} hints={HINTS_VI} variant={VARIANT_VI}>
        <SimBackside>
          <BacksideText sections={BACKSIDE_VI} />
        </SimBackside>
      </SimAfter>
    </SimPage>
  );
}
