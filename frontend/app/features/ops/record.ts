import { useRef, useState } from "react";

import { useProjector } from "~/features/projector/projector";

import { emptyRecord, type OpsRecord } from "./ladder";
import { readOps, saveOps } from "./storage";

/**
 * A zone level's record (`ladder.ts`): from this browser's storage under `vg.ops.v1.<level>`, and
 * saved on every change, except on the projector (`?chieu=1`), where it lives in memory only. A
 * page that opened on the projector stays quiet even if the mode is left: its record is the
 * room's demo.
 */
export function useOpsRecord(levelId: string) {
  const projector = useProjector().on;
  const [startedQuiet] = useState(projector);
  const quiet = projector || startedQuiet;
  const [record, setRecord] = useState<OpsRecord>(() => (quiet ? emptyRecord() : readOps(levelId)));
  // The latest record, so an update never builds on a stale render's copy (two changes in one
  // tick); saving stays in the event, out of React's (possibly repeated) state updater.
  const latest = useRef(record);
  const commit = (update: (current: OpsRecord) => OpsRecord) => {
    const next = update(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setRecord(next);
    if (!quiet) saveOps(levelId, next);
  };
  return { record, commit, quiet };
}
