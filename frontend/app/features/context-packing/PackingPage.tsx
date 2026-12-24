import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from "react";

import { PageFrame } from "~/components/PageFrame";
import { buttonClass } from "~/components/ui/button";
import { recordStars } from "~/features/progress/progress";
import type { SimulationLevel } from "~/features/workbench/api";
import { BACK_TO_LEVELS, VIZ_STAMP } from "~/features/workbench/copy";

import { starOf } from "../ops/gated";
import { HiddenGrade } from "../ops/HiddenGrade";
import { HintLadder } from "../ops/HintLadder";
import { addGrade, gradedBefore, look, openHint, variantRan } from "../ops/ladder";
import { SimBackside } from "../ops/SimBackside";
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
import { gradePacking, gradeVariant, SAMPLE, type GradeView } from "./grade";
import { Knobs } from "./Knobs";
import { OpenBox } from "./OpenBox";
import { packAll } from "./simulate";
import { usePackingRecord } from "./storage";

/**
 * Chợ model · Đóng thùng context (context-packing.md), the level route's lazy chunk for
 * `context-packing`. It runs in the browser, so it opens while the API sleeps.
 *
 * The knobs repack the ten sample boxes on every change: one bar per question, and one box laid
 * open sheet by sheet. Chấm sao grades three hidden shelves, totals only, then the shared hint
 * ladder, its variant, and Lật mặt sau. The projector neither reads nor writes storage.
 */
export default function PackingPage({ level }: { level: SimulationLevel }): ReactElement {
  const [config, setConfig] = useState<PackingConfig>(STARTER);
  const [open, setOpen] = useState(0);
  const [graded, setGraded] = useState<{
    view: GradeView;
    config: PackingConfig;
    repeat: boolean;
    n: number;
  } | null>(null);
  const [variant, setVariant] = useState<ReturnType<typeof gradeVariant> | null>(null);
  const { record, commit, quiet } = usePackingRecord();
  const resultRef = useRef<HTMLHeadingElement>(null);
  const boxRef = useRef<HTMLHeadingElement>(null);
  const ids = useId();
  const { boxes, read } = useMemo(() => packAll(SAMPLE, config), [config]);
  const count = (test: (box: (typeof boxes)[number]) => boolean) => boxes.filter(test).length;
  const box = boxes[open];

  const change = (next: PackingConfig) => {
    if (packingKey(next) !== packingKey(config)) commit(look);
    setConfig(next);
    setVariant(null);
  };

  const grade = () => {
    const view = gradePacking(config);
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
    setGraded((last) => ({ view, config, repeat, n: (last?.n ?? 0) + 1 }));
  };
  const gradeCount = graded?.n ?? 0;
  useEffect(() => {
    if (gradeCount > 0) resultRef.current?.focus();
  }, [gradeCount]);

  const openBox = (index: number) => {
    setOpen(index);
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
      <div data-cp-page="">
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

          <section aria-labelledby={`${ids}-boxes`} className="min-w-0">
            <h2 id={`${ids}-boxes`} className="text-lg font-semibold">
              {BOXES_VI.heading}
            </h2>
            <p className="mt-1 text-sm text-fg-muted">{BOXES_VI.lede}</p>
            <p role="status" data-cp-summary="" className="my-3 text-sm font-semibold tabular-nums">
              {BOXES_VI.summary(
                count((b) => b.outcome === "du"),
                boxes.length,
                read,
                count((b) => b.cut > 0),
                count((b) => b.short),
              )}
            </p>
            <Boxes boxes={boxes} reserve={config.reserve} open={open} onOpen={openBox} />
          </section>
        </div>

        <section className="mt-10">
          {box && <OpenBox box={box} n={open + 1} reserve={config.reserve} headingRef={boxRef} />}
        </section>

        <section aria-labelledby={`${ids}-grade`} className="mt-10">
          <h2 id={`${ids}-grade`} className="text-lg font-semibold">
            {GRADE_VI.heading}
          </h2>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">{GRADE_VI.lede}</p>
          <button
            type="button"
            data-cp-grade-button=""
            onClick={grade}
            className={buttonClass("primary", "mt-3 motion-reduce:transition-none")}
          >
            {GRADE_VI.button}
          </button>
          {graded && (
            <HiddenGrade
              grade={graded.view.grade}
              copy={GRADE_VI}
              evidence={(star) => evidence(graded.view.totals, star)}
              sampleOnly={graded.view.sampleOnly}
              diagnosis={graded.view.diagnosis.map((d) => ({
                kind: d.kind,
                text: diagnosisText(d, graded.config),
              }))}
              repeat={graded.repeat}
              stale={graded.view.key !== packingKey(config)}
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
            <SimBackside copy={BACKSIDE_VI} />
          </>
        )}
      </div>
    </PageFrame>
  );
}
