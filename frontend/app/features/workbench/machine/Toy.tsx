import { isLocked, slotParams, type Bench, type Env } from "../bench";
import { BLOCK_STATE_VI, toyName } from "../copy";
import type { BlockState } from "../run";
import { Dress, Inside, type Worn } from "./Dress";
import { Box, fade, FOOT, HEIGHT, hexagon, INK, iso, pts, quad, type P } from "./iso";
import type { Stand } from "./Tag";

export const TONE: Readonly<Record<BlockState, string>> = {
  idle: "stroke-edge",
  stale: "stroke-warning",
  queued: "stroke-edge",
  running: "stroke-brand",
  passed: "stroke-success",
  error: "stroke-danger",
};

/**
 * The silhouette's dash by state, so error and stale read without colour: error is long-dashed,
 * stale short-dotted. Every other state is a solid line.
 */
export const DASH: Partial<Record<BlockState, string>> = { error: "6 4", stale: "2 3" };

/** A faulted toy knocks once; not at all with reduced motion, where the class never applies. */
const SHAKE = "motion-safe:animate-shake";

/**
 * One toy of the machine, or its empty socket: a button either way, which opens the toy's slot
 * or attaches the toy.
 */
export function Toy({
  env,
  bench,
  stand,
  on,
  disabled,
  state,
  fault,
  lit,
  dimmed,
  seeThrough,
  worn,
  onPress,
}: {
  env: Env;
  bench: Bench;
  stand: Stand;
  on: boolean;
  disabled: boolean;
  state: BlockState;
  /** The toy is at fault: it knocks once, and its belts after it run red. */
  fault: boolean;
  lit: boolean;
  dimmed: boolean;
  seeThrough: boolean;
  worn: Worn;
  onPress: () => void;
}) {
  const { type, at } = stand;
  const [x, y] = at;
  const h = HEIGHT[type];
  const toy = toyName(type, slotParams(env, bench, type));
  const locked = isLocked(env.level, type);
  // A guard that stopped a case wrongly still holds a passed state (it ran), but it is not a pass:
  // it shakes and cuts the belts. Its mark is the failed one, and its label says why.
  const wrongStop = fault && state === "passed";
  // It is drawn as it reads: the failed ink and dash, not the green of the state it ran in.
  const drawn: BlockState = wrongStop ? "error" : state;
  const footprint = quad(x, y, FOOT, FOOT, 0);
  const [cx, cy] = iso(x + FOOT / 2, y + FOOT / 2, 0);
  /** What a dimmed toy is faded over: the card's colour, under its drawing, so no belt shows. */
  const backing = (points: string) =>
    dimmed && (
      <polygon aria-hidden="true" data-backing="" className="fill-surface" points={points} />
    );
  const focusRing = (
    <polygon
      aria-hidden="true"
      points={footprint}
      className="fill-none stroke-brand opacity-0 group-focus-visible/toy:opacity-100"
      strokeWidth="3"
    />
  );

  return (
    <g
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-label={
        on
          ? `${toy}: ${BLOCK_STATE_VI[state]}${wrongStop ? ", chặn nhầm" : ""}${locked ? ", khóa ở màn này" : ""}`
          : `Gắn ${toy}`
      }
      data-tile={on ? "on" : "empty"}
      data-tile-type={type}
      data-tile-state={on ? state : undefined}
      data-dimmed={dimmed ? "" : undefined}
      data-fault={fault ? "" : undefined}
      data-locked={on && locked ? "" : undefined}
      onClick={() => {
        if (!disabled) onPress();
      }}
      onKeyDown={(event) => {
        if (disabled || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        onPress();
      }}
      className={`group/toy outline-none ${disabled ? "cursor-not-allowed" : "cursor-pointer"}${fault ? ` ${SHAKE}` : ""}`}
    >
      {on ? (
        <>
          {focusRing}
          {/* The active toy lifts once and settles; nothing moves on its own. */}
          <g
            className={`transition-transform duration-200 motion-reduce:transition-none ${lit ? "-translate-y-1.5" : ""}`}
          >
            {backing(pts(hexagon(x, y, 0, FOOT, FOOT, h)))}
            <g className={fade(dimmed)}>
              <Box
                x={x}
                y={y}
                w={FOOT}
                d={FOOT}
                h={h}
                top={lit ? "fill-brand-tint" : "fill-surface"}
                stroke={TONE[drawn]}
                glass={seeThrough}
                dash={DASH[drawn]}
              />
              {seeThrough && <Inside env={env} bench={bench} type={type} at={at} />}
              <Dress env={env} bench={bench} type={type} at={at} worn={worn} />
              {locked && <Lock at={iso(x, y + FOOT, h)} />}
              <StateMark state={drawn} at={iso(x + FOOT, y + FOOT, h)} />
            </g>
          </g>
        </>
      ) : (
        <>
          {backing(footprint)}
          <g className={fade(dimmed)}>
            <polygon
              points={footprint}
              className="fill-surface stroke-accent [stroke-dasharray:4_3]"
              strokeWidth="1.5"
            />
            <path
              d={`M${cx - 6} ${cy}h12M${cx} ${cy - 6}v12`}
              className="stroke-accent"
              strokeWidth="2"
            />
          </g>
          {focusRing}
        </>
      )}
    </g>
  );
}

/**
 * A badge at a toy's top-front corner for the two states that end a run: a ticked circle for
 * passed, a crossed square for error. Drawn last, so it sits over the toy and lifts with it.
 */
function StateMark({ state, at: [x, y] }: { state: BlockState; at: P }) {
  if (state !== "passed" && state !== "error") return null;
  const pass = state === "passed";
  return (
    <g
      data-tile-mark={pass ? "pass" : "fail"}
      aria-hidden="true"
      className={`fill-surface ${TONE[state]}`}
      strokeWidth={INK.mark}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {pass ? (
        <>
          <circle cx={x} cy={y} r="6" />
          <path d={`M${x - 3} ${y}l2 2.5l4 -5`} fill="none" />
        </>
      ) : (
        <>
          <rect x={x - 5.5} y={y - 5.5} width="11" height="11" />
          <path d={`M${x - 2.5} ${y - 2.5}l5 5m0 -5l-5 5`} fill="none" />
        </>
      )}
    </g>
  );
}

function Lock({ at: [x, y] }: { at: P }) {
  return (
    <g aria-hidden="true" className="fill-surface stroke-fg-muted" strokeWidth={INK.edge}>
      <rect x={x + 3} y={y - 4} width="8" height="7" rx="1" />
      <path d={`M${x + 5} ${y - 4}v-2a2 2 0 0 1 4 0v2`} className="fill-none" />
    </g>
  );
}
