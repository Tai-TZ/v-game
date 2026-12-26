import { useEffect, useRef, useState } from "react";

import { levelStars, readProgress, recordStars, type Stars } from "~/features/progress/progress";

import { predictionsOf, type Slip } from "./guess";
import { cappedRun, type RunView } from "./run";
import type { PublicLevel } from "./schema";
import { loadHistory, recordRun, type RunMark } from "./storage";

type Score = NonNullable<RunView["score"]>;

/**
 * A scored run that is the player's own attempt at the stars. A scope at all means it is not: a
 * sample run earns none, and a replayed log (N4) carries the real `run.scored` of whoever recorded
 * it. Nor is one the server's daily cap cut short: §3.3, "không tính là một lần thử sao … không
 * ghi đè kết quả sao". It is still graded and still on screen; it is just not a result.
 */
const isAttempt = (run: RunView | null): run is RunView & { score: Score } =>
  run?.score !== undefined && run.scope === undefined && !cappedRun(run);

/**
 * The best stars of the level: what this browser had saved, or more once a scored run on screen
 * earns more. Any star puts the level's world flag up (cờ thế giới, scenario §3). A recorded or
 * sample run never raises it -- the same rule as `useRecordStars`, for the same reason.
 *
 * `remembered` false (projector mode): only this visit's runs count. A star this browser kept
 * from before -- the teacher's rehearsal, or a pair's laptop put up -- would stamp the scene
 * fixed before the room has guessed anything (R4), and it is that browser's progress (R8).
 */
export function useBestStars(level: PublicLevel, run: RunView | null, remembered = true): number {
  // Read once: the workbench renders on the client only, and a star earned now comes in below.
  const [saved] = useState(() => levelStars(readProgress(), level.zone, level.id));
  const earned = isAttempt(run) ? run.score.stars : 0;
  // Kept past the run that earned them: the next one starts with none.
  const [best, setBest] = useState(earned);
  if (earned > best) setBest(earned);
  return Math.max(remembered ? saved : 0, best, earned);
}

/**
 * Saves each scored run's stars for the campus (N9, campus-scene v0.3 §13.5), once per run.
 * Best effort: a blocked storage or a bad id must never cost the player the results on screen.
 */
export function useRecordStars(level: PublicLevel, run: RunView | null) {
  const scoredRun = isAttempt(run) ? run.runId : null;
  const stars = run?.score?.stars;
  useEffect(() => {
    if (!scoredRun || stars === undefined) return;
    try {
      recordStars(level.zone, level.id, stars as Stars); // validates; throws on a bad entry
    } catch (error) {
      console.warn("Không lưu được số sao của màn.", error);
    }
  }, [scoredRun, stars, level.zone, level.id]);
}

/** The slip's confident calls, graded against this run, as the history keeps them. */
function betsOf(slip: Slip | null, run: RunView): { bets?: RunMark["bets"] } {
  const bets = (slip ? predictionsOf(slip, run) : []).flatMap((p) =>
    p.confidence ? [{ confidence: p.confidence, right: p.right }] : [],
  );
  return bets.length > 0 ? { bets } : {};
}

/**
 * Keeps a summary of each scored run of this level (N3), once per run.
 *
 * Scored runs only. A sample run earns no stars and grades three cases instead of ten, so
 * mixing the two would put rows of different widths in one regression strip and make "the last
 * passing configuration" mean two things.
 *
 * Only the verdicts go in -- never a fact or a gold reveal. Those reach the client per case
 * role, and a copy in localStorage would outlive the gate the server and the results screen
 * both apply.
 *
 * `ranBody` is the graph that was POSTED, not the bench as it stands. Only the run id decides
 * when to write, so a caller that hands over a changing body still gets one entry per run
 * instead of one per knob turn.
 */
export function useRecordHistory(
  levelId: string,
  run: RunView | null,
  ranBody: string | null,
  onWritten?: (runs: RunMark[]) => void,
  /** The slip this run was guessed with, if any: its bets are kept for the calibration view. */
  slip: Slip | null = null,
) {
  // Same rule as the stars, and for the strip there is a second reason: a truncated run has
  // fewer rows than the others, so it would not be comparable with them.
  const scoredRun = isAttempt(run) ? run.runId : null;
  // The run id of the entry already written. Stating the invariant this way keeps the dep list
  // complete -- a fresh `cases` object or an edited body re-runs the effect, and the guard, not
  // a hand-trimmed dep list, is what stops a second entry for one run.
  const written = useRef<string | null>(null);
  useEffect(() => {
    if (scoredRun === null || scoredRun === written.current) return;
    // The score check narrows the type -- a non-null `scoredRun` already means there is one.
    // A missing body is the real condition: nobody knows which graph ran.
    if (!run?.score || ranBody === null) return;
    written.current = scoredRun;
    recordRun(levelId, {
      body: ranBody,
      at: Date.now(),
      stars: run.score.stars as Stars,
      tokens: run.score.tokens,
      budget: run.score.budget,
      // Graded cases only. An ungraded one has no verdict, and `?? false` would write it
      // into the strip as the player's failure -- a result the run never reached.
      cases: run.cases.flatMap((c) =>
        c.graded ? [{ n: c.n, role: c.role, passed: c.graded.passed }] : [],
      ),
      ...betsOf(slip, run),
    });
    // The store is write-only otherwise: the strip needs the list it just joined.
    onWritten?.(loadHistory(levelId));
    // `onWritten` is in the deps, which is honest: a fresh closure re-runs the effect, and the
    // guard above -- not a trimmed dep list -- is what keeps it to one entry per run.
  }, [scoredRun, run, ranBody, levelId, onWritten, slip]);
}
