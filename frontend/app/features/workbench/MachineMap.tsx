import { useId, useState, type ReactElement } from "react";

import { Tip, TIP_HOST } from "~/components/ui/Tip";

import { isOptional, nodeIds, setAttached, type Bench, type Env } from "./bench";
import type { BenchRunView } from "./BenchView";
import {
  beatLine,
  beatName,
  beatOf,
  beats,
  factOf,
  isSearch,
  narrate,
  stopper,
} from "./machine/beats";
import { Belt, Slab } from "./machine/Belt";
import type { Worn } from "./machine/Dress";
import { along, INK, iso, pts, type P } from "./machine/iso";
import { FORK_REACH, FORK_TAIL, forkGap, layout, REACH, TAIL } from "./machine/layout";
import { Tag, type Stand } from "./machine/Tag";
import { Toy } from "./machine/Toy";
import { useFrame, useRide } from "./machine/useFrame";
import type { BlockState } from "./run";
import type { BlockType } from "./schema";

/**
 * Sơ đồ máy: the assistant as one isometric machine on a maquette base (art bible §1.1), the
 * question carried along a belt from the counter bell to the answer board. Each toy wears its
 * own setting -- the blade's cuts, the dome's hooks, the lens's card slots -- so the bench is
 * read as a machine before any of it is read as a form. A missing search is an empty socket and
 * the belt after it is cut: L1's lesson, drawn before a single run.
 *
 * The beat buttons on top walk the followed case through the machine one toy at a time, each
 * beat a line read off the run's own facts (or off the bench when nothing has run yet).
 * Pressing a toy takes the hand to its slot, where the knobs are; an empty socket attaches it.
 *
 * SVG, not three.js: three.js lives in the /play chunk only, and the workbench's whole budget
 * is smaller than it. Motion only answers a press and stops (§1.2.6): the active toy lifts.
 *
 * Its parts are in `machine/`: what the steps say (beats), where everything stands (layout), the
 * projection (iso), and what is drawn (Toy, Dress, Tag, Belt).
 */

/** How far a socket and its callout reach either side of its centre, in drawing units. */
const SOCKET_REACH = 56;

/**
 * Zoom steps, in percent of the frame's width: 100 is the whole machine in view where the frame
 * is wide enough to draw it at one unit a pixel, and a scroll from the empty sockets where not.
 */
const ZOOMS = [100, 150, 200] as const;
const ZOOM_BUTTON = `${TIP_HOST} size-11 shrink-0 rounded-full border-2 border-fg font-bold disabled:cursor-not-allowed disabled:opacity-40`;

/** A step of the walk-through as a station: its numbered dot on the line, the step below. */
const STEP_CHIP =
  "group flex min-h-11 flex-col items-center gap-0.5 rounded-sm px-1 pt-1 pb-0.5 text-sm font-semibold whitespace-nowrap aria-pressed:bg-brand-tint";
/** The station's dot, over the line (relative): filled when it is the one being looked at. */
const STATION_DOT =
  "relative flex size-6 items-center justify-center rounded-full border-2 border-edge bg-surface text-xs tabular-nums group-aria-pressed:bg-brand group-aria-pressed:text-on-brand";
/**
 * The 2 px line through the dots (pt-1 + half a dot down): each station draws its share, half
 * the gap either side, from its own dot at the two ends of the line. A border, not a background,
 * so forced colours keep it (the legend's swatches likewise).
 */
const STATION_LINE =
  "relative before:absolute before:-inset-x-2 before:top-4 before:-translate-y-1/2 before:border-t-2 before:border-edge first:before:left-1/2 last:before:right-1/2";
/** A view toggle: smaller and quieter than a step, grouped in the caption row. */
const TOGGLE =
  "min-h-11 border border-line-strong px-3 text-sm first:rounded-l-sm last:rounded-r-sm aria-pressed:bg-fg aria-pressed:text-surface";

