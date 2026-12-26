import { useEffect, useState } from "react";

import { previewRetrieval } from "./api";
import type { Fact, PublicLevel } from "./schema";
import { parseViz, vizUrl, type VizData } from "./vizData";

/**
 * N22: the level's static visualisation data (N21), loaded unprompted.
 *
 * It is the free deterministic preview, so by the time the player drags the blade the strip has
 * to be able to redraw without asking anyone. Null leaves the level playable without it.
 */
export function useStaticViz(level: PublicLevel): VizData | null {
  const [data, setData] = useState<VizData | null>(null);
  useEffect(() => {
    // An AbortController rather than an "is it still mounted" flag: leaving the level should
    // drop the request, not just its answer.
    const stop = new AbortController();
    void (async () => {
      try {
        const response = await fetch(vizUrl(level.id), {
          headers: { Accept: "application/json" },
          signal: stop.signal,
        });
        setData(parseViz(level.id, level.version, await response.json()));
      } catch {
        /* gone, offline, or not JSON: the level plays without the strip */
      }
    })();
    return () => {
      stop.abort();
    };
  }, [level.id, level.version]);
  return data;
}

/** A range drag fires per step; one picture per settled knob is the point. */
const PREVIEW_DEBOUNCE_MS = 250;

/**
 * The retrieval preview behind the dome (vom-sao-v0.1 §4 phase 2). Debounced, because a range
 * input fires on every step of a drag and the point is one picture per settled knob, not sixty.
 * A failed preview is simply no preview: the bench never waits on it and never reports it.
 */
export function usePreview(
  levelId: string,
  caseId: string | null,
  body: string,
  wanted: boolean,
): Readonly<Record<string, Extract<Fact, { kind: "retrieved" }>>> | null {
  // Stored with the bench and case it describes, so a result can never outlive them. Held as
  // free-floating state, it went on being drawn after the knob moved: the dome kept the old
  // pull and printed its cosines beside a slot already reading the new value -- a quarter of a
  // second on a warm API, and the 33 s of a cold Render free instance.
  const [got, setGot] = useState<{
    key: string;
    nodes: Readonly<Record<string, Extract<Fact, { kind: "retrieved" }>>>;
  } | null>(null);
  const key = `${caseId ?? ""} ${body}`;
  useEffect(() => {
    if (!wanted || !caseId) return;
    let live = true;
    const drop = new AbortController();
    const timer = setTimeout(() => {
      void previewRetrieval(levelId, caseId, body, drop.signal).then((result) => {
        // Only a success is stored, and only under its own key. A failure needs no clearing --
        // the key already withholds another bench's picture -- and clearing would throw away a
        // result the player gets back the moment they undo the knob.
        if (live && result.ok) setGot({ key, nodes: result.nodes });
      });
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      drop.abort(); // a request already sent is work the instance can stop doing
    };
  }, [levelId, caseId, body, wanted, key]);
  // Derived, not cleared in the effect: setting state synchronously there cascades renders,
  // and a preview nobody wants -- or one for a bench that has moved on -- is not returned.
  return wanted && got?.key === key ? got.nodes : null;
}
