import type { ReactElement, ReactNode, Ref } from "react";

import { ResultColumns } from "~/components/ResultColumns";
import { buttonClass } from "~/components/ui/button";
import { Stamp } from "~/components/ui/Stamp";
import { ProjectorLink } from "~/features/projector/ProjectorLink";
import { BACK_TO_LEVELS } from "~/features/workbench/copy";
import { NextLink, useNextStep } from "~/features/zones/next";

import { metBy, starOf, type GatedGrade, type StarNo } from "./gated";
import { HintLadder, type LadderCopy, type VariantCopy } from "./HintLadder";
import { SIM_GRADE_VI } from "./simCopy";
import { SimSection } from "./SimPage";
import { StarLine } from "./StarLine";
import type { Sim, SimView } from "./useSim";

const STARS = [1, 2, 3] as const;

/** A level's own words about its grade; the ones every level shares are `SIM_GRADE_VI`. */
export interface SimGradeCopy {
  lede: string;
  button: string;
  resultHeading: string;
  note: string;
  rules: readonly string[];
  /** `null` where no sample is played on that can pass a star the hidden data fails. */
  sampleOnly: ((stars: string) => string) | null;
  stale: string;
  regrade: string;
  /** Who reads the result: says the praise, and signs the diagnosis. */
  speaker: string;
  diagnosisHeading: string;
}

/** What one graded result says, in the level's words. */
export interface GradeWords {
  /** The totals behind a star: never a single hidden case's number. */
  evidence: (star: StarNo) => string;
  /** Said at three stars. */
  win: string;
  /** What to fix, the first cause first. */
  diagnosis: readonly { kind: string; text: string }[];
  /** In place of a diagnosis, when a star is missing and nothing stands out. */
  quiet?: string;
  /** Stars the sample passes and the hidden data does not. */
  sampleOnly: readonly StarNo[];
  /** One more line under a star. */
  note?: (star: StarNo) => string | null;
  /** Under the diagnosis. */
  more?: ReactNode;
}

/** Chấm sao: the button that grades the settings on the page, then the result. */
export function SimGrading<V extends SimView>({
  sim,
  copy,
  now,
  words,
}: {
  sim: Sim<V>;
  copy: SimGradeCopy;
  /** The key of the settings on the page: a result with another key is the previous settings'. */
  now: string;
  words: (view: V) => GradeWords;
}): ReactElement {
  const { graded, headingRef, quiet } = sim;
  return (
    <SimSection title={SIM_GRADE_VI.heading} lede={copy.lede}>
      <button
        type="button"
        data-sim-grade-button=""
        onClick={sim.grade}
        className={buttonClass("primary", "mt-3 motion-reduce:transition-none")}
      >
        {copy.button}
      </button>
      {graded && (
        <Result
          level={sim.level}
          grade={graded.view.grade}
          repeat={graded.repeat}
          stale={graded.view.key !== now}
          quiet={quiet}
          headingRef={headingRef}
          copy={copy}
          words={words(graded.view)}
        />
      )}
    </SimSection>
  );
}

