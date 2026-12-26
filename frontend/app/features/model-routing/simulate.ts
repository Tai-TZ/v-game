/**
 * One task's trip (model-routing.md §4): the switch, the calls on its track, and what came of
 * it. Pure and deterministic. "Right" means the track's model is up to the task and had the
 * figures it needs; it does not predict what a real model would answer.
 */

import {
  FIRST_WORD,
  LOOK_READ,
  LOOK_SECONDS,
  LOOK_WRITTEN,
  PRICE,
  SIZES,
  SPEED,
  STRENGTH,
  SWITCH_TOKENS,
  SWITCH_WRITTEN,
  SYSTEM_TOKENS,
  TOOL_TOKENS,
  WAIT,
  WRITE_FACTOR,
  type Ray,
  type RaySetup,
  type RoutingConfig,
  type Size,
  type Strength,
} from "./config";
import type { Task } from "./content";

/** Estimated tokens of a Vietnamese text: characters over 3 (history-compaction.md §4). */
const textTokens = (text: string): number => Math.ceil(text.length / 3);

/** Right; needed a figure it could not look up; more than the track's model is up to. */
export type Outcome = "dung" | "doan" | "qua_suc";

/** One call to a model. */
export interface Call {
  size: Size;
  /** Tokens. */
  read: number;
  written: number;
  /** Xu. */
  cost: number;
  seconds: number;
}

/** Why a task took its track. */
export type Decision =
  | { by: "khong" }
  /** The word that decided; null when none was found. */
  | { by: "tu_khoa"; word: string | null }
  /** The small model's guess, and whether it was sure enough to follow. */
  | { by: "model"; guess: Ray; sure: number; trusted: boolean };

export interface Ride {
  setup: RaySetup;
  /** One call for each lookup, then the answer. */
  calls: readonly Call[];
  outcome: Outcome;
}

export interface Trip extends Ride {
  task: Task;
  ray: Ray;
  decision: Decision;
  /** The small model's call that switched it; null when no model did. */
  switching: Call | null;
  /** The switching call included. */
  cost: number;
  seconds: number;
  /** Over the wait of the task's own kind. */
  late: boolean;
  /** What the track of its own kind, as set now, would make of it. */
  home: Outcome;
}

/** What a task's wagon shows: its outcome, or that a right answer came past the wait. */
export type State = Outcome | "qua_han";
export const stateOf = ({ outcome, late }: Pick<Trip, "outcome" | "late">): State =>
  outcome === "dung" && late ? "qua_han" : outcome;

export interface Option extends Pick<Trip, "setup" | "outcome" | "cost" | "seconds" | "late"> {
  /** The setup the trip took. */
  here: boolean;
}

const callOf = (size: Size, read: number, written: number, extraSeconds = 0): Call => ({
  size,
  read,
  written,
  cost: ((read + WRITE_FACTOR * written) * PRICE[size]) / 1000,
  seconds: FIRST_WORD[size] + written / SPEED[size] + extraSeconds,
});

/** The words that switch a task, and to which track. */
export const KEYWORDS: readonly { ray: Ray; words: readonly string[] }[] = [
  { ray: "phan_loai", words: ["phân loại", "loại nào", "nhãn"] },
  { ray: "tom_tat", words: ["tóm tắt", "ý chính"] },
  { ray: "tra_tinh", words: ["tính", "bao nhiêu"] },
];

/** The track of the first keyword in a text; Còn lại when it holds none. */
export function byKeyword(text: string): { ray: Ray; word: string | null } {
  const low = text.toLocaleLowerCase("vi");
  let first: { ray: Ray; word: string | null } = { ray: "con_lai", word: null };
  let from = Infinity;
  for (const { ray, words } of KEYWORDS)
    for (const word of words) {
      const at = low.indexOf(word);
      if (at >= 0 && at < from) {
        first = { ray, word };
        from = at;
      }
    }
  return first;
}

function switchOf(
  task: Task,
  { router, sure }: RoutingConfig,
): Pick<Trip, "ray" | "decision" | "switching"> {
  if (router === "khong") return { ray: "con_lai", decision: { by: "khong" }, switching: null };
  if (router === "tu_khoa") {
    const { ray, word } = byKeyword(task.text);
    return { ray, decision: { by: "tu_khoa", word }, switching: null };
  }
  const trusted = task.guess.sure >= sure;
  return {
    ray: trusted ? task.guess.ray : "con_lai",
    decision: { by: "model", guess: task.guess.ray, sure: task.guess.sure, trusted },
    switching: callOf("nho", SWITCH_TOKENS + textTokens(task.text), SWITCH_WRITTEN),
  };
}

/** A task on a track of this setup, the switch aside. */
export function ride(task: Task, setup: RaySetup, strength: Strength = STRENGTH): Ride {
  const { size, tools } = setup;
  const looks = tools ? task.looks.length : 0;
  const request = SYSTEM_TOKENS + textTokens(task.text) + task.attached + (tools ? TOOL_TOKENS : 0);
  // Every lookup is one more call, and each call reads the whole request again.
  const calls = Array.from({ length: looks + 1 }, (_, i) =>
    i < looks
      ? callOf(size, request + i * (LOOK_WRITTEN + LOOK_READ), LOOK_WRITTEN, LOOK_SECONDS)
      : callOf(size, request + i * (LOOK_WRITTEN + LOOK_READ), task.answer),
  );
  const outcome: Outcome =
    task.looks.length > looks ? "doan" : strength[size] < STRENGTH[task.needs] ? "qua_suc" : "dung";
  return { setup, calls, outcome };
}

const total = (calls: readonly Call[], switching: Call | null, key: "cost" | "seconds"): number =>
  calls.reduce((sum, call) => sum + call[key], switching?.[key] ?? 0);

export function travel(task: Task, config: RoutingConfig, strength: Strength = STRENGTH): Trip {
  const way = switchOf(task, config);
  const on = ride(task, config.rays[way.ray], strength);
  const home = way.ray === task.ray ? on : ride(task, config.rays[task.ray], strength);
  const seconds = total(on.calls, way.switching, "seconds");
  return {
    task,
    ...way,
    ...on,
    cost: total(on.calls, way.switching, "cost"),
    seconds,
    late: seconds > WAIT[task.ray],
    home: home.outcome,
  };
}

export const travelAll = (
  tasks: readonly Task[],
  config: RoutingConfig,
  strength: Strength = STRENGTH,
): Trip[] => tasks.map((task) => travel(task, config, strength));

/** The same trip on every size, without and with the tools: the switch stays as it was. */
export const compare = ({ task, setup: taken, switching }: Trip): Option[] =>
  SIZES.flatMap((size) =>
    [false, true].map((tools) => {
      const { setup, calls, outcome } = ride(task, { size, tools });
      const seconds = total(calls, switching, "seconds");
      return {
        setup,
        outcome,
        cost: total(calls, switching, "cost"),
        seconds,
        late: seconds > WAIT[task.ray],
        here: taken.size === size && taken.tools === tools,
      };
    }),
  );
