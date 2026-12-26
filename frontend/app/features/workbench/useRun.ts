import { useEffect, useRef, useState, type Dispatch } from "react";

import { cancelRun, eventsUrl } from "./api";
import { frameAction, isActive, sampleVerdict, type RunAction, type RunView } from "./run";
import { EVENT_TYPES } from "./schema";

/** Opens the run's event stream; the browser reconnects with Last-Event-ID on its own (§6.2). */
export function useRunStream(runId: string | null, attempt: number, dispatch: Dispatch<RunAction>) {
  useEffect(() => {
    if (!runId) return;
    const source = new EventSource(eventsUrl(runId));
    let warned = false;
    for (const type of EVENT_TYPES) {
      source.addEventListener(type, (message: MessageEvent<string>) => {
        const action = frameAction(type, message.data, Number(message.lastEventId));
        if (action?.event.type !== type) {
          if (!warned) console.warn(`Sự kiện ${type} không đúng định dạng.`);
          warned = true;
        }
        if (!action) return;
        dispatch(action);
        const { type: kind } = action.event;
        if (kind === "run.finished" || kind === "run.failed") source.close();
      });
    }
    source.onopen = () => dispatch({ kind: "stream", state: "live" });
    source.onerror = () =>
      dispatch({
        kind: "stream",
        state: source.readyState === EventSource.CLOSED ? "lost" : "reconnecting",
      });
    return () => source.close();
  }, [runId, attempt, dispatch]);
}

/**
 * Leaving mid-run cancels it (§2.2): the server allows one run at a time, so an abandoned run
 * would burn AI calls nobody watches and answer 429 to everyone, the player included. Returns
 * `left`, true once the page is gone, so a POST that answers after that cancels its own run.
 */
export function useCancelOnLeave(run: RunView | null) {
  const active = useRef<string | null>(null);
  const left = useRef(false);
  useEffect(() => {
    active.current = run && isActive(run) ? run.runId : null;
  }, [run]);
  useEffect(() => {
    left.current = false;
    const cancel = () => {
      const runId = active.current;
      if (!runId) return;
      active.current = null;
      void cancelRun(runId, { keepalive: true });
    };
    window.addEventListener("pagehide", cancel);
    return () => {
      left.current = true;
      window.removeEventListener("pagehide", cancel);
      cancel();
    };
  }, []);
  return left;
}

/**
 * N2: Mở ca is one two-step run. The cheap sample run goes first; clearing its gate starts the
 * star run, once, on `ranBody` -- the graph that actually cleared it, not the bench as it
 * stands. A knob turned while the samples were running must not ride into the star run, and the
 * server only prices the second step at 7 calls when the two graphs are identical (§3.1).
 *
 * `samplesOnly`: the day's pool covered the samples and not the shift (roadmap-v0.4 §5.1), so the
 * button said "Thử 3 câu mẫu" and the samples are all the player asked for.
 */
export function useStarRunAfterSample(
  run: RunView | null,
  ranBody: string | null,
  start: (body: string) => void,
  samplesOnly = false,
) {
  const chained = useRef<string | null>(null);
  useEffect(() => {
    if (run === null || ranBody === null || samplesOnly) return;
    if (sampleVerdict(run) !== "passed" || chained.current === run.runId) return;
    chained.current = run.runId;
    start(ranBody);
  }, [run, ranBody, start, samplesOnly]);
}

/**
 * N2: the sample run that most recently finished, kept past the star run it opened.
 *
 * Its summary promises "run chấm sao đang chạy tiếp"; dropping it the moment that run starts
 * would make the sentence something nobody can read. A fresh Mở ca (run back to null) forgets
 * it, so one shift never shows the previous shift's samples.
 */
export function useLastSample(run: RunView | null): RunView | null {
  // Three stages, and the middle one is what a plain "remember the last sample" misses: a
  // second Mở ca resets the run rather than clearing it, so while its samples are running the
  // previous shift's "Cả 3 câu mẫu đạt" would still be sitting on screen.
  const stage = run === null ? "gone" : sampleVerdict(run) !== null ? "done" : run.scope;
  const [sample, setSample] = useState<RunView | null>(null);
  const [at, setAt] = useState<string | null>(null);
  // Adjusted during render, not in an effect: this is state derived from a change in the run,
  // not a system being synchronised, and an effect would commit the stale value for a frame
  // first. React re-runs the component before painting, so nobody sees the in-between.
  const key = `${run?.runId ?? ""}:${stage ?? "sao"}`;
  if (at !== key) {
    setAt(key);
    if (stage === "done") setSample(run);
    else if (stage !== undefined) setSample(null); // "gone", or a sample run still going
  }
  return sample;
}

/**
 * The player's latest run that is not a variant run: the attempt the hint ladder follows.
 * `variantId` names the variant run as soon as its POST answers -- before `run.started` brings
 * its scope, the reset run looks like any other.
 */
export function useLastAttempt(
  run: RunView | null,
  variantId: string | null = null,
): RunView | null {
  const [attempt, setAttempt] = useState<RunView | null>(null);
  const isVariant = run?.scope === "bien_the" || run?.runId === variantId;
  // Adjusted during render, as in useLastSample: derived from a change in the run.
  if (!isVariant && attempt !== run) setAttempt(run);
  return isVariant ? attempt : run;
}
