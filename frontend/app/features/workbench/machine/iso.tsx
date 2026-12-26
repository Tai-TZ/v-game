import type { SVGProps } from "react";

import type { BlockType } from "../schema";

// The isometric drawing: points in the model's units, projected to the frame's px.

/** Projection unit in px; a toy's footprint is 1.6 units square. */
const S = 30;
const C = Math.cos(Math.PI / 6);
export const FOOT = 1.6;
/** One unit along the belt or across it, per axis (1/√2). */
export const U = Math.SQRT1_2;

export type P = readonly [number, number];
export const iso = (x: number, y: number, z: number): P => [
  (x - y) * C * S,
  (x + y) * 0.5 * S - z * S,
];
/** The point `t` along the belt from `p` and `side` across it, at height `z`. */
export const along = (p: P, t: number, side: number, z: number): P =>
  iso(p[0] + t * U + side * U, p[1] - t * U + side * U, z);
export const pts = (list: readonly P[]) =>
  list.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");
/** Lines from one point out to several, as one path. */
const edges = (from: P, to: readonly P[]) =>
  to
    .map(([a, b]) => `M${from[0].toFixed(1)},${from[1].toFixed(1)}L${a.toFixed(1)},${b.toFixed(1)}`)
    .join("");
export const quad = (x: number, y: number, w: number, d: number, z: number) =>
  pts([iso(x, y, z), iso(x + w, y, z), iso(x + w, y + d, z), iso(x, y + d, z)]);
/** The six corners of a box's silhouette: its top and its two near sides, as `iso` draws them. */
export const hexagon = (x: number, y: number, z: number, w: number, d: number, t: number) => [
  iso(x, y, t),
  iso(x + w, y, t),
  iso(x + w, y, z),
  iso(x + w, y + d, z),
  iso(x, y + d, z),
  iso(x, y + d, t),
];

export const HEIGHT: Readonly<Record<BlockType, number>> = {
  input: 1.0,
  corpus: 0.7,
  chunker: 0.8,
  vector_search: 1.1,
  bm25_search: 1.5,
  fusion: 0.9,
  rerank: 0.9,
  context_packer: 1.4,
  llm: 1.2,
  pattern_guard: 1.1,
  injection_classifier: 0.6,
  tool_refund: 0.8,
  human_approval: 0.7,
  action_llm: 1.2,
  output: 0.7,
};

/**
 * The ink weights of a technical drawing: a heavy outline round the whole toy, the base and the
 * belts, thin edges between faces, on dressings and on leaders, and a middle weight for a line
 * that carries information (a blade's cut, the question slip), which a hairline would lose.
 * One unit is one px.
 */
export const INK = { outline: 2.4, edge: 1, fine: 1, cue: 1.6, mark: 2.5 } as const;

/**
 * A toy or belt off the pressed step's path. 70% is the lowest 5% step at which
 * EVERY tone of a toy's outline holds 3:1 against the frame (WCAG 1.4.11), not just the idle ink:
 * a run leaves outlines green, red, amber and teal or blue, and those are paler once faded.
 * Contrast of the faded outline over the frame's white, town / campus theme (e2e "keeps a dimmed
 * toy's outline at 3:1" and "run-state outline ... after W1's recorded run", both themes):
 *
 *   opacity   fg          success     warning     danger      brand       lowest
 *   55%       3.51 3.36   2.51 2.66   2.51 2.54   2.74 2.66   2.45 2.82   2.45
 *   60%       4.06 3.86   2.77 2.95   2.77 2.80   3.04 2.93   2.70 3.15   2.70
 *   65%       4.73 4.47   3.06 3.29   3.07 3.11   3.37 3.23   2.98 3.54   2.98
 *   70%       5.54 5.20   3.39 3.68   3.40 3.45   3.73 3.55   3.30 3.99   3.30
 *
 * (66% would just clear, at 3.04; 70% is a Tailwind step and keeps a margin for rounding.)
 * It has a resting twin, so the fade is a transition both ways. A dimmed toy is faded over an
 * opaque backing in the frame's own colour (`backing` in `Toy`): a bare group opacity would let
 * the belt behind it show through the box.
 */
const STEPPED = "transition-opacity duration-150 motion-reduce:transition-none";
export const fade = (dimmed: boolean) => (dimmed ? `opacity-70 ${STEPPED}` : STEPPED);

/** A straight line from one drawn point to another. */
export function Line({
  from: [x1, y1],
  to: [x2, y2],
  ...rest
}: { from: P; to: P } & Omit<SVGProps<SVGLineElement>, "from" | "to">) {
  return <line x1={x1} y1={y1} x2={x2} y2={y2} {...rest} />;
}

/**
 * Three faces of a box: the top in its own token, the two sides darker by a fixed rule. The faces
 * share thin edges; one heavy hexagon round the three is the toy's silhouette. A small dressing
 * on a toy has no silhouette of its own (`outline={false}`).
 */
export function Box({
  x,
  y,
  z = 0,
  w,
  d,
  h,
  top = "fill-surface",
  stroke = "stroke-edge",
  glass = false,
  outline = true,
  dash,
}: {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  top?: string;
  stroke?: string;
  /** See-through: the faces turn to glass so what the toy holds shows inside it. */
  glass?: boolean;
  /** The heavy silhouette over the faces' thin edges; 3 rather than 2.4 on the projector. */
  outline?: boolean;
  /** A dash pattern for the silhouette: a state told by its line, not its colour alone. */
  dash?: string | undefined;
}) {
  const t = z + h;
  // A dashed silhouette must not lie on a thin solid line (the faces' own outer edges): that reads
  // as heavy dashes on a hairline. So the faces draw no edge, and the three that meet inside the
  // box are drawn on their own, below.
  const dashed = Boolean(dash) && outline;
  const near = iso(x + w, y + d, t);
  const face = (fill: string, points: string) => (
    <polygon
      className={`${fill} ${glass ? "[fill-opacity:0.28]" : ""} ${dashed ? "" : stroke}`}
      strokeWidth={INK.edge}
      stroke={dashed ? "none" : undefined}
      points={points}
    />
  );
  return (
    <g strokeLinejoin="round" data-glass={glass ? "" : undefined}>
      {face("fill-line", pts([iso(x + w, y, z), iso(x + w, y + d, z), near, iso(x + w, y, t)]))}
      {face("fill-subtle", pts([iso(x, y + d, z), iso(x + w, y + d, z), near, iso(x, y + d, t)]))}
      {face(top, quad(x, y, w, d, t))}
      {dashed && (
        <path
          data-face-edges=""
          fill="none"
          className={stroke}
          strokeWidth={INK.edge}
          d={edges(near, [iso(x + w, y, t), iso(x, y + d, t), iso(x + w, y + d, z)])}
        />
      )}
      {outline && (
        <polygon
          data-outline=""
          fill="none"
          className={`${stroke} chieu:[stroke-width:3]`}
          strokeWidth={INK.outline}
          strokeLinejoin="round"
          strokeDasharray={dash}
          points={pts(hexagon(x, y, z, w, d, t))}
        />
      )}
    </g>
  );
}
