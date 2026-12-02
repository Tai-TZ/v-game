import { useId, useState, type ReactElement, type Ref } from "react";

import { buttonClass } from "~/components/ui/button";
import { Stamp } from "~/components/ui/Stamp";

import type { StarNo } from "../ops/ladder";
import { StarLine } from "../ops/StarLine";
import { GRADE_VI, LINEAGE_VI, NPC_VI } from "./copy";
import type { IntakeTotals, IntakeView } from "./graded";
import { Lineage } from "./Lineage";

const STARS = [1, 2, 3] as const;

const of = (k: { passed: number; total: number }): string => `${k.passed}/${k.total}`;

/** One star's evidence, from totals only (scenario §6: hidden totals only). */
export function evidence(totals: IntakeTotals, star: StarNo): string {
  const { byKind, store } = totals;
  switch (star) {
    case 1:
      return GRADE_VI.evidence1(
        totals.passed,
        totals.total,
        of(byKind.visible),
        of(byKind.hidden),
        of(byKind.trap),
      );
    case 2:
      return GRADE_VI.evidence2(store.count, store.secondAdded, store.validCount, store);
    case 3:
      return GRADE_VI.evidence3(of(byKind.trap), store.unmaskedPii);
  }
}

const starOf = (g: IntakeView["grade"], star: StarNo): boolean =>
  star === 1 ? g.s1 : star === 2 ? g.s2 : g.s3;

/**
 * The result of Chấm sao (intake-gate.md §7, §8): the stars in icons and words, each star's
 * verdict with its rule and the sums behind it, the librarian's reading of the store, and the
 * lineage of the failed cases behind a disclosure. Never a hidden or trap case's text: the
 * client has none, and the lineage names those cases by number only.
 */
export function IntakeGrade({
  view,
  repeat,
  stale,
  quiet,
  headingRef,
}: {
  view: IntakeView;
  /** The same pipeline was graded before: same result, not counted for hint 3. */
  repeat: boolean;
  /** The pipeline changed since: this result is the previous one's. */
  stale: boolean;
  /** Projector: nothing was saved. */
  quiet: boolean;
  headingRef: Ref<HTMLHeadingElement>;
}): ReactElement {
  const { grade, totals, diagnosis, lineage, praise } = view;
  const raw = { 1: grade.s1, 2: grade.raw.s2, 3: grade.raw.s3 } as const;
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div data-intake-grade="" className="mt-6 max-w-prose">
      {stale && (
        <p data-intake-stale="" className="mb-2 text-sm text-fg-muted">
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
          <p data-intake-win="" className="mt-2">
            <span className="font-semibold">{NPC_VI.librarian.name}:</span> {GRADE_VI.win(praise)}
          </p>
        )}
      </div>

      <ol className="mt-4 space-y-3">
        {STARS.map((star) => {
          const ok = starOf(grade, star);
          return (
            <li
              key={star}
              data-intake-star={star}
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
              <p data-intake-evidence={star} className="mt-1 text-sm text-fg-muted tabular-nums">
                {evidence(totals, star)}
              </p>
              {star > 1 && !grade.s1 && (
                <p className="mt-1 text-sm text-fg-muted">
                  {raw[star] ? GRADE_VI.metNeedsS1 : GRADE_VI.needsS1}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {repeat && (
        <p data-intake-regrade="" className="mt-3 text-sm text-fg-muted">
          {GRADE_VI.regrade}
        </p>
      )}
      {quiet && <p className="mt-3 text-sm text-fg-muted">{GRADE_VI.projector}</p>}

      {(grade.stars < 3 || diagnosis.length > 0) && (
        <figure
          data-intake-diagnosis=""
          className="mt-6 rounded-md border border-line bg-surface p-4"
        >
          <figcaption className="text-sm font-bold">{GRADE_VI.diagnosisHeading}</figcaption>
          <ul className="mt-2 space-y-2">
            {diagnosis.map((line) => (
              <li key={line.kind} data-intake-diagnosis-line={line.kind}>
                {line.text}
              </li>
            ))}
            {diagnosis.length === 0 && (
              <li data-intake-diagnosis-line="quiet">{GRADE_VI.quiet(lineage.length > 0)}</li>
            )}
          </ul>
        </figure>
      )}

      <div className="mt-6">
        <button
          type="button"
          data-intake-lineage-toggle=""
          aria-expanded={open}
          aria-controls={`${id}-lineage`}
          onClick={() => setOpen((o) => !o)}
          className={buttonClass("secondary", "motion-reduce:transition-none")}
        >
          {open ? LINEAGE_VI.close : LINEAGE_VI.open}
        </button>
        <div id={`${id}-lineage`} hidden={!open}>
          <Lineage rows={lineage} on={view.on} />
        </div>
      </div>
    </div>
  );
}
