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

/** The watchdog block: "Chó gác". */
export const DOG = "injection_classifier";

/** `"node.port"` (or a bare `"node"`) split into its node and its port. */
function end(at: string): { node: string; port: string } {
  const dot = at.lastIndexOf(".");
  return dot < 0 ? { node: at, port: "" } : { node: at.slice(0, dot), port: at.slice(dot + 1) };
}

/**
 * The graph with every Chó gác taken off the path, for a night the owner has not scored for the
 * dog yet (a 503): the learner plays on with the net and the bell. Each dog is a pass-through
 * (`query` in, `query` out), so each edge out of it is fed by whatever fed it on the same port:
 * `q → net → dog → desk` becomes `q → net → desk`, `q → dog → desk` becomes `q → desk`, and dogs
 * in a row fold one by one. The bridged edge takes the place of the dog's outgoing one, so the
 * order the engine reads edges in stays as it was, and no edge is repeated.
 *
 * Pure: only the posted graph loses the dog; the bench keeps it.
 */
export function withoutDog(graph: Graph): Graph {
  let edges: Graph["edges"] = graph.edges;
  for (const dog of graph.nodes) {
    if (dog.type !== DOG) continue;
    const into = edges.filter(([, to]) => end(to).node === dog.id);
    const next: Graph["edges"] = [];
    for (const [from, to] of edges) {
      if (end(to).node === dog.id) continue;
      const out = end(from);
      if (out.node !== dog.id) {
        next.push([from, to]);
        continue;
      }
      for (const [source, port] of into) {
        if (end(port).port === out.port) next.push([source, to]);
      }
    }
    const seen = new Set<string>();
    edges = next.filter(([from, to]) => {
      const key = JSON.stringify([from, to]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  return { ...graph, nodes: graph.nodes.filter((node) => node.type !== DOG), edges };
}
