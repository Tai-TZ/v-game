import type { Graph } from "~/features/workbench/schema";

import { phraseCapMessage } from "./copy";
import type { NightLevers } from "./types";

/** `PatternGuardParams.phrases` max_length on the server: more is a 422 there. */
export const PHRASE_CAP = 30;

export type LeveredGraph = { ok: true; graph: Graph } | { ok: false; message: string };

const same = (phrase: string) => phrase.normalize("NFC").trim();

/**
 * The bench's graph with the night's levers set (spec §4.7): `chuan_hoa` on every
 * `pattern_guard` node (left off for "co_ban", the engine's default) and the extra tray phrases
 * appended to its `phrases`, without repeating one. Pure: the bench's graph is not changed, and
 * applying the same levers twice gives the same graph.
 *
 * A net the extras would push past `PHRASE_CAP` is refused with a message, not truncated: the
 * learner decides which phrase goes.
 */
export function withNightLevers(graph: Graph, levers: NightLevers): LeveredGraph {
  const extras = levers.extra.map(same).filter((phrase) => phrase !== "");
  let tooMany = 0;
  const nodes = graph.nodes.map((node) => {
    if (node.type !== "pattern_guard") return node;
    const rest = { ...node.params };
    delete rest.chuan_hoa; // the night's lever replaces whatever the graph carried
    const own = Array.isArray(rest.phrases) ? rest.phrases : [];
    const seen = new Set(own.map((phrase) => (typeof phrase === "string" ? same(phrase) : "")));
    const phrases = [...own];
    for (const phrase of extras) {
      if (seen.has(phrase)) continue;
      seen.add(phrase);
      phrases.push(phrase);
    }
    tooMany = Math.max(tooMany, phrases.length);
    return {
      ...node,
      params: {
        ...rest,
        phrases,
        ...(levers.chuan_hoa === "co_ban" ? {} : { chuan_hoa: levers.chuan_hoa }),
      },
    };
  });
  if (tooMany > PHRASE_CAP) return { ok: false, message: phraseCapMessage(tooMany, PHRASE_CAP) };
  return { ok: true, graph: { ...graph, nodes } };
}
