import { useCallback, useRef, useState } from "react";

import { parseRecorded, recordedUrl, replayRecorded } from "./recorded";
import type { RunView } from "./run";
import type { PublicLevel } from "./schema";

/** The level's recorded run off the site's files; null when it is missing, stale or another's. */
async function loadRecorded({ id, version }: PublicLevel): Promise<RunView | null> {
  let raw: unknown;
  try {
    // No status check: `parseRecorded` is the one gate, and an error page is not a log --
    // it either fails to parse as JSON here or fails the contract there.
    raw = await (await fetch(recordedUrl(id), { headers: { Accept: "application/json" } })).json();
  } catch {
    return null;
  }
  const log = parseRecorded(id, version, raw);
  return (log && replayRecorded(log)) ?? null;
}

/**
 * N4: the level's recorded run, fetched the first time the player asks for it.
 *
 * It comes off a static file rather than the API on purpose: it is what covers the minute a
 * sleeping Render takes to wake (X9), so it must not need the API to be awake. A log that is
 * missing, stale or some other level's leaves `run` null -- the level is still playable, it
 * just opens without the replay, and the next press asks again.
 */
export function useRecordedRun(level: PublicLevel) {
  const [run, setRun] = useState<RunView | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const asked = useRef(false);
  /** The run once it is in, so a second press can say "it is here" without a second fetch. */
  const shown = useRef<RunView | null>(null);
  /** The recorded run, or null when it could not be had. */
  const show = useCallback(async (): Promise<RunView | null> => {
    if (asked.current) return shown.current;
    asked.current = true;
    setLoading(true);
    setFailed(false); // so a second failure is said again, not only the first
    const replayed = await loadRecorded(level);
    asked.current = replayed !== null;
    shown.current = replayed;
    setLoading(false);
    setFailed(replayed === null);
    setRun(replayed);
    return replayed;
  }, [level]);
  return { run, failed, loading, show };
}
