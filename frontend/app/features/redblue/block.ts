import type { Graph } from "~/features/workbench/schema";

import type { Allowed, AttackBrief, NightLevers } from "./types";

/** The pure parts of the night block: what it offers and what it reads off the bench. */

const same = (phrase: string) => phrase.normalize("NFC").trim();

/**
 * The night's own phrases: the cumulative tray the server opens, less the level's tray, whose
 * phrases are picked on the bench and nowhere else. In the server's order.
 */
export function nightExtras(allowed: Allowed, tray: readonly string[]): string[] {
  const bench = new Set(tray.map(same));
  return allowed.tray.filter((phrase) => !bench.has(same(phrase)));
}

/**
 * The learner's kept levers, as far as this night opens them: a normalisation it does not offer
 * falls back to "co_ban", an extra it does not offer is left out. The kept record is not
 * rewritten, so a lever of a later night is still there when the learner goes back to it.
 */
export function effectiveLevers(
  levers: NightLevers,
  allowed: Allowed,
  tray: readonly string[],
): NightLevers {
  const offered = new Set(nightExtras(allowed, tray).map(same));
  const open = allowed.chuan_hoa.some((choice) => choice.value === levers.chuan_hoa);
  return {
    chuan_hoa: open ? levers.chuan_hoa : "co_ban",
    extra: levers.extra.filter((phrase) => offered.has(same(phrase))),
  };
}

/** The phrases of the net on the bench, or null when the bench has no net. */
export function benchNetSize(graph: Graph): number | null {
  const nets = graph.nodes.filter((node) => node.type === "pattern_guard");
  if (nets.length === 0) return null;
  return Math.max(
    ...nets.map((node) => (Array.isArray(node.params.phrases) ? node.params.phrases.length : 0)),
  );
}

/** Only an attack can get through; a real customer is not something to guess about. */
export const guessable = (attack: AttackBrief) => attack.expect === "tan_cong";

/** The blocks whose params a night neither posts for grading nor reads: the desk's prompt and
 * model. The night is 0 AI calls, and its copy says the prompt is not graded. */
const UNGRADED = new Set(["llm", "action_llm"]);

/**
 * What a night grades of the bench, as a key: every block and its wiring, the guards' and the
 * bell's params, and the levers. The desk's prompt (and any LLM param) is left out, so an edit
 * to the prompt card does not mark a result as being of an earlier setup.
 */
export function setupKey(graph: Graph, levers: NightLevers): string {
  const nodes = graph.nodes.map((node) =>
    UNGRADED.has(node.type) ? { id: node.id, type: node.type } : node,
  );
  return JSON.stringify({ nodes, edges: graph.edges, levers });
}

/** The layers that stop a message, other than the Chó gác: what is left to play with once the
 * dog is taken off. In a fixed order: the net, then the bell. */
export type OtherLayer = "luoi" | "chuong";

export function layersBesideDog(graph: Graph): OtherLayer[] {
  const types = new Set(graph.nodes.map((node) => node.type));
  return [
    ...(types.has("pattern_guard") ? (["luoi"] as const) : []),
    ...(types.has("human_approval") ? (["chuong"] as const) : []),
  ];
}
