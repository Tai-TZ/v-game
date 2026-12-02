import type { ReactElement, Ref } from "react";

import { StarIcon } from "~/components/ui/icons";
import { Stamp } from "~/components/ui/Stamp";

import { GRADE_VI, PAGE_VI, percent } from "./copy";
import type { StarNo } from "./ladder";
import { starOf, totalsPass, type NightsGrade, type Totals } from "./nights";

const STARS = [1, 2, 3] as const;

/** One star's evidence, from totals only (§7: "chỉ hiện tổng"). */
export function evidence(totals: Totals, star: StarNo): string {
  switch (star) {
    case 1:
      return GRADE_VI.evidence1(
        totals.nights,
        totals.inTime,
        totals.regular,
        percent(totals.regular ? (100 * totals.inTime) / totals.regular : 100),
      );
    case 2:
      return GRADE_VI.evidence2(
        totals.nights,
        totals.calls,
        totals.answered,
        (totals.answered ? totals.calls / totals.answered : 0).toFixed(2).replace(".", ","),
        totals.worstRetryMinute,
      );
    case 3:
      return GRADE_VI.evidence3(totals.riderWorstMinute, totals.regularsBlocked);
  }
}

/** Earned stars solid, missing ones a dashed ring, and the count in words beside them. */
function StarLine({ stars }: { stars: number }): ReactElement {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span aria-hidden="true" className="flex gap-1">
        {STARS.map((n) =>
          n <= stars ? (
            <StarIcon
              key={n}
              data-star="earned"
              className="size-8 shrink-0 fill-accent stroke-accent"
            />
          ) : (
            <StarIcon
              key={n}
              data-star="empty"
              className="size-8 shrink-0 fill-none stroke-fg-muted [stroke-dasharray:7_3] [stroke-dashoffset:3.5] [stroke-linejoin:round]"
            />
          ),
        )}
      </span>
      <p data-ops-stars={stars} className="text-2xl font-bold">
        {GRADE_VI.stars(stars)}
      </p>
    </div>
  );
}

/**
 * The grade of the hidden nights (rush-hour.md §7): the stars, each star's verdict with its rule
 * and the totals behind it, a line when the sample seed would pass a star the hidden nights fail,
 * and anh Tùng's reading of the sample seed (§8). Never a single hidden night's number.
 */
export function GradePanel({
  view,
  repeat,
  stale,
  quiet,
  headingRef,
}: {
  view: NightsGrade;
  /** The knobs moved since: this result is the previous configuration's. */
  stale: boolean;
  /** The same configuration was graded before: same result, not counted for hint 3. */
  repeat: boolean;
  /** Projector: nothing was saved. */
  quiet: boolean;
  headingRef: Ref<HTMLHeadingElement>;
}): ReactElement {
  const { grade, totals, sampleOnly, diagnosis, respect } = view;
  const raw = { 1: grade.s1, 2: grade.raw.s2, 3: grade.raw.s3 } as const;
  return (
    <div data-ops-grade="" className="mt-6 max-w-prose">
      {stale && (
        <p data-ops-stale="" className="mb-2 text-sm text-fg-muted">
          {GRADE_VI.stale}
        </p>
      )}
      <h3 ref={headingRef} tabIndex={-1} className="text-xl font-bold tracking-tight">
        {GRADE_VI.resultHeading}
      </h3>
      <p className="mt-1 text-sm text-fg-muted">{GRADE_VI.note}</p>
      <div className="mt-3 rounded-md bg-subtle p-4">
        <StarLine stars={grade.stars} />
        {/* About the hidden nights, so beside the stars, not under the sample's diagnosis. */}
        {grade.stars === 3 && (
          <p data-ops-win="" className="mt-2">
            <span className="font-semibold">{PAGE_VI.npc.name}:</span> {GRADE_VI.win(respect)}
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
                <span className="font-semibold">{GRADE_VI.star(star)}</span>
                <Stamp tone={ok ? "pass" : "muted"} delay={(star - 1) as 0 | 1 | 2}>
                  {ok ? GRADE_VI.pass : GRADE_VI.fail}
                </Stamp>
              </p>
              <p className="mt-1 text-sm">{GRADE_VI.rules[star - 1]}</p>
              <p className="mt-1 text-sm text-fg-muted tabular-nums">{evidence(totals, star)}</p>
              {!raw[star] && totalsPass(totals, star) && (
                <p className="mt-1 text-sm text-fg-muted">{GRADE_VI.lumpedPass}</p>
              )}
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
          data-ops-sample-only=""
          className="mt-4 border-l-4 border-line-strong pl-3 text-sm font-semibold"
        >
          {GRADE_VI.sampleOnly(sampleOnly.map((s) => GRADE_VI.star(s)).join(", "))}
        </p>
      )}
      {repeat && (
        <p data-ops-regrade="" className="mt-3 text-sm text-fg-muted">
          {GRADE_VI.regrade}
        </p>
      )}
      {quiet && <p className="mt-3 text-sm text-fg-muted">{GRADE_VI.projector}</p>}

      {(grade.stars < 3 || diagnosis.length > 0) && (
        <figure data-ops-diagnosis="" className="mt-6 rounded-md border border-line bg-surface p-4">
          <figcaption className="text-sm">
            <span className="font-bold">{GRADE_VI.diagnosisHeading}</span>{" "}
            <span className="text-fg-muted">· {PAGE_VI.npc.role}</span>
          </figcaption>
          <ul className="mt-2 space-y-2">
            {/* At 3 stars too: a late fallback answer costs no star (ruling, Task 3) and is
                taught here instead. */}
            {diagnosis.map((line) => (
              <li key={line.kind} data-ops-diagnosis-line={line.kind}>
                {line.text}
              </li>
            ))}
            {diagnosis.length === 0 && <li data-ops-diagnosis-line="quiet">{GRADE_VI.quiet}</li>}
          </ul>
        </figure>
      )}
    </div>
  );
}
