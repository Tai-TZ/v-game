import type { Env } from "../bench";
import { branch, columns } from "./beats";
import { along, FOOT, HEIGHT, U, type P } from "./iso";
import { tagAt, type Stand } from "./Tag";

/** Model distance between two toys along the belt, per axis. */
const STEP = 1.9;
/** The same along the belt itself, in the units `along` takes. */
export const REACH = STEP / U;
/** How far each of a pair of searches stands off the belt, per axis. */
const PAIR = 0.85;
/**
 * Distance between two toys of the tool branch, per axis, across the belt. The branch runs down
 * the screen and each box rises into the gap above it, so no line shows between the bell and the
 * refund desk. 3 would clear it, but at 1920 px on the projector it takes W1's page past the
 * ~8192 px a full-page capture holds (projector e2e R9), so the branch keeps 2.1.
 */
const FORK = 2.1;
export const FORK_REACH = FORK / U;
/**
 * How far the line runs on past its last toy (main, then branch), and the slab under it: far
 * enough for the chuyến to stop just past the terminus, as it does past every other toy.
 */
export const TAIL = 1.75;
export const FORK_TAIL = 2.1;
/** The slab's height, and half the branch's width. */
const DEEP = -0.3;
const ARM = 1.2;
/** The frame's margin over the highest tag: about what the slab leaves at the other edges. */
const EDGE = 14;

export type Layout = ReturnType<typeof layout>;

/**
 * Where everything stands. A pure function of the level, never of the bench or of what is drawn,
 * so the frame holds still as a socket fills, the labels go off or a beat plays (plan v0.7 3.4).
 *
 * The belt runs left to right across the screen: along (1, -1) in the model, so every toy stands
 * at the same depth and none hides another. A pair of searches splits across it.
 */
export function layout(env: Env) {
  const cols = columns(env);
  const fork = branch(env);
  const centre = (index: number): P => [index * STEP + FOOT / 2, -index * STEP + FOOT / 2];
  const main = cols.map((col, index) =>
    col.map((type, at): Stand => {
      const off = col.length > 1 ? (at === 0 ? -PAIR : PAIR) : 0;
      return {
        type,
        at: [index * STEP + off, -index * STEP + off],
        row: (index + at) % 2,
        front: at === 1,
        side: false,
      };
    }),
  );

  // The tool branch hangs off the desk, across the belt, one toy every FORK.
  const deskIndex = Math.max(
    cols.findIndex((col) => col[0] === "action_llm"),
    0,
  );
  const desk = centre(deskIndex);
  const forkCentre = (k: number): P => [desk[0] + (k + 1) * FORK, desk[1] + (k + 1) * FORK];
  const forkEnd = fork.length > 0 ? forkCentre(fork.length - 1) : null;
  const side = fork.map((type, k): Stand => {
    const [cx, cy] = forkCentre(k);
    return { type, at: [cx - FOOT / 2, cy - FOOT / 2], row: 0, front: false, side: true };
  });

  // The maquette base: a flat slab with square edges under the belt, and an arm of it under the
  // branch. Each face as its corners, the shadow the lowest one.
  const pair = cols.some((col) => col.length > 1);
  const half = pair ? 2.1 : 1.3;
  const left = (across: number, z: number) => along(centre(0), -1.4, across, z);
  const right = (across: number, z: number) => along(centre(cols.length - 1), TAIL, across, z);
  const slab = {
    shadow: [left(half, DEEP), right(half, DEEP), right(-half, DEEP), left(-half, DEEP)],
    front: [left(half, 0), right(half, 0), right(half, DEEP), left(half, DEEP)],
    top: [left(half, 0), right(half, 0), right(-half, 0), left(-half, 0)],
  };
  const root = (t: number, z: number) => along(desk, t, half, z);
  const tip = forkEnd && ((t: number, z: number) => along(forkEnd, t, FORK_TAIL, z));
  const arm = tip && {
    shadow: [root(-ARM, DEEP), root(ARM, DEEP), tip(ARM, DEEP), tip(-ARM, DEEP)],
    front: [tip(-ARM, 0), tip(ARM, 0), tip(ARM, DEEP), tip(-ARM, DEEP)],
    end: [root(ARM, 0), tip(ARM, 0), tip(ARM, DEEP), root(ARM, DEEP)],
    top: [root(-ARM, 0), root(ARM, 0), tip(ARM, 0), tip(-ARM, 0)],
  };

  // The frame: the slab's lower corners give its left, right and bottom edges, with room below for
  // the hanging callout of a pair's front toy. Above, the highest tag any toy raises, each toy as
  // it stands attached (an empty socket's tag sits lower).
  const low = [...slab.front.slice(2), ...(arm ? arm.front.slice(2) : [])];
  const x = Math.min(...low.map((p) => p[0])) - 16;
  const y = Math.min(...[...main.flat(), ...side].map((stand) => tagAt(stand, true).top)) - EDGE;
  const box = {
    x,
    y,
    w: Math.max(...low.map((p) => p[0])) + 28 - x,
    h: Math.max(...low.map((p) => p[1])) + (pair ? 44 : 22) - y,
  };

  return { cols, fork, main, side, deskIndex, desk, centre, forkCentre, forkEnd, slab, arm, box };
}

/**
 * The gap the chuyến stands in past the branch's toy `k`: the middle of what the next toy's box
 * leaves (none at FORK 2.1: there it sits where the bell's front corner meets the desk's lid);
 * past the last, on the tail.
 */
export function forkGap(next: Stand | undefined): number {
  return next ? (FORK / U - HEIGHT[next.type] / U) / 2 : FOOT / U / 2 + 0.45;
}
