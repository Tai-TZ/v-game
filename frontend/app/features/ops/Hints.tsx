import { useEffect, useRef, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";

import { GRADE_VI, HINTS_VI, VARIANT_VI } from "./copy";
import { evidence } from "./GradePanel";
import { failsAt, nextHint, targetStar, type OpsRecord } from "./ladder";
import type { VariantRun } from "./nights";

/**
 * The hint ladder (rush-hour.md §8, N16): after the first grade, hint 1 opens on request; each
 * next one waits for a knob change that re-ran the sample seed, and hint 3, the worked example,
 * also for three failed grades at the target star on three different configurations (overview
 * §4 rule 5). The variant night follows hint 3. Each lock says what opens it.
 *
 * Hidden on the projector (lesson plan R3), the variant with it: hints are the pairs' to open.
 */
export function Hints({
  record,
  variantRun,
  onOpen,
  onVariant,
}: {
  record: OpsRecord;
  /** The variant night's last run on this page, if any. */
  variantRun: VariantRun | null;
  onOpen: () => void;
  onVariant: () => void;
}): ReactElement {
  const star = targetStar(record);
  const next = nextHint(record);
  const opened = record.hintsOpened;
  // Focus follows a hint the learner just opened, so the button that moved on is not lost.
  const [asked, setAsked] = useState(false);
  const lastRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (asked) lastRef.current?.focus();
  }, [asked, opened]);

  const lock =
    star === null || opened === 3
      ? null
      : opened === 1 && next === null
        ? HINTS_VI.lock2
        : opened === 2 && next === null
          ? HINTS_VI.lock3(star, Math.min(failsAt(record, star), 3))
          : null;

  return (
    <section
      aria-labelledby="ops-hints"
      data-ops-hints=""
      className="mt-8 max-w-prose rounded-md border border-line p-4 chieu:hidden"
    >
      <h2 id="ops-hints" className="text-lg font-semibold">
        {HINTS_VI.heading}
      </h2>
      <p className="mt-1 text-sm text-fg-muted">
        {star === null ? HINTS_VI.done : HINTS_VI.lede(star)}
      </p>
      {opened > 0 && (
        <ol className="mt-3 space-y-3">
          {HINTS_VI.texts.slice(0, opened).map((text, index) => (
            <li
              key={index}
              ref={index === opened - 1 ? lastRef : undefined}
              tabIndex={-1}
              data-ops-hint={index + 1}
            >
              <span className="font-semibold">{HINTS_VI.label(index + 1)}: </span>
              {text}
            </li>
          ))}
        </ol>
      )}
      {next !== null && (
        <button
          type="button"
          data-ops-hint-open=""
          onClick={() => {
            setAsked(true);
            onOpen();
          }}
          className={buttonClass("secondary", "mt-3 motion-reduce:transition-none")}
        >
          {HINTS_VI.open(next)}
        </button>
      )}
      {lock && (
        <p data-ops-hint-lock="" className="mt-3 text-sm text-fg-muted">
          {lock}
        </p>
      )}

      {opened === 3 && record.variant && (
        <div data-ops-variant="" className="mt-6 border-t border-line pt-4">
          <h3 className="font-semibold">{VARIANT_VI.heading}</h3>
          <p className="mt-1 text-sm">{VARIANT_VI.body(record.variant.star)}</p>
          {record.variant.passed && (
            <p className="mt-1 text-sm text-fg-muted">{VARIANT_VI.passedBefore}</p>
          )}
          <button
            type="button"
            data-ops-variant-run=""
            onClick={onVariant}
            className={buttonClass("secondary", "mt-3 motion-reduce:transition-none")}
          >
            {VARIANT_VI.button}
          </button>
          <div role="status" className="mt-3 text-sm">
            {variantRun && (
              <>
                <p
                  data-ops-variant-result={variantRun.passed ? "pass" : "fail"}
                  className="font-semibold"
                >
                  {variantRun.passed
                    ? VARIANT_VI.pass(variantRun.star)
                    : VARIANT_VI.fail(variantRun.star)}
                </p>
                <p className="mt-1 text-fg-muted tabular-nums">
                  {GRADE_VI.star(variantRun.star)}: {evidence(variantRun.totals, variantRun.star)}
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
