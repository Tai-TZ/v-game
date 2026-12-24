import { useEffect, useRef, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";

import { failsAt, nextHint, targetStar, type OpsRecord, type StarNo } from "./ladder";
import { SIM_HINTS_VI } from "./simCopy";

/** A level's three hints, and what the locks on the second and the third wait for. */
export interface LadderCopy {
  texts: readonly string[];
  lock2: string;
  lock3: (star: number, fails: number) => string;
}

/** A level's variant copy (overview §4 rule 5: the exercise after the worked example). */
export interface VariantCopy {
  heading: string;
  body: (star: number) => string;
  button: string;
  pass: (star: number) => string;
  fail: (star: number) => string;
}

/** The variant's last run on the page: its verdict and the star's evidence, totals only. */
export interface VariantShown {
  star: StarNo;
  passed: boolean;
  evidence: string;
}

/**
 * The zone's hint ladder (rush-hour.md §8, control-room.md §6, N16), level-neutral: after the
 * first grade, hint 1 opens on request; each next one waits for a change that re-ran the sample,
 * and hint 3, the worked example, also for three failed grades at the target star on three
 * different configurations (overview §4 rule 5; `ladder.ts`). The variant follows hint 3. Each
 * lock says what opens it.
 *
 * Hidden on the projector (lesson plan R3), the variant with it: hints are the pairs' to open.
 */
export function HintLadder({
  record,
  copy,
  variantCopy,
  starLabel,
  variantRun,
  onOpen,
  onVariant,
}: {
  record: OpsRecord;
  copy: LadderCopy;
  variantCopy: VariantCopy;
  starLabel: (n: number) => string;
  /** The variant's last run on this page, if any. */
  variantRun: VariantShown | null;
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
        ? copy.lock2
        : opened === 2 && next === null
          ? copy.lock3(star, Math.min(failsAt(record, star), 3))
          : null;

  return (
    <section
      aria-labelledby="ops-hints"
      data-ops-hints=""
      className="max-w-prose vg-card p-4 chieu:hidden"
    >
      <h2 id="ops-hints" className="text-lg font-semibold">
        {SIM_HINTS_VI.heading}
      </h2>
      <p className="mt-1 text-sm text-fg-muted">
        {star === null ? SIM_HINTS_VI.done : SIM_HINTS_VI.lede(star)}
      </p>
      {opened > 0 && (
        <ol className="mt-3 space-y-3">
          {copy.texts.slice(0, opened).map((text, index) => (
            <li
              key={index}
              ref={index === opened - 1 ? lastRef : undefined}
              tabIndex={-1}
              data-ops-hint={index + 1}
            >
              <span className="font-semibold">{SIM_HINTS_VI.label(index + 1)}: </span>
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
          {SIM_HINTS_VI.open(next)}
        </button>
      )}
      {lock && (
        <p data-ops-hint-lock="" className="mt-3 text-sm text-fg-muted">
          {lock}
        </p>
      )}

      {opened === 3 && record.variant && (
        <div data-ops-variant="" className="mt-6 border-t border-line pt-4">
          <h3 className="font-semibold">{variantCopy.heading}</h3>
          <p className="mt-1 text-sm">{variantCopy.body(record.variant.star)}</p>
          {record.variant.passed && (
            <p className="mt-1 text-sm text-fg-muted">{SIM_HINTS_VI.variantPassed}</p>
          )}
          <button
            type="button"
            data-ops-variant-run=""
            onClick={onVariant}
            className={buttonClass("secondary", "mt-3 motion-reduce:transition-none")}
          >
            {variantCopy.button}
          </button>
          <div role="status" className="mt-3 text-sm">
            {variantRun && (
              <>
                <p
                  data-ops-variant-result={variantRun.passed ? "pass" : "fail"}
                  className="font-semibold"
                >
                  {variantRun.passed
                    ? variantCopy.pass(variantRun.star)
                    : variantCopy.fail(variantRun.star)}
                </p>
                <p className="mt-1 text-fg-muted tabular-nums">
                  {starLabel(variantRun.star)}: {variantRun.evidence}
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