export function MachineMap({
  env,
  bench,
  onChange,
  onOpen,
  onPick,
  disabled,
  states,
  highlight,
  answer,
  view = null,
}: {
  env: Env;
  bench: Bench;
  onChange: (next: Bench) => void;
  /** Takes the hand to the toy's slot, where its knobs are. */
  onOpen?: (type: BlockType) => void;
  /** Opens a toy's slot without moving the hand: a toy just added from its socket. */
  onPick?: (type: BlockType) => void;
  disabled: boolean;
  states: Partial<Record<BlockType, BlockState>>;
  highlight: BlockType | null;
  /** The followed case's verdict, drawn on the answer board. */
  answer: "pass" | "fail" | null;
  /** The run on the bench, whose followed case the beats walk through. */
  view?: BenchRunView | null;
}): ReactElement {
  const readoutId = useId();
  const ink = `ink${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [beat, setBeat] = useState<string | null>(null);
  const [labels, setLabels] = useState(true);
  const [seeThrough, setSeeThrough] = useState(false);
  const [zoom, setZoom] = useState<(typeof ZOOMS)[number]>(100);

  const { cols, fork, main, side, deskIndex, desk, centre, forkCentre, forkEnd, slab, arm, box } =
    layout(env);
  const attached = (type: BlockType) => !isOptional(type) || bench.attached[type];
  const ids = nodeIds(env.level);
  const worn: Worn = {
    answer,
    packed: view ? (factOf(view, ids.context_packer, "pack")?.included.length ?? 0) : 0,
    entries: view ? (factOf(view, ids.action_llm, "ledger")?.entries ?? []) : [],
    stopped: stopper(env, view),
  };

  const beatIndex = beat === null ? -1 : cols.findIndex((col) => beatOf(col) === beat);
  const forkIndex = beat === null ? -1 : fork.indexOf(beat as BlockType);
  const active = new Set<BlockType>(
    forkIndex !== -1 ? fork.slice(forkIndex, forkIndex + 1) : (cols[beatIndex] ?? []),
  );
  // While a beat is pressed, every toy and belt off its path steps back (§4.1.3). The path is the
  // active column's toy, the belt into it (the branch belt for a branch toy), the slip, the bubble.
  // A beat that matches no column or fork (a stale id from another level) dims nothing.
  const focused = beatIndex !== -1 || forkIndex !== -1;
  // A toy is faulted when its state is error, or it holds the bar of the guard that stopped the
  // followed case wrongly (the case's verdict is a fail). A guard that rightly stops an attack is
  // doing its job: no shake, no red belt. Every belt past a fault runs red, until the states
  // change; the tool branch hangs off the desk, so it is past every toy up to and including the
  // desk, and a branch toy only cuts the belts after itself.
  const faulted = (type: BlockType) =>
    attached(type) && (states[type] === "error" || (worn.stopped === type && answer === "fail"));
  const faultCol = cols.findIndex((col) => col.some(faulted));
  const faultFork = fork.findIndex(faulted);
  const pastDesk = faultCol !== -1 && faultCol <= deskIndex;
  const toolPipe =
    fork.includes("human_approval") && attached("human_approval") ? "gated" : "unguarded";

  // The question slip rides the belt and stops just before the toy of the beat; on the branch
  // it is the slip the desk wrote, riding down to the bell and the refund desk.
  const slipAt =
    forkIndex !== -1
      ? along(forkCentre(forkIndex), 0, -FORK_REACH / 2, 0)
      : beatIndex === -1
        ? null
        : along(centre(beatIndex), beatIndex === 0 ? -1.0 : -REACH / 2, 0, 0);
  // The chuyến stands on the line at the beat's toy, at the door when no beat is pressed: in the
  // gap just past the toy, clear of it and of the slip, which stops in the gap before it (the gap
  // between two toys is about the chuyến's own width). Past a line's last toy it stops on the
  // line's tail. It slides there once per press, and jumps with reduced motion.
  const rideTo = (
    forkIndex !== -1
      ? along(forkCentre(forkIndex), 0, forkGap(side[forkIndex + 1]), 0)
      : along(centre(Math.max(beatIndex, 0)), REACH / 2, 0, 0)
  )
    .map((v) => v.toFixed(1))
    .join(" ");
  const rideAt = focused ? (beat ?? "input") : "input";
  const chuyen = useRide(rideAt, rideTo);

  /** How far along the machine a toy stands, as a share of the frame's width. */
  const share = (at: P, off = 0) => (along(at, 0, 0, 0)[0] + off - box.x) / box.w;
  const beatAt =
    forkIndex !== -1
      ? share(forkCentre(forkIndex))
      : beatIndex === -1
        ? null
        : share(centre(beatIndex));
  const empty = [
    ...cols.flatMap((col, index) => (col.every(attached) ? [] : [centre(index)])),
    ...fork.flatMap((type, k) => (attached(type) ? [] : [forkCentre(k)])),
  ];
  const [frame, scrolls] = useFrame({
    level: env.level.id,
    zoom,
    beat: beatAt,
    holes:
      empty.length === 0
        ? null
        : [
            Math.min(...empty.map((at) => share(at, -SOCKET_REACH))),
            Math.max(...empty.map((at) => share(at, SOCKET_REACH))),
          ],
  });
  // The bubble sits in the band above the machine, over the beat's toy, and stops short of
  // either end, where the frame would cut it (W1's first beat on a phone). Its line is
  // monospace: half of it is half its letters in ch, plus its px-3 and border-2, and 0.25rem
  // of air.
  const narration = beat === null ? "" : narrate(beat, env);
  const halfBubble = `calc(${narration.length / 2}ch + 1rem + 2px)`;

  // A toy, or its tag, pressed: an empty socket takes its toy, a toy on the bench opens.
  const press = (type: BlockType) => {
    if (attached(type)) {
      onOpen?.(type);
    } else if (isOptional(type)) {
      onChange(setAttached(bench, type, true));
      onPick?.(type);
    }
  };
  const toy = (stand: Stand) => (
    <Toy
      key={stand.type}
      env={env}
      bench={bench}
      stand={stand}
      on={attached(stand.type)}
      disabled={disabled}
      state={states[stand.type] ?? "idle"}
      fault={faulted(stand.type)}
      lit={highlight === stand.type || active.has(stand.type)}
      dimmed={focused && !active.has(stand.type)}
      seeThrough={seeThrough}
      worn={worn}
      onPress={() => press(stand.type)}
    />
  );
  const zoomBy = (step: 1 | -1) => ZOOMS[ZOOMS.indexOf(zoom) + step];
  const zoomButton = (step: 1 | -1, name: string, sign: string) => (
    <button
      type="button"
      aria-label={name}
      disabled={zoomBy(step) === undefined}
      onClick={() => setZoom(zoomBy(step) ?? zoom)}
      className={ZOOM_BUTTON}
    >
      {sign}
      <Tip>{name}</Tip>
    </button>
  );

  return (
    <figure data-machine-figure="">
      {/* The caption row carries the view toggles; the steps get a row of their own, which
          scrolls sideways on a phone instead of wrapping into 4-5 rows above the machine. */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <figcaption className="font-mono text-sm font-bold">
          Hình · Cỗ máy trợ lý: {env.level.title}
        </figcaption>
        <div data-view-toggles="" className="flex">
          <button
            type="button"
            aria-pressed={seeThrough}
            onClick={() => setSeeThrough(!seeThrough)}
            className={TOGGLE}
          >
            Nhìn xuyên
          </button>
          <button
            type="button"
            aria-pressed={labels}
            onClick={() => setLabels(!labels)}
            className={TOGGLE}
          >
            Nhãn
          </button>
        </div>
      </div>
      {/* The stations on one line, which scrolls in its own box rather than the page. */}
      <div className="-mx-1 overflow-x-auto p-1">
        <ol data-stations="" aria-label="Cho câu hỏi chạy qua máy" className="flex w-max gap-4">
          {beats(env).map((b, index) => (
            <li key={b} className={STATION_LINE}>
              <button
                type="button"
                aria-pressed={beat === b}
                aria-describedby={beat === b ? readoutId : undefined}
                data-beat={b}
                onClick={() => setBeat(beat === b ? null : b)}
                className={STEP_CHIP}
              >
                {/* The visible text is the name, "1 Khách gõ cửa", inside the list "Cho câu hỏi
                  chạy qua máy": an sr-only "Bước n: " lost its space in some name computations
                  and escaped the scroller, and an aria-label unlike the text fails WCAG 2.5.3. */}
                <span data-station-dot="" className={STATION_DOT}>
                  {index + 1}
                </span>{" "}
                {beatName(b, env)}
              </button>
            </li>
          ))}
        </ol>
      </div>

      {/* Scrolls on a phone rather than shrink the toys past reading: focusable, as it scrolls. */}
      <div
        ref={frame}
        tabIndex={0}
        role="region"
        aria-label="Cỗ máy trợ lý"
        className="mt-3 overflow-x-auto focus-visible:outline-2 focus-visible:outline-brand"
      >
        {/* pt-8: a band above the machine for the beat's bubble, there with no beat pressed
            too, so a press moves nothing. The bubble fills it (top-1, 28 px tall); the frame's
            own margin over the highest tag keeps it off the tags (plan v0.7 3.4). */}
        {/* One scale for every level (plan v0.7 3.3, 3.4): never narrower than one drawing
            unit a pixel, so a label is 10 px on any level and any screen, and a phone scrolls. */}
        <div
          data-zoom={zoom}
          style={{ width: `${zoom}%`, minWidth: `${Math.round((box.w * zoom) / 100)}px` }}
          className="relative pt-8"
        >
          <svg
            role="group"
            aria-label="Sơ đồ trợ lý: câu hỏi đi từ trái sang phải"
            data-see-through={seeThrough ? "on" : "off"}
            viewBox={[box.x, box.y, box.w, box.h].map((n) => n.toFixed(0)).join(" ")}
            className="h-auto w-full"
          >
            {/* Hand-inked: the outlines waver a little, the same way every time. */}
            <defs>
              <filter id={ink} x="-5%" y="-5%" width="110%" height="110%">
                <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="7" />
                <feDisplacementMap
                  in="SourceGraphic"
                  scale="1.4"
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </filter>
            </defs>

            <Slab slab={slab} arm={arm} />

            <g data-ink="" filter={`url(#${ink})`}>
              {/* The tool branch's belt, under the desk. */}
              {fork.map((type, k) => (
                <Belt
                  key={type}
                  line="tool"
                  from={k === 0 ? desk : forkCentre(k - 1)}
                  length={FORK_REACH}
                  pipe={toolPipe}
                  fault={pastDesk || (faultFork !== -1 && k > faultFork)}
                  dimmed={focused && forkIndex !== k}
                  after={type}
                />
              ))}
              {forkEnd && (
                <Belt
                  line="tool"
                  end
                  from={forkEnd}
                  length={FORK_TAIL - 0.15}
                  pipe={toolPipe}
                  fault={pastDesk || faultFork !== -1}
                  dimmed={focused && forkIndex !== fork.length - 1}
                />
              )}
              {cols.map((col, index) => {
                const key = col.join("+");
                const end = index === cols.length - 1;
                return (
                  <g key={key} data-column={key}>
                    {/* The belt to the next toy, cut after an empty search socket. */}
                    <Belt
                      line="main"
                      end={end}
                      from={centre(index)}
                      length={end ? TAIL - 0.1 : REACH}
                      pipe={col.every(isSearch) && !col.some(attached) ? "broken" : "flow"}
                      fault={faultCol !== -1 && index >= faultCol}
                      dimmed={focused && beatIndex !== (end ? index : index + 1)}
                      after={end ? undefined : key}
                    />
                    {main[index]?.map(toy)}
                  </g>
                );
              })}
              {side.map((stand) => (
                <g key={stand.type} data-column={stand.type} data-branch="">
                  {toy(stand)}
                </g>
              ))}
              {/* The tags last, over every toy: a toy drawn after a neighbour's tag hid its
                  letters (W1 seen through, the empty Chó gác's tag under the Bộ Óc). */}
              {labels && (
                <g data-callouts="">
                  {[...main.flat(), ...side].map((stand) => (
                    <Tag
                      key={stand.type}
                      env={env}
                      bench={bench}
                      stand={stand}
                      on={attached(stand.type)}
                      disabled={disabled}
                      seeThrough={seeThrough}
                      onPress={() => press(stand.type)}
                    />
                  ))}
                </g>
              )}
            </g>

            {/* The question as a slip of paper: it slides along the belt to the beat's toy and
                stops there. One move per press; nothing moves on its own (§1.2.6). */}
            {slipAt && beat !== null && (
              <g
                aria-hidden="true"
                data-slip=""
                data-at={beat}
                style={{
                  transform: `translate(${slipAt[0].toFixed(1)}px, ${slipAt[1].toFixed(1)}px)`,
                }}
                className="transition-transform duration-500 ease-out motion-reduce:transition-none"
              >
                <polygon
                  className="fill-surface stroke-fg"
                  strokeWidth={INK.cue}
                  points={pts([
                    iso(-0.3, -0.3, 0.05),
                    iso(0.3, -0.3, 0.05),
                    iso(0.3, 0.3, 0.05),
                    iso(-0.3, 0.3, 0.05),
                  ])}
                />
                <path d="M-6 -1h9M-4 2h7" className="stroke-fg-muted" strokeWidth="1" />
              </g>
            )}
            <g
              ref={chuyen}
              aria-hidden="true"
              data-chuyen=""
              data-at={rideAt}
              transform={`translate(${rideTo})`}
              // A marker, not a control: a press on it reaches the toy or the tag beneath.
              className="pointer-events-none"
            >
              <circle r="7" className="fill-surface stroke-edge stroke-[3]" />
              <circle r="2.5" className="fill-edge" />
            </g>
          </svg>

          {beatAt !== null && beat !== null && (
            <p
              aria-hidden="true"
              data-beat-bubble=""
              style={{
                left: `clamp(${halfBubble}, ${(beatAt * 100).toFixed(1)}%, 100% - ${halfBubble})`,
              }}
              className="absolute top-1 -translate-x-1/2 rounded-md border-2 border-fg bg-warning-tint px-3 py-1 font-mono text-xs font-bold whitespace-nowrap"
            >
              {narration}
            </p>
          )}
        </div>
      </div>

      <ul data-legend="" className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="w-5 rounded-full border-4 border-brand" />
          câu hỏi và trả lời
        </li>
        {fork.length > 0 && (
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="w-5 rounded-full border-4 border-accent" />
            lệnh gọi tool
          </li>
        )}
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-3 rounded-full border-2 border-dashed border-accent"
          />
          ổ trống, bấm để gắn
        </li>
      </ul>

      <div className="mt-2 flex items-center justify-end gap-1 text-sm">
        {scrolls && (
          <p data-machine-scroll="" className="mr-auto min-w-0 text-xs text-fg-muted">
            Máy dài hơn khung: vuốt ngang để xem hết.
          </p>
        )}
        {zoomButton(-1, "Thu nhỏ", "−")}
        <span className="w-14 shrink-0 text-center font-mono font-bold tabular-nums">{zoom}%</span>
        {zoomButton(1, "Phóng to", "+")}
      </div>

      {/* Not a live region: the page keeps one (§8, Q5). The pressed beat points here by
          aria-describedby, so the line is read with the button that brought it. */}
      <p id={readoutId} data-beat-readout="" className="mt-2 min-h-6 font-mono text-sm">
        {beat === null ? (
          <span className="text-fg-muted">
            {view
              ? "Bấm từng bước để xem câu đang theo dõi đi qua máy."
              : "Bấm từng bước để xem máy sẽ làm gì với câu hỏi."}
          </span>
        ) : (
          beatLine(beat, env, bench, view)
        )}
      </p>
    </figure>
  );
}
