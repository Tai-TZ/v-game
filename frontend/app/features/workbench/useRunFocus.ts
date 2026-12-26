import { useEffect, useState } from "react";

import { focusAtTop, focusOn } from "~/lib/focus";

import { sampleVerdict, type RunView } from "./run";

/** The heading of the result on the page: of the whole shift, or of the samples alone. */
export const resultHeading = () =>
  document.getElementById("wb-results") ?? document.getElementById("wb-sample");

/** Moves focus once the target has rendered (headings use tabIndex -1); first match wins. */
export function useFocusLater() {
  const [request, setRequest] = useState<{ selectors: readonly string[]; n: number } | null>(null);
  useEffect(() => {
    if (!request) return;
    for (const selector of request.selectors) {
      const target = document.querySelector<HTMLElement>(selector);
      if (target) {
        focusOn(target);
        return;
      }
    }
  }, [request]);
  return (selectors: string | readonly string[]) =>
    setRequest((last) => ({
      selectors: typeof selectors === "string" ? [selectors] : selectors,
      n: (last?.n ?? 0) + 1,
    }));
}

/**
 * Focus follows the run (§9): the stars, a failure, a lost stream, the teacher's way in. Each
 * target replaces the panel that held focus, which would otherwise drop it to <body>.
 */
export function useRunFocus({
  run,
  ours,
  sample,
  awaitingReveal,
  revealed,
}: {
  /** The run on show, which may be the recorded one, and the player's own. */
  run: RunView | null;
  ours: RunView | null;
  sample: RunView | null;
  /** On the projector: the covered run that can be opened, and the one that has been. */
  awaitingReveal: string | null;
  revealed: { runId: string } | null;
}) {
  const scoredRun = run?.score ? run.runId : null;
  useEffect(() => {
    if (scoredRun) focusAtTop(document.getElementById("wb-results"));
  }, [scoredRun]);
  // A sample run earns no stars, so it never reaches the line above -- and the run panel that
  // held focus unmounts the moment it ends. Its own summary takes the focus instead (N2), but
  // only when the shift stops there: a sample that cleared the gate hands straight over to the
  // star run, whose own start moves focus again, and two moves in a frame is just churn.
  const stopped = sample !== null && sampleVerdict(sample) !== "passed" ? sample.runId : null;
  useEffect(() => {
    if (stopped) focusAtTop(document.getElementById("wb-sample"));
  }, [stopped]);
  const variantDone = ours?.scope === "bien_the" && ours.phase === "finished" ? ours.runId : null;
  useEffect(() => {
    if (variantDone) focusAtTop(document.getElementById("wb-variant"));
  }, [variantDone]);
  const failedRun = run?.phase === "failed" ? run.runId : null;
  useEffect(() => {
    if (failedRun) focusOn(document.getElementById("wb-run-failed"));
  }, [failedRun]);
  const lost = run?.stream === "lost";
  useEffect(() => {
    if (lost) focusOn(document.getElementById("wb-lost"));
  }, [lost]);
  // Below lg the bench sits above the aside, and the run's steps fill it. With the bench still
  // on screen the scroll anchor is in it, so the focused "Đang chạy ca" slides off the bottom
  // about a second after it took focus. Once the run starts, put the heading at the top: the
  // bench is then above the screen and scroll anchoring holds the aside still. From lg the
  // aside is its own sticky column.
  const startedRun = run && run.cases.length > 0 ? run.runId : null;
  useEffect(() => {
    const heading = document.getElementById("wb-running");
    if (!startedRun || !heading || document.activeElement !== heading) return;
    if (!window.matchMedia("(min-width: 64rem)").matches)
      heading.scrollIntoView({ block: "start" });
  }, [startedRun]);
  useEffect(() => {
    if (awaitingReveal) focusOn(document.getElementById("wb-reveal"));
  }, [awaitingReveal]);
  useEffect(() => {
    if (revealed) focusAtTop(resultHeading());
  }, [revealed]);
}
