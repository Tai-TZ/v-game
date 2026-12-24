import { useId, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";
import type { SimulationLevel } from "~/features/workbench/api";

import { Backside } from "./Backside";
import { Board } from "./Board";
import { SAMPLE_SEED, STARTER } from "./config";
import {
  CARDS_VI,
  evidence,
  GRADE_VI,
  HINTS_VI,
  PAGE_VI,
  percent,
  seconds,
  VARIANT_VI,
} from "./copy";
import { metBy } from "./gated";
import { configOf, knobsOf, sameConfig, type KnobState } from "./knobState";
import { Knobs } from "./Knobs";
import { configKey } from "./ladder";
import { gradeNights, runVariant, totalsPass, type NightsGrade } from "./nights";
import { Overlay } from "./Overlay";
import { useOpsRecord } from "./record";
import { SimAfter, SimGrading, type GradeWords } from "./SimGrading";
import { SimPage, SimSection, Speaker } from "./SimPage";
import { simulate, type SimResult } from "./simulate";
import { StatCards } from "./StatCards";
import { useSim } from "./useSim";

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

const words = ({ grade, totals, sampleOnly, diagnosis, respect }: NightsGrade): GradeWords => ({
  evidence: (star) => evidence(totals, star),
  // Every night has to pass: the nights added up can, while one of them does not.
  note: (star) => (!metBy(grade, star) && totalsPass(totals, star) ? GRADE_VI.lumpedPass : null),
  win: GRADE_VI.win(respect),
  quiet: GRADE_VI.quiet,
  sampleOnly,
  diagnosis,
});

/**
 * Trạm vận hành · Giờ cao điểm (rush-hour.md), a lazy chunk of `/play/:zoneId/:levelId`. The
 * whole level runs in the browser, so it opens while the API sleeps.
 *
 * The knobs, the stat cards and the board (the per-minute table with the d3 overlay) replay the
 * sample seed on every change; Chấm sao grades the hidden seeds, totals only (`useSim`).
 */
export default function OpsLevelPage({ level }: { level: SimulationLevel }): ReactElement {
  const [play, setPlay] = useState(opening);
  const [chartOpen, setChartOpen] = useState(false);
  const chartId = useId();
  const { stats } = play.result;
  const config = configOf(play.knobs);
  const live = [percent(stats.answeredIn20Pct), seconds(stats.p95), stats.providerCalls] as const;

  const sim = useSim(level, useOpsRecord(level.id), {
    grade: () => gradeNights(config, play.result),
    variant: (star) => {
      const { passed, totals } = runVariant(config, star);
      return { passed, evidence: evidence(totals, star) };
    },
  });
  const change = (knobs: KnobState) => {
    // A change the simulation can see re-runs the sample seed: a look for the hint ladder.
    if (!sameConfig(configOf(knobs), config)) {
      sim.look();
      sim.clearVariant();
    }
    setPlay((p) => nextPlay(p, knobs));
  };

  return (
    <SimPage
      level={level}
      copy={PAGE_VI}
      goals={GRADE_VI.rules}
      scene={
        <>
          <p className="rounded-sm bg-subtle px-3 py-2 font-mono">{PAGE_VI.screen}</p>
          <Speaker {...PAGE_VI.npc} line={PAGE_VI.tung} />
        </>
      }
    >
      <SimSection
        title={PAGE_VI.knobsHeading}
        lede={PAGE_VI.knobsLede}
        strip={CARDS_VI.strip(...live)}
      >
        <Knobs value={play.knobs} onChange={change} />
      </SimSection>

      <SimSection title={PAGE_VI.statsHeading}>
        <StatCards result={play.result} previous={play.previous} />
        {/* One short sentence per re-run, for a reader who cannot see the cards change. */}
        <p role="status" className="sr-only">
          {play.previous ? CARDS_VI.live(...live) : ""}
        </p>
      </SimSection>

      <SimSection
        title={PAGE_VI.boardHeading}
        action={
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
        }
      >
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
          <Board result={play.result} mark={sim.record.hintsOpened >= 2} />
          {/* The overlay is the extra (spec §4 decision 9): always shown from `lg`, under the
              table until `xl` and beside it from there (beside it at `lg`, its labels shrank
              to about 8 px), and below `lg` only on request. Mounted either way, so the
              toggle is instant. */}
          <div id={chartId} className={chartOpen ? "block" : "hidden lg:block"}>
            <Overlay result={play.result} previous={play.previous} />
          </div>
        </div>
      </SimSection>

      <SimGrading sim={sim} copy={GRADE_VI} now={configKey(config)} words={words} />
      <SimAfter sim={sim} hints={HINTS_VI} variant={VARIANT_VI}>
        <Backside config={config} />
      </SimAfter>
    </SimPage>
  );
}
