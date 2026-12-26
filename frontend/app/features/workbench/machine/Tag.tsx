import { slotParams, type Bench, type Env } from "../bench";
import { toyName } from "../copy";
import type { BlockType } from "../schema";
import { FOOT, HEIGHT, INK, iso, Line, type P } from "./iso";

/** Where a toy stands on the machine, and which way its tag leaves it. */
export interface Stand {
  type: BlockType;
  /** The back corner of its box, in the model's units. */
  at: P;
  /** Which of the two rows over the machine: neighbours alternate so their tags never collide. */
  row: number;
  /** The front toy of a pair: its tag hangs below, clear of the one behind it. */
  front: boolean;
  /** A toy of the tool branch: its tag stands to its left, clear of the toy below. */
  side: boolean;
}

/** A tag's height, in drawing units. */
const TAG = 16;

/**
 * Where a toy's tag goes: risen over its lid on one of two rows (an empty socket's from its
 * floor, lower); hung under the front corner of a pair's front toy; level at the side of a toy
 * of the tool branch. One rule for the tags and for the frame cut to the highest of them (plan
 * v0.7 3.4).
 */
export function tagAt(
  { type, at: [x, y], row, front, side }: Stand,
  on: boolean,
): { from: P; top: number } {
  const h = HEIGHT[type];
  if (side) {
    const from = iso(x, y + FOOT, on ? h / 2 : 0);
    return { from, top: from[1] - TAG / 2 };
  }
  if (front) {
    const from = iso(x + FOOT, y + FOOT, 0);
    return { from, top: from[1] + 18 };
  }
  const from = iso(x + FOOT / 2, y + FOOT / 2, on ? h + 0.9 : 0.2);
  return { from, top: from[1] - (34 + row * 22) };
}

/**
 * A toy's callout, Colorfigures-style: a capitalised tag over the toy on a leader line. Seen
 * through, the tag gives the block's real type (library §2: the metaphor fades). Drawn in a
 * layer of its own after every toy, so no toy drawn later paints over it: W1's see-through
 * `injection_classifier` ran under the Bộ Óc. A press on it is a press on its toy; the toy is
 * the button the keyboard and the screen reader reach.
 */
export function Tag({
  env,
  bench,
  stand,
  on,
  disabled,
  seeThrough,
  onPress,
}: {
  env: Env;
  bench: Bench;
  stand: Stand;
  on: boolean;
  disabled: boolean;
  seeThrough: boolean;
  onPress: () => void;
}) {
  const { type, front, side } = stand;
  const toy = toyName(type, slotParams(env, bench, type));
  const text = seeThrough ? type : (on ? toy : `Gắn ${toy}`).toLocaleUpperCase("vi");
  const { from, top } = tagAt(stand, on);
  const w = text.length * 6.4 + 14;
  // The leader runs level to a tag at the side, else straight up or down to it.
  const end: P = side ? [from[0] - 14, from[1]] : [from[0], front ? top : top + TAG];
  const middle = side ? end[0] - w / 2 : end[0];
  return (
    <g
      aria-hidden="true"
      data-callout={type}
      className={disabled ? "cursor-not-allowed" : "cursor-pointer"}
      onClick={() => {
        if (!disabled) onPress();
      }}
    >
      <Line from={from} to={end} className="stroke-fg" strokeWidth={INK.fine} />
      <rect
        x={middle - w / 2}
        y={top}
        width={w}
        height={TAG}
        rx="4"
        className="fill-surface stroke-fg"
        strokeWidth={INK.edge}
      />
      <text
        x={middle}
        y={top + 11.5}
        textAnchor="middle"
        className="fill-fg font-mono text-[10px] font-bold"
      >
        {text}
      </text>
    </g>
  );
}
