import type { ReactElement, Ref } from "react";

import { Stamp } from "~/components/ui/Stamp";

import { metBy, starOf, type GatedGrade, type StarNo } from "./gated";
import { StarLine } from "./StarLine";

const STARS = [1, 2, 3] as const;

/** The words of a grade on hidden data: the level's own. */
export interface HiddenGradeCopy {
  resultHeading: string;
  note: string;
  stars: (n: number) => string;
  star: (n: number) => string;
  pass: string;
  fail: string;
  rules: readonly string[];
  needsS1: string;
  metNeedsS1: string;
  sampleOnly: (stars: string) => string;
  stale: string;
  regrade: string;
  projector: string;
  win: string;
  diagnosisHeading: string;
}

/**
 * The grade of a level's hidden data, shared by the market's levels: stars, each rule with its
 * totals, and what to fix.
 */
export function HiddenGrade({
  grade,
  copy,
  evidence,
  sampleOnly,
  diagnosis,
  repeat,
  stale,
  quiet,
  headingRef,
}: {
  grade: GatedGrade;
  copy: HiddenGradeCopy;
  /** The totals behind a star, in words. */
  evidence: (star: StarNo) => string;
  sampleOnly: readonly StarNo[];
  diagnosis: readonly { kind: string; text: string }[];
  repeat: boolean;
  /** The knobs moved since: this result is the previous settings'. */
  stale: boolean;
  /** Projector: nothing was saved. */
  quiet: boolean;
  headingRef: Ref<HTMLHeadingElement>;
}): ReactElement {
  return (
    <div data-sim-grade="" className="mt-6 max-w-prose">
      {stale && (
        <p data-sim-stale="" className="mb-2 text-sm text-fg-muted">
          {copy.stale}
        </p>
      )}
      <h3 ref={headingRef} tabIndex={-1} className="text-xl font-bold tracking-tight">
        {copy.resultHeading}
      </h3>
      <p className="mt-1 text-sm text-fg-muted">{copy.note}</p>
      <div className="mt-3 rounded-md bg-subtle p-4">
        <StarLine stars={grade.stars} words={copy.stars(grade.stars)} />
        {grade.stars === 3 && (
          <p data-sim-win="" className="mt-2">
            {copy.win}
          </p>
        )}
      </div>
      <ol className="mt-4 space-y-3">
        {STARS.map((star) => {
          const ok = starOf(grade, star);
          return (
            <li key={star} data-sim-star={star} data-pass={ok} className="vg-card p-3">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="font-semibold">{copy.star(star)}</span>
                <Stamp tone={ok ? "pass" : "muted"} delay={(star - 1) as 0 | 1 | 2}>
                  {ok ? copy.pass : copy.fail}
                </Stamp>
              </p>
              <p className="mt-1 text-sm">{copy.rules[star - 1]}</p>
              <p className="mt-1 text-sm text-fg-muted tabular-nums">{evidence(star)}</p>
              {star > 1 && !grade.s1 && (
                <p className="mt-1 text-sm text-fg-muted">
                  {metBy(grade, star) ? copy.metNeedsS1 : copy.needsS1}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {sampleOnly.length > 0 && (
        <p
          data-sim-sample-only=""
          className="mt-4 border-l-4 border-line-strong pl-3 text-sm font-semibold"
        >
          {copy.sampleOnly(sampleOnly.map((s) => copy.star(s)).join(", "))}
        </p>
      )}
      {repeat && <p className="mt-3 text-sm text-fg-muted">{copy.regrade}</p>}
      {quiet && <p className="mt-3 text-sm text-fg-muted">{copy.projector}</p>}
      {diagnosis.length > 0 && (
        <figure data-sim-diagnosis="" className="mt-6 vg-card p-4">
          <figcaption className="text-sm font-bold">{copy.diagnosisHeading}</figcaption>
          <ul className="mt-2 space-y-2">
            {diagnosis.map((line) => (
              <li key={line.kind} data-sim-line={line.kind}>
                {line.text}
              </li>
            ))}
          </ul>
        </figure>
      )}
    </div>
  );
}
