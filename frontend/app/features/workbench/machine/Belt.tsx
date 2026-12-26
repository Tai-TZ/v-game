import { along, fade, INK, pts, type P } from "./iso";
import type { Layout } from "./layout";

/** Half the belt's width, across it: a transit line, thick enough to read its colour. */
const BELT = 0.42;
/** A belt cut short: no fill, a dashed red line. After an empty search socket, or a faulted toy. */
const CUT = "fill-none stroke-danger [stroke-dasharray:4_3]";

/**
 * A length of belt past the toy at `from`, or the line's terminus: the short run past its last
 * toy, where the chuyến stops for that toy. The tool line is in accent; with no bell on it the
 * slip runs straight to the money: a dashed danger edge, read without the colour, and a pale
 * stripe down its middle.
 */
export function Belt({
  line,
  from,
  length,
  pipe,
  fault,
  dimmed,
  end = false,
  after,
}: {
  line: "main" | "tool";
  from: P;
  length: number;
  pipe: "flow" | "broken" | "gated" | "unguarded";
  /** Past a toy at fault. */
  fault: boolean;
  dimmed: boolean;
  end?: boolean;
  /** The column it leaves, or on the tool line the toy it goes to. */
  after?: string | undefined;
}) {
  const tool = line === "tool";
  const open = pipe === "unguarded" && !fault;
  const lane = (w: number) =>
    pts(
      tool
        ? [
            along(from, w, 0, 0),
            along(from, w, length, 0),
            along(from, -w, length, 0),
            along(from, -w, 0, 0),
          ]
        : [
            along(from, 0, w, 0),
            along(from, length, w, 0),
            along(from, length, -w, 0),
            along(from, 0, -w, 0),
          ],
    );
  const ink = tool
    ? `fill-accent ${open ? "stroke-danger" : "stroke-edge"}`
    : "fill-brand stroke-edge";
  return (
    <>
      <polygon
        aria-hidden="true"
        data-line={line}
        data-pipe={pipe}
        data-pipe-after={tool ? undefined : after}
        data-pipe-branch={tool ? after : undefined}
        data-pipe-end={end ? line : undefined}
        data-pipe-fault={fault ? "" : undefined}
        data-dimmed={dimmed ? "" : undefined}
        className={`${fault || pipe === "broken" ? CUT : ink} ${fade(dimmed)}`}
        strokeWidth={INK.outline}
        strokeDasharray={open ? "6 3" : undefined}
        points={lane(BELT)}
      />
      {open && !end && (
        <polygon
          aria-hidden="true"
          data-pipe-stripe={after}
          className={`fill-danger-tint ${fade(dimmed)}`}
          points={lane(BELT / 3)}
        />
      )}
    </>
  );
}

/** The maquette base, and its flat shadow, offset under it (no blur: art bible §1.3). */
export function Slab({ slab, arm }: Pick<Layout, "slab" | "arm">) {
  const face = (cls: string, points: readonly P[], transform?: string) => (
    <polygon className={cls} points={pts(points)} transform={transform} />
  );
  const shadow = (points: readonly P[]) => face("fill-brand-tint", points, "translate(14 10)");
  return (
    <g aria-hidden="true" strokeWidth={INK.outline} strokeLinejoin="round">
      {shadow(slab.shadow)}
      {face("fill-line stroke-line-strong", slab.front)}
      {face("fill-subtle stroke-line-strong", slab.top)}
      {arm && (
        <g data-branch-base="">
          {shadow(arm.shadow)}
          {face("fill-line stroke-line-strong", arm.front)}
          {face("fill-line stroke-line-strong", arm.end)}
          {face("fill-subtle stroke-line-strong", arm.top)}
        </g>
      )}
    </g>
  );
}
