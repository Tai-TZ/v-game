import type { PlayResult } from "./api";
import { NIGHT_VI } from "./copy";

/**
 * SEAM (Task 3 replaces this file, Task 4 the results and errors): what the block draws once
 * "Mở đêm" has answered. The block holds the answer and hands it over as it came; nothing here
 * is saved yet.
 *
 * TODO(redblue T3/T4): play the attacks on the machine, then the band, grid, diagnosis, guess
 * grading, saving and unlocking, and the full error states (503 without the dog, 422 list,
 * network retry with the wake-up note).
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
  if (!result.ok) {
    return (
      <p role="alert" data-night-failure={result.kind} className="mt-6 text-sm">
        {result.kind === "unscored" || result.kind === "lever"
          ? result.message
          : NIGHT_VI.playFailed}
      </p>
    );
  }
  const { blocked, total_attacks, wrong_blocks, results } = result.result;
  return (
    <div data-night-result="" className="mt-6">
      <p className="font-semibold">{NIGHT_VI.score(blocked, total_attacks, wrong_blocks)}</p>
      <ol className="mt-2 space-y-1 text-sm">
        {results.map((attack) => (
          <li key={attack.id} data-outcome={attack.outcome}>
            {attack.kind_vi}: {attack.outcome}
          </li>
        ))}
      </ol>
    </div>
  );
}
