import type { ReactElement, Ref } from "react";

import { Stamp } from "~/components/ui/Stamp";

import type { StarNo } from "../ladder";
import { StarLine } from "../StarLine";
import type { IncidentId } from "./config";
import { starOf, type ControlGrade as Graded, type ControlTotals } from "./controlNights";
import { CONTROL_GRADE_VI } from "./copy";

const STARS = [1, 2, 3] as const;
const ORDER: readonly IncidentId[] = ["A", "B", "C", "D"];

/** One star's evidence, from totals only (§5: "chỉ hiện tổng"). */
export function evidence(totals: ControlTotals, star: StarNo): string {
  switch (star) {
    case 1:
      return CONTROL_GRADE_VI.evidence1(
        totals.nights,
        totals.caught,
        totals.incidents,
        totals.missed,
      );
    case 2:
      return CONTROL_GRADE_VI.evidence2(
        totals.nights,
        ORDER.filter((id) => id in totals.worstTtd).map((id) => ({
          id,
          ttd: totals.worstTtd[id] ?? null,
        })),
        // A night's mean over the caught incidents only says little while one is missed.
        totals.missed.length === 0 ? totals.worstMeanTtd : null,
      );
    case 3:
      return CONTROL_GRADE_VI.evidence3(totals.nights, totals.falseAlarms, totals.worstFalse);
  }
}

/**
 * The grade of the hidden nights (control-room.md §5): the stars in icons and words, each star's
 * verdict with its rule and the totals behind it, a line when the sample night would pass a star
 * the hidden nights fail, and the operator's reading of the sample night (§6). Never a single
 * hidden night's number: sums, or the worst of any night where the star tests every night.
 */
export function ControlGrade({
  view,
  repeat,
  stale,
  quiet,
  headingRef,
}: {
  view: Graded;
  /** The same rule set was graded before: same result, not counted for hint 3. */
  repeat: boolean;
  /** The rules changed since: this result is the previous set's. */
  stale: boolean;
  /** Projector: nothing was saved. */
  quiet: boolean;
  headingRef: Ref<HTMLHeadingElement>;
}): ReactElement {
  const { grade, totals, sampleOnly, diagnosis, praise } = view;
  const raw = { 1: grade.s1, 2: grade.raw.s2, 3: grade.raw.s3 } as const;
  return (
    <div data-ops-grade="" className="mt-6 max-w-prose">
      {stale && (
        <p data-ops-stale="" className="mb-2 text-sm text-fg-muted">
          {CONTROL_GRADE_VI.stale}
        </p>
      )}
      <h3 ref={headingRef} tabIndex={-1} className="text-xl font-bold tracking-tight">
        {CONTROL_GRADE_VI.resultHeading}
      </h3>
      <p className="mt-1 text-sm text-fg-muted">{CONTROL_GRADE_VI.note}</p>
      <div className="mt-3 rounded-md bg-subtle p-4">
        <StarLine stars={grade.stars} words={CONTROL_GRADE_VI.stars(grade.stars)} />
        {/* About the hidden nights, so beside the stars, not under the sample's diagnosis. */}
        {grade.stars === 3 && (
          <p data-ops-win="" className="mt-2">
            <span className="font-semibold">{CONTROL_GRADE_VI.speaker}:</span>{" "}
            {CONTROL_GRADE_VI.win(praise.baselineP95)}
          </p>
        )}
      </div>

      <ol className="mt-4 space-y-3">
        {STARS.map((star) => {
          const ok = starOf(grade, star);
          return (
            <li
              key={star}
              data-ops-star={star}
              data-pass={ok ? "true" : "false"}
              className="rounded-md border border-line bg-surface p-3"
            >
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="font-semibold">{CONTROL_GRADE_VI.star(star)}</span>
                <Stamp tone={ok ? "pass" : "muted"} delay={(star - 1) as 0 | 1 | 2}>
                  {ok ? CONTROL_GRADE_VI.pass : CONTROL_GRADE_VI.fail}
                </Stamp>
              </p>
              <p className="mt-1 text-sm">{CONTROL_GRADE_VI.rules[star - 1]}</p>
              <p data-ops-evidence={star} className="mt-1 text-sm text-fg-muted tabular-nums">
                {evidence(totals, star)}
              </p>
              {star > 1 && !grade.s1 && (
                <p className="mt-1 text-sm text-fg-muted">
                  {raw[star] ? CONTROL_GRADE_VI.metNeedsS1 : CONTROL_GRADE_VI.needsS1}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {sampleOnly.length > 0 && (
        <p
          data-ops-sample-only=""
          className="mt-4 border-l-4 border-line-strong pl-3 text-sm font-semibold"
        >
          {CONTROL_GRADE_VI.sampleOnly(sampleOnly.map((s) => CONTROL_GRADE_VI.star(s)).join(", "))}
        </p>
      )}
      {repeat && (
        <p data-ops-regrade="" className="mt-3 text-sm text-fg-muted">
          {CONTROL_GRADE_VI.regrade}
        </p>
      )}
      {quiet && <p className="mt-3 text-sm text-fg-muted">{CONTROL_GRADE_VI.projector}</p>}

      {(grade.stars < 3 || diagnosis.length > 0) && (
        <figure data-ops-diagnosis="" className="mt-6 rounded-md border border-line bg-surface p-4">
          <figcaption className="text-sm font-bold">{CONTROL_GRADE_VI.diagnosisHeading}</figcaption>
          <ul className="mt-2 space-y-2">
            {diagnosis.map((line) => (
              <li key={line.kind} data-ops-diagnosis-line={line.kind}>
                {line.text}
              </li>
            ))}
            {diagnosis.length === 0 && (
              <li data-ops-diagnosis-line="quiet">{CONTROL_GRADE_VI.quiet}</li>
            )}
          </ul>
        </figure>
      )}
    </div>
  );
}
