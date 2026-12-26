import { useMemo, useRef, useState, type ReactElement } from "react";

import type { SimulationLevel } from "~/features/workbench/api";
import { focusAtTop } from "~/lib/focus";

import { starOf } from "../ops/gated";
import { BacksideText, SimBackside } from "../ops/SimBackside";
import { SimAfter, SimGrading, type GradeWords } from "../ops/SimGrading";
import { SimPage, SimSection, Speaker } from "../ops/SimPage";
import { useSim } from "../ops/useSim";
import { Boxes } from "./Boxes";
import { packingKey, STARTER, type PackingConfig } from "./config";
import {
  BACKSIDE_VI,
  BOXES_VI,
  diagnosisText,
  evidence,
  GRADE_VI,
  HINTS_VI,
  KNOBS_VI,
  PAGE_VI,
  VARIANT_VI,
} from "./copy";
import { gradePacking, gradeVariant, SAMPLE } from "./grade";
import { Knobs } from "./Knobs";
import { OpenBox } from "./OpenBox";
import { packAll } from "./simulate";
import { usePackingRecord } from "./storage";

/** The grade, with the settings it is about: the diagnosis quotes them. */
const gradeOf = (config: PackingConfig) => ({ ...gradePacking(config), config });

const words = (view: ReturnType<typeof gradeOf>): GradeWords => ({
  evidence: (star) => evidence(view.totals, star),
  win: GRADE_VI.win,
  sampleOnly: view.sampleOnly,
  diagnosis: view.diagnosis.map((d) => ({ kind: d.kind, text: diagnosisText(d, view.config) })),
});

/**
 * Chợ model · Đóng thùng context (context-packing.md), the level route's lazy chunk for
 * `context-packing`. It runs in the browser, so it opens while the API sleeps.
 *
 * The knobs repack the ten sample boxes on every change: one bar per question, and one box laid
 * open sheet by sheet. Chấm sao grades three hidden shelves, totals only (`useSim`).
 */
export default function PackingPage({ level }: { level: SimulationLevel }): ReactElement {
  const [config, setConfig] = useState<PackingConfig>(STARTER);
  const [open, setOpen] = useState(0);
  const boxRef = useRef<HTMLHeadingElement>(null);
  const { boxes, read } = useMemo(() => packAll(SAMPLE, config), [config]);
  const count = (test: (box: (typeof boxes)[number]) => boolean) => boxes.filter(test).length;
  const right = count((b) => b.outcome === "du");
  const box = boxes[open];
  const key = packingKey(config);

  const sim = useSim(level, usePackingRecord(), {
    grade: () => gradeOf(config),
    variant: (star) => {
      const { grade, totals } = gradeVariant(config);
      return { passed: starOf(grade, star), evidence: evidence(totals, star) };
    },
  });
  const change = (next: PackingConfig) => {
    // A knob that changes nothing the simulation reads is not a look for the hint ladder.
    if (packingKey(next) !== key) {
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
          strip={BOXES_VI.strip(right, boxes.length, read)}
        >
          <Knobs config={config} onChange={change} />
        </SimSection>
        <SimSection title={BOXES_VI.heading} lede={BOXES_VI.lede}>
          <p role="status" data-cp-summary="" className="my-3 text-sm font-semibold tabular-nums">
            {BOXES_VI.summary(
              right,
              boxes.length,
              read,
              count((b) => b.cut > 0),
              count((b) => b.short),
            )}
          </p>
          <Boxes
            boxes={boxes}
            reserve={config.reserve}
            open={open}
            onOpen={(index) => {
              setOpen(index);
              focusAtTop(boxRef.current);
            }}
          />
        </SimSection>
      </div>

      {box && <OpenBox box={box} n={open + 1} reserve={config.reserve} headingRef={boxRef} />}

      <SimGrading sim={sim} copy={GRADE_VI} now={key} words={words} />
      <SimAfter sim={sim} hints={HINTS_VI} variant={VARIANT_VI}>
        <SimBackside>
          <BacksideText sections={BACKSIDE_VI} />
        </SimBackside>
      </SimAfter>
    </SimPage>
  );
}
