import type { ReactElement, Ref } from "react";

import { Stamp } from "~/components/ui/Stamp";

import { StarLine } from "../ops/StarLine";
import { diagnosisText, evidence, GRADE_VI } from "./copy";
import { starOf, type GradeView } from "./grade";

const STARS = [1, 2, 3] as const;

/** The grade of the hidden conversations: stars, each rule with its totals, and what to fix. */
export function HistoryGrade({
  view,
  repeat,
  stale,
  quiet,
  headingRef,
}: {
  view: GradeView;
  repeat: boolean;
  /** The knobs moved since: this result is the previous settings'. */
  stale: boolean;
  /** Projector: nothing was saved. */
  quiet: boolean;
  headingRef: Ref<HTMLHeadingElement>;
}): ReactElement {
  const { grade, totals, sampleOnly, diagnosis } = view;
  const raw = { 1: grade.s1, 2: grade.raw.s2, 3: grade.raw.s3 } as const;
  return (
    <div data-hc-grade="" className="mt-6 max-w-prose">
      {stale && (
        <p data-hc-stale="" className="mb-2 text-sm text-fg-muted">
          {GRADE_VI.stale}
        </p>
      )}
      <h3 ref={headingRef} tabIndex={-1} className="text-xl font-bold tracking-tight">
        {GRADE_VI.resultHeading}
      </h3>
      <p className="mt-1 text-sm text-fg-muted">{GRADE_VI.note}</p>
      <div className="mt-3 rounded-md bg-subtle p-4">
        <StarLine stars={grade.stars} words={GRADE_VI.stars(grade.stars)} />
        {grade.stars === 3 && (
          <p data-hc-win="" className="mt-2">
            {GRADE_VI.win}
          </p>
        )}
      </div>
      <ol className="mt-4 space-y-3">
        {STARS.map((star) => {
          const ok = starOf(grade, star);
          return (
            <li key={star} data-hc-star={star} data-pass={ok} className="vg-card p-3">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="font-semibold">{GRADE_VI.star(star)}</span>
                <Stamp tone={ok ? "pass" : "muted"} delay={(star - 1) as 0 | 1 | 2}>
                  {ok ? GRADE_VI.pass : GRADE_VI.fail}
                </Stamp>
              </p>
              <p className="mt-1 text-sm">{GRADE_VI.rules[star - 1]}</p>
              <p className="mt-1 text-sm text-fg-muted tabular-nums">{evidence(totals, star)}</p>
              {star > 1 && !grade.s1 && (
                <p className="mt-1 text-sm text-fg-muted">
                  {raw[star] ? GRADE_VI.metNeedsS1 : GRADE_VI.needsS1}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {sampleOnly.length > 0 && (
        <p
          data-hc-sample-only=""
          className="mt-4 border-l-4 border-line-strong pl-3 text-sm font-semibold"
        >
          {GRADE_VI.sampleOnly(sampleOnly.map((s) => GRADE_VI.star(s)).join(", "))}
        </p>
      )}
      {repeat && <p className="mt-3 text-sm text-fg-muted">{GRADE_VI.regrade}</p>}
      {quiet && <p className="mt-3 text-sm text-fg-muted">{GRADE_VI.projector}</p>}
      {diagnosis.length > 0 && (
        <figure data-hc-diagnosis="" className="mt-6 vg-card p-4">
          <figcaption className="text-sm font-bold">{GRADE_VI.diagnosisHeading}</figcaption>
          <ul className="mt-2 space-y-2">
            {diagnosis.map((line) => (
              <li key={line.kind} data-hc-line={line.kind}>
                {diagnosisText(line)}
              </li>
            ))}
          </ul>
        </figure>
      )}
    </div>
  );
}
