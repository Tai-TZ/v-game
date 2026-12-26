import { buttonClass } from "~/components/ui/button";

import { PROJECTOR_VI } from "./copy";
import type { RunView } from "./run";

/**
 * R4: a covered run the teacher can open. A finished run, and a failed one with anything graded:
 * a run scored and then failed (a report error, a stop) keeps its stars (run.ts), and without a
 * way in its rows said "Đã chấm" and its results stayed hidden for good. A run that failed
 * before grading anything has nothing to open; its failure shows as it is.
 */
export const revealable = (run: RunView) =>
  run.phase === "finished" ||
  (run.phase === "failed" &&
    (run.score !== undefined || run.cases.some((c) => c.graded !== undefined)));

/**
 * Lesson plan R4: the covered outcome and the one control that uncovers it. It takes focus when
 * the run ends, so the teacher's Space or Enter opens it without reaching for the mouse.
 */
export function RevealGate({ onReveal }: { onReveal: () => void }) {
  return (
    <section aria-labelledby="wb-reveal-title" className="mt-12 border-t border-line pt-8">
      <h2 id="wb-reveal-title" className="sr-only">
        {PROJECTOR_VI.reveal}
      </h2>
      <p className="max-w-prose text-fg-muted">{PROJECTOR_VI.revealNote}</p>
      <button
        id="wb-reveal"
        type="button"
        onClick={onReveal}
        className={buttonClass("primary", "mt-4")}
      >
        {PROJECTOR_VI.reveal}
      </button>
    </section>
  );
}
