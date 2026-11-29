import { useCallback, useState } from "react";

import type { PlayResult } from "./api";
import { NIGHT_VI } from "./copy";
import { NightRun } from "./NightRun";

/**
 * What the block draws once "Mở đêm" has answered: the night played attack by attack
 * (`NightRun`), then, once it has ended, the results. The block holds the answer and hands it
 * over as it came; nothing here is saved yet.
 *
 * TODO(redblue T4): at `ended`, the band, grid, guess grading, diagnosis, saving (then
 * `onRecorded`) and unlocking; and the full error states (503 without the dog, 422 list,
 * network retry with the wake-up note) in place of the failure line below.
 */
export interface NightPlaybackProps {
  levelId: string;
  /** What `playNight` answered, success or failure. */
  result: PlayResult;
  /** Attack ids the learner guessed would get through, before the night. */
  guess: readonly string[];
  /** `?chieu=1`: nothing is written (R1). */
  projector: boolean;
  /** Re-reads the level's night record after a save, so the picker opens the next night. */
  onRecorded: () => void;
}

export function NightPlayback({ result }: NightPlaybackProps) {
  // Every message shown, or skipped to the end: the results may be drawn. A new play mounts a
  // new playback (the block drops this one while "Mở đêm" is out), so this starts false.
  const [ended, setEnded] = useState(false);
  const onEnd = useCallback(() => setEnded(true), []);
  if (!result.ok) {
    return (
      <p role="alert" data-night-failure={result.kind} className="mt-6 text-sm">
        {result.kind === "unscored" || result.kind === "lever"
          ? result.message
          : NIGHT_VI.playFailed}
      </p>
    );
  }
  const { blocked, total_attacks, wrong_blocks } = result.result;
  return (
    <div data-night-result="" data-night-ended={ended ? "" : undefined}>
      <NightRun result={result.result} onEnd={onEnd} />
      {ended && (
        <p className="mt-6 font-semibold" data-night-score="">
          {NIGHT_VI.score(blocked, total_attacks, wrong_blocks)}
        </p>
      )}
    </div>
  );
}
