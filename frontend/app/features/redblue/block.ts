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
