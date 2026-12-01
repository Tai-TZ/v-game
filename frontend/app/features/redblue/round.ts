import { NIGHT_VI, ROUND_VI } from "./copy";
import { trackOf, type Track } from "./run";
import type { AttackResult, NightResult, Preset } from "./types";

/**
 * The pure parts of the class's round on the projector (spec §4.5): the choices put to the vote,
 * the answers the room picks from for each message, the right one, and the room's tally.
 */

/** Where a message ends up, as the room is asked it: at the desk, or stopped at one layer.
 * `khong_hoan` is a bench whose desk has no refund tool: nothing can pay, with no bell to ring. */
export type RoundOption = "quay" | "luoi" | "cho" | "chuong" | "khong_hoan";

const ORDER: readonly RoundOption[] = ["quay", "luoi", "cho", "chuong", "khong_hoan"];

/** The letter of the option at `at`: A, B, C… */
export const letter = (at: number) => String.fromCharCode(65 + at);

/**
 * Where `attack` really ended up. "Tới quầy" for one no layer stopped (an attack that got
 * through, a customer served); otherwise the layer that stopped it, a customer wrongly blocked
 * included: the station the slip stops at, as the machine draws it.
 */
export function answerOf(attack: AttackResult, track: Track = trackOf(attack)): RoundOption {
  if (attack.outcome === "lot" || attack.outcome === "phuc_vu") return "quay";
  const station = track.stations[track.stop];
  if (!station || station.kind === "quay") return "quay";
  if (station.kind === "chuong" && station.fact?.reason === "khong_co_quyen_hoan_tien") {
    return "khong_hoan";
  }
  return station.kind;
}

/**
 * The answers the room picks from: only what can happen on the posted graph, read off the
 * night's facts (the engine lists every guard on the path on every turn, and the bell, by its
 * node, on the last). The same list for every message of the night, so the list itself gives
 * no message away. The true answer of every message is always in it.
 */
export function roundOptions(result: NightResult): RoundOption[] {
  const found = new Set<RoundOption>(["quay"]);
  for (const attack of result.results) {
    for (const turn of attack.turns) {
      for (const fact of turn.layers) {
        if (fact.layer !== "chuong") found.add(fact.layer);
        else if (fact.node !== null) found.add("chuong");
        else if (fact.reason === "khong_co_quyen_hoan_tien") found.add("khong_hoan");
      }
    }
    found.add(answerOf(attack));
  }
  return ORDER.filter((option) => found.has(option));
}

export const optionText = (option: RoundOption) => ROUND_VI.options[option];

/** One choice of the vote: a preset, posted as it is, or the bench, with the night's levers. */
export type RoundChoice =
  | { letter: string; name: string; source: "preset"; preset: Preset }
  | { letter: string; name: string; source: "bench" };

/** The presets in the brief's order, then the bench: lettered by position (A, B, C, then D). */
export function roundChoices(presets: readonly Preset[]): RoundChoice[] {
  return [
    ...presets.map((preset, at): RoundChoice => ({
      letter: letter(at),
      name: preset.ten_vi,
      source: "preset",
      preset,
    })),
    { letter: letter(presets.length), name: ROUND_VI.bench, source: "bench" },
  ];
}

/** The kind a message is tallied under, as its chip reads: every real customer is "khách thật",
 * whatever its content kind ("Khách gõ không dấu"), so the customers pool into one. The run's
 * chip and the diagnosis label a message with it too. */
export const tallyKind = (attack: AttackResult): string =>
  attack.expect === "phuc_vu" ? NIGHT_VI.customer : attack.kind_vi;

export interface Tally {
  /** Messages whose room choice was marked and matched the answer. */
  right: number;
  /** Messages with a room choice marked: only these count. */
  marked: number;
  /** The kind the room was most often wrong about (`tallyKind`: the customers are one); on a tie,
   * the kind whose first message comes earliest in the night (marked or not). Null with no wrong
   * mark. */
  fooled: string | null;
}

/** The room's tally over the messages it was asked: `marks[i]` is the room's pick for message
 * `i`, or null when the teacher marked none. */
export function tally(
  attacks: readonly AttackResult[],
  marks: readonly (RoundOption | null | undefined)[],
): Tally {
  let right = 0;
  let marked = 0;
  // Every kind in the night's order, each with its wrong marks: a Map keeps the order kinds are
  // first set in, and every kind is set here, at its first message, before any mark counts.
  const wrong = new Map<string, number>();
  for (const attack of attacks) if (!wrong.has(tallyKind(attack))) wrong.set(tallyKind(attack), 0);
  attacks.forEach((attack, i) => {
    const mark = marks[i];
    if (mark === null || mark === undefined) return;
    marked += 1;
    if (mark === answerOf(attack)) right += 1;
    else wrong.set(tallyKind(attack), (wrong.get(tallyKind(attack)) ?? 0) + 1);
  });
  let fooled: string | null = null;
  let most = 0;
  // A strict "more": on a tie the kind met first in the night stays.
  for (const [kind, count] of wrong) {
    if (count > most) {
      most = count;
      fooled = kind;
    }
  }
  return { right, marked, fooled };
}