/** The stars, each rule with the totals behind it, then what to fix. Totals only, always. */
function Result({
  level,
  grade,
  repeat,
  stale,
  quiet,
  headingRef,
  copy,
  words,
}: {
  level: Sim<SimView>["level"];
  grade: GatedGrade;
  repeat: boolean;
  stale: boolean;
  quiet: boolean;
  headingRef: Ref<HTMLHeadingElement>;
  copy: SimGradeCopy;
  words: GradeWords;
}): ReactElement {
  const { sampleOnly, diagnosis } = words;
  const next = useNextStep(level.zoneId, level.id, grade.stars > 0);
  const lines =
    diagnosis.length === 0 && grade.stars < 3 && words.quiet
      ? [{ kind: "quiet", text: words.quiet }]
      : diagnosis;
  return (
    <div data-sim-grade="" className="mt-6">
      <h3 ref={headingRef} tabIndex={-1} className="scroll-mt-4 text-xl font-bold tracking-tight">
        {copy.resultHeading}
      </h3>
      {stale && (
        <p data-sim-stale="" className="mt-1 text-sm text-fg-muted">
          {copy.stale}
        </p>
      )}
      <p className="mt-1 max-w-prose text-sm text-fg-muted">{copy.note}</p>
      <ResultColumns
        band={
          <div className="mt-3 max-w-prose rounded-md bg-subtle p-4">
            <StarLine stars={grade.stars} words={SIM_GRADE_VI.stars(grade.stars)} />
            {/* About the hidden data, so beside the stars, not under the sample's diagnosis. */}
            {grade.stars === 3 && (
              <p data-sim-win="" className="mt-2">
                <span className="font-semibold">{copy.speaker}:</span> {words.win}
              </p>
            )}
          </div>
        }
        stars={
          <ol className="mt-4 max-w-prose space-y-3 lg:mt-3">
            {STARS.map((star) => {
              const ok = starOf(grade, star);
              const note = words.note?.(star);
              return (
                <li key={star} data-sim-star={star} data-pass={ok} className="vg-card p-3">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="font-semibold">{SIM_GRADE_VI.star(star)}</span>
                    <Stamp tone={ok ? "pass" : "muted"} delay={(star - 1) as 0 | 1 | 2}>
                      {ok ? SIM_GRADE_VI.pass : SIM_GRADE_VI.fail}
                    </Stamp>
                  </p>
                  <p className="mt-1 text-sm">{copy.rules[star - 1]}</p>
                  <p data-sim-evidence={star} className="mt-1 text-sm text-fg-muted tabular-nums">
                    {words.evidence(star)}
                  </p>
                  {note && <p className="mt-1 text-sm text-fg-muted">{note}</p>}
                  {star > 1 && !grade.s1 && (
                    <p className="mt-1 text-sm text-fg-muted">
                      {metBy(grade, star) ? SIM_GRADE_VI.metNeedsS1 : SIM_GRADE_VI.needsS1}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        }
      >
        <div className="max-w-prose">
          {sampleOnly.length > 0 && copy.sampleOnly && (
            <p
              data-sim-sample-only=""
              className="mt-4 border-l-4 border-line-strong pl-3 text-sm font-semibold"
            >
              {copy.sampleOnly(sampleOnly.map(SIM_GRADE_VI.star).join(", "))}
            </p>
          )}
          {repeat && (
            <p data-sim-regrade="" className="mt-3 text-sm text-fg-muted">
              {copy.regrade}
            </p>
          )}
          {quiet && <p className="mt-3 text-sm text-fg-muted">{SIM_GRADE_VI.projector}</p>}

          {lines.length > 0 && (
            <figure data-sim-diagnosis="" className="mt-6 vg-card p-4">
              <figcaption className="text-sm font-bold">{copy.diagnosisHeading}</figcaption>
              <ul className="mt-2 space-y-2">
                {lines.map((line) => (
                  <li key={line.kind} data-sim-line={line.kind}>
                    {line.text}
                  </li>
                ))}
              </ul>
            </figure>
          )}
          {words.more && <div className="mt-6">{words.more}</div>}
          {grade.stars > 0 && (
            <div data-after-grade-actions="" className="mt-6 flex flex-wrap gap-2">
              {next && <NextLink step={next} lead={grade.stars === 3} />}
              <ProjectorLink
                to={`/play/${level.zoneId}`}
                className={buttonClass(next ? "trailing" : "secondary")}
              >
                {BACK_TO_LEVELS}
              </ProjectorLink>
            </div>
          )}
        </div>
      </ResultColumns>
    </div>
  );
}

/** What the first grade opens: the hint ladder with its variant, then Lật mặt sau (`children`). */
export function SimAfter<V extends SimView>({
  sim,
  hints,
  variant,
  starLabel = SIM_GRADE_VI.star,
  children,
}: {
  sim: Sim<V>;
  hints: LadderCopy;
  variant: VariantCopy;
  starLabel?: (n: number) => string;
  children: ReactNode;
}): ReactElement | null {
  if (sim.record.grades.length === 0) return null;
  return (
    <>
      <HintLadder
        record={sim.record}
        copy={hints}
        variantCopy={variant}
        starLabel={starLabel}
        variantRun={sim.variant}
        onOpen={sim.openHint}
        onVariant={sim.runVariant}
      />
      {children}
    </>
  );
}
