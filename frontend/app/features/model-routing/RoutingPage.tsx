import { useRef, useState, type ReactElement } from "react";

import type { SimulationLevel } from "~/features/workbench/api";
import { focusAtTop } from "~/lib/focus";

import { starOf } from "../ops/gated";
import { BacksideText, SimBackside } from "../ops/SimBackside";
import { SimAfter, SimGrading, type GradeWords } from "../ops/SimGrading";
import { SimPage, SimSection, Speaker } from "../ops/SimPage";
import { useSim } from "../ops/useSim";
import { Cards } from "./Cards";
import { routingKey, STARTER, type RoutingConfig } from "./config";
import {
  BACKSIDE_VI,
  CARDS_VI,
  diagnosisText,
  evidence,
  GRADE_VI,
  HINTS_VI,
  PAGE_VI,
  RAILS_VI,
  SWITCH_VI,
  VARIANT_VI,
} from "./copy";
import { gradeRouting, gradeVariant, SAMPLE, STAR_RULES, totalsOf } from "./grade";
import { Knobs } from "./Knobs";
import { OpenTask } from "./OpenTask";
import { Rails } from "./Rails";
import { travelAll } from "./simulate";
import { useRoutingRecord } from "./storage";

/** The grade, with the settings it is about: the diagnosis quotes them. */
const gradeOf = (config: RoutingConfig) => ({ ...gradeRouting(config), config });

const words = (view: ReturnType<typeof gradeOf>): GradeWords => ({
  evidence: (star) => evidence(view.totals, star),
  win: GRADE_VI.win,
  sampleOnly: view.sampleOnly,
  diagnosis: view.diagnosis.map((d) => ({ kind: d.kind, text: diagnosisText(d, view.config) })),
});

/**
 * Chợ model · Ghi ray (model-routing.md), the level route's lazy chunk for `model-routing`. It
 * runs in the browser, so it opens while the API sleeps.
 *
 * Every knob sends the twelve sample tasks down their tracks again: a drawing of the rails, a
 * card for each track, and one task laid open with its bill. Chấm sao grades three hidden
 * shelves, totals only (`useSim`).
 */
export default function RoutingPage({ level }: { level: SimulationLevel }): ReactElement {
  const [config, setConfig] = useState<RoutingConfig>(STARTER);
  const [open, setOpen] = useState(0);
  const taskRef = useRef<HTMLHeadingElement>(null);
  const trips = travelAll(SAMPLE, config);
  const totals = totalsOf(trips, STAR_RULES.maxCost);
  const trip = trips[open];
  const key = routingKey(config);

  const sim = useSim(level, useRoutingRecord(), {
    grade: () => gradeOf(config),
    variant: (star) => {
      const variant = gradeVariant(config);
      return { passed: starOf(variant.grade, star), evidence: evidence(variant.totals, star) };
    },
  });
  // Every knob on the page is one the simulation reads: the others are not shown.
  const change = (next: RoutingConfig) => {
    sim.look();
    sim.clearVariant();
    setConfig(next);
  };

  return (
    <SimPage
      level={level}
      copy={PAGE_VI}
      goals={GRADE_VI.rules}
      scene={<Speaker name={PAGE_VI.npc} line={PAGE_VI.npcLine} />}
    >
      {/* The switch, the drawing and the tracks in one section: a phone keeps one strip in view. */}
      <SimSection title={SWITCH_VI.heading} lede={SWITCH_VI.lede} strip={RAILS_VI.strip(totals)}>
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10">
          <Knobs config={config} onChange={change} />
          <div>
            <p role="status" data-mr-summary="" className="mb-3 text-sm font-semibold tabular-nums">
              {RAILS_VI.summary(totals, config.router)}
            </p>
            <Rails trips={trips} config={config} />
          </div>
        </div>
        <div className="mt-10">
          <SimSection title={CARDS_VI.heading} lede={CARDS_VI.lede}>
            <Cards
              trips={trips}
              config={config}
              open={open}
              onOpen={(index) => {
                setOpen(index);
                focusAtTop(taskRef.current);
              }}
              onChange={change}
            />
          </SimSection>
        </div>
      </SimSection>

      {trip && <OpenTask trip={trip} n={open + 1} sure={config.sure} headingRef={taskRef} />}

      <SimGrading sim={sim} copy={GRADE_VI} now={key} words={words} />
      <SimAfter sim={sim} hints={HINTS_VI} variant={VARIANT_VI}>
        <SimBackside>
          <BacksideText sections={BACKSIDE_VI} />
        </SimBackside>
      </SimAfter>
    </SimPage>
  );
}
