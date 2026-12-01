import { useCallback, useEffect, useRef, useState } from "react";

import type { PlayResult } from "./api";
import type { HintApply } from "./applyHint";
import type { OtherLayer } from "./block";
import { NightFailure, NightResult } from "./NightResult";
import { NightRun } from "./NightRun";
import { saveNight } from "./storage";

/**
 * What the block draws once "Mở đêm" has answered: the night played attack by attack
 * (`NightRun`), then, once it has ended, the results (`NightResult`); or, for a night that did
 * not play, what went wrong and the way on (`NightFailure`).
 *
 * The play is recorded as soon as it arrives, not when the playback ends: a learner who skips,
 * or closes the tab halfway, keeps the record all the same. The block hears of it (`onRecorded`)
 * only at the end, so the picker does not open the next night while the night is still being
 * played out. The projector records nothing (R1).
 *
 * The element a landed play hands the focus to carries `data-night-landing`: the run's heading,
 * or the failure itself. The block decides whether to move it there.
 */
export interface NightPlaybackProps {
  levelId: string;
  /** The level's name, for the share card. */
  levelTitle: string;
  /** What `playNight` answered, success or failure. */
  result: PlayResult;
  /** Attack ids the learner guessed would get through, before the night. */
  guess: readonly string[];
  /**
   * `?chieu=1`: nothing is written, and no learner record or guess is shown (R1, R3). The block
   * draws the class round there (`ProjectorRound`), never this playback, so it passes false in
   * practice. It stays as the playback's own guard on R1: it keeps `saveNight`, the record read
   * in `NightResult` and the share card off a projector, whatever mounts this.
   */
  projector: boolean;
  /** The bench or the levers have moved on since this play: it is drawn dimmed. */
  stale: boolean;
  /** This play went out with the Chó gác taken off the posted graph. */
  withoutDog: boolean;
  /** The net and the bell, as far as the played graph had them: what is left without the dog. */
  layers: readonly OtherLayer[];
  /** Played from "Ca khó hôm nay" before the night opened: a held one offers no next night. */
  oneOff: boolean;
  /** Re-reads the level's night record after a save, so the picker opens the next night. */
  onRecorded: () => void;
  /** Plays the night again, as it went out (a server that did not answer). */
  onRetry: () => void;
  /** Plays the night again with the Chó gác taken off the posted graph (a 503). */
  onPlayWithoutDog: () => void;
  /** Opens night `n` (the one a held night opened). */
  onNext: (n: number) => void;
  /** "Áp dụng" on a way to stop it: absent on the projector, where nothing is changed. */
  apply?: HintApply | undefined;
}

export function NightPlayback({
  levelId,
  levelTitle,
  result,
  guess,
  projector,
  stale,
  withoutDog,
  layers,
  oneOff,
  onRecorded,
  onRetry,
  onPlayWithoutDog,
  onNext,
  apply,
}: NightPlaybackProps) {
  // Every message shown, or skipped to the end: the results may be drawn. A new play mounts a
  // new playback (the block drops this one while "Mở đêm" is out), so this starts false.
  const [ended, setEnded] = useState(false);
  const onEnd = useCallback(() => setEnded(true), []);

  const night = result.ok ? result.result : null;
  const saved = useRef<typeof night>(null);
  useEffect(() => {
    if (!night || projector || saved.current === night) return;
    saved.current = night;
    saveNight(levelId, night.n, night);
  }, [levelId, night, projector]);

  const told = useRef(false);
  useEffect(() => {
    if (!ended || projector || told.current) return;
    told.current = true;
    onRecorded();
  }, [ended, projector, onRecorded]);

  if (!result.ok) {
    return (
      <NightFailure
        failure={result}
        layers={layers}
        onRetry={onRetry}
        onPlayWithoutDog={onPlayWithoutDog}
      />
    );
  }
  return (
    <div
      data-night-result=""
      data-night-ended={ended ? "" : undefined}
      data-stale={stale ? "" : undefined}
      // Dimmed by colour only, not opacity: the text keeps its contrast; the note above says why.
      className={stale ? "grayscale" : undefined}
    >
      <NightRun result={result.result} onEnd={onEnd} />
      {ended && (
        <NightResult
          levelId={levelId}
          levelTitle={levelTitle}
          result={result.result}
          guess={guess}
          projector={projector}
          withoutDog={withoutDog}
          layers={layers}
          oneOff={oneOff}
          onNext={onNext}
          apply={apply}
        />
      )}
    </div>
  );
}
