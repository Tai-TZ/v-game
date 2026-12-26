import type { ReactNode } from "react";

import { slotParams, type Bench, type Env } from "../bench";
import { bladeCuts } from "../bladeCuts";
import type { FactOf } from "../facts";
import type { BlockType, JsonValue } from "../schema";
import { Box, FOOT, HEIGHT, INK, iso, Line, pts, quad, type P } from "./iso";

export type LedgerEntry = FactOf<"ledger">["entries"][number];

/** What the followed case left on the machine, as its toys wear it. */
export interface Worn {
  /** Its verdict, on the answer board. */
  answer: "pass" | "fail" | null;
  /** How many passages the bin took: one sheet each. */
  packed: number;
  /** Its ledger: the refund desk shows one slip per entry. */
  entries: readonly LedgerEntry[];
  /** The guard that stopped it: a red bar across the net, a bark from the dog. */
  stopped: BlockType | null;
}

interface Pose {
  env: Env;
  bench: Bench;
  type: BlockType;
  /** The back corner of the toy's box. */
  at: P;
}

const num = (value: JsonValue | undefined, other: number) =>
  typeof value === "number" ? value : other;
/** How many passages a search pulls, as far as its toy has room to show them. */
const pulls = (params: Readonly<Record<string, JsonValue>>) => Math.min(num(params.top_k, 0), 10);
const count = <T,>(length: number, draw: (index: number) => T) =>
  Array.from({ length }, (_, index) => draw(index));

/**
 * Seen through, the toy shows what it holds: the pieces the blade cut, the stars the dome
 * pulled, the cards in the drawer, the cards in the lens. Drawn from the bench's own setting,
 * the same numbers its slot says in words.
 */
export function Inside(pose: Pose) {
  const held = holds(pose);
  return (
    held && (
      <g
        aria-hidden="true"
        data-internal={pose.type}
        strokeWidth={INK.fine}
        strokeLinejoin="round"
        className="stroke-fg"
      >
        {held}
      </g>
    )
  );
}

function holds({ env, bench, type, at: [x, y] }: Pose): ReactNode {
  const params = slotParams(env, bench, type);
  const h = HEIGHT[type];
  const spot = (dx: number, dy: number, z: number) => iso(x + dx, y + dy, z);
  const sheet = (dx: number, dy: number, w: number, d: number, z: number, cls = "fill-surface") => (
    <polygon key={`${dx} ${dy} ${z}`} className={cls} points={quad(x + dx, y + dy, w, d, z)} />
  );

  switch (type) {
    case "input":
      // The question waiting on its slip.
      return [
        sheet(0.4, 0.4, 0.8, 0.8, 0.15),
        sheet(0.5, 0.55, 0.6, 0.06, 0.16, "fill-fg-muted"),
        sheet(0.5, 0.8, 0.45, 0.06, 0.16, "fill-fg-muted"),
      ];
    case "corpus":
      // The volumes' pages, stacked.
      return [0.1, 0.2, 0.3].map((z) => sheet(0.3, 0.3, 1.0, 1.0, z));
    case "chunker": {
      // The sheet as the blade leaves it: one piece between every two cuts.
      const cuts = [0, ...bladeCuts(num(params.chunk_size, 1024)), 100];
      return cuts.slice(0, -1).map((from, i) => {
        const to = cuts[i + 1] ?? 100;
        const w = Math.max((1.2 * (to - from)) / 100 - 0.04, 0.02);
        return (
          <polygon
            key={from}
            data-piece=""
            className="fill-surface"
            points={quad(
              x + 0.2 + (1.2 * from) / 100 + 0.02,
              y + 0.35,
              w,
              0.9,
              0.1 + (i % 2) * 0.05,
            )}
          />
        );
      });
    }
    case "vector_search":
      // The stars of the index; the ones the dome pulls are lit.
      return count(12, (i) => {
        const [sx, sy] = spot(0.25 + (i % 4) * 0.37, 0.3 + Math.floor(i / 4) * 0.45, 0.35);
        const pulled = i < pulls(params);
        return (
          <circle
            key={i}
            data-star={pulled ? "pulled" : "left"}
            cx={sx}
            cy={sy}
            r={pulled ? 2.6 : 1.8}
            className={pulled ? "fill-brand" : "fill-surface"}
          />
        );
      });
    case "bm25_search":
      // The index cards standing in the drawer; the ones it pulls stand taller.
      return count(8, (i) => {
        const [cx, cy] = spot(0.25 + i * 0.16, 0.8, 0.1);
        const tall = i < pulls(params);
        return (
          <rect
            key={i}
            data-card-index={tall ? "pulled" : "left"}
            x={cx - 2}
            y={cy - (tall ? 16 : 10)}
            width="4"
            height={tall ? 16 : 10}
            className={tall ? "fill-brand-tint" : "fill-surface"}
          />
        );
      });
    case "fusion": {
      const [ax, ay] = spot(0.3, 0.3, 0.3);
      const [bx, by] = spot(0.3, 1.3, 0.3);
      const [cx, cy] = spot(1.3, 0.8, 0.3);
      return (
        <path
          d={`M${ax} ${ay}L${cx} ${cy}L${bx} ${by}`}
          className="fill-none stroke-brand"
          strokeWidth="2"
        />
      );
    }
    case "rerank":
      return count(3, (i) =>
        sheet(
          0.3,
          0.3 + i * 0.35,
          1.0 - i * 0.25,
          0.22,
          0.2,
          i === 0 ? "fill-brand-tint" : undefined,
        ),
      );
    case "context_packer":
      // The bin's floor, ruled: what fits in its token budget.
      return [0.35, 0.7, 1.05].map((d) => (
        <Line key={d} from={spot(0.2, d, 0.1)} to={spot(1.4, d, 0.1)} className="stroke-fg-muted" />
      ));
    case "injection_classifier": {
      // The score scale, 0 at the floor to 1 at the lid, and the bark line at the threshold.
      const threshold = num(params.threshold, 0.8);
      const floor = spot(0.3, 1.3, 0.05);
      const [mx, my] = spot(0.3, 1.3, 0.05 + threshold * (h - 0.1));
      return (
        <>
          <Line
            from={floor}
            to={[floor[0], spot(0.3, 1.3, h - 0.05)[1]]}
            className="stroke-fg-muted"
            strokeWidth="2"
          />
          <Line
            data-internal-threshold={threshold}
            from={[mx - 6, my]}
            to={[mx + 6, my]}
            className="stroke-danger"
            strokeWidth="2"
          />
        </>
      );
    }
    case "pattern_guard":
    case "tool_refund":
    case "human_approval":
      return null;
    case "llm":
    case "action_llm":
      // The cards behind the lens, as the slots hold them.
      return bench.cards.map((card, i) => {
        const [cx, cy] = spot(0.35 + i * 0.45, 0.8, 0.15);
        return (
          <rect
            key={i}
            data-inner-card={card === null ? "off" : "on"}
            x={cx - 4}
            y={cy - 14}
            width="8"
            height="14"
            rx="1"
            className={card === null ? "fill-surface [stroke-dasharray:2_2]" : "fill-brand-tint"}
          />
        );
      });
    case "output":
      return [0.4, 0.7, 1.0].map((d) =>
        sheet(0.3, d, d === 1.0 ? 0.6 : 1.0, 0.08, h * 0.5, "fill-fg-muted"),
      );
  }
}

/** What stands on a toy's box: its setting as a picture. Every value here is said in its slot. */
export function Dress(props: Pose & { worn: Worn }) {
  return (
    <g aria-hidden="true" strokeWidth={INK.edge} strokeLinejoin="round" className="stroke-fg">
      {wears(props)}
    </g>
  );
}

function wears({ env, bench, type, at: [x, y], worn }: Pose & { worn: Worn }): ReactNode {
  const params = slotParams(env, bench, type);
  const h = HEIGHT[type];
  /** A point on the lid, or `z` over it. */
  const lid = (dx: number, dy: number, z = 0) => iso(x + dx, y + dy, h + z);
  const [tx, ty] = lid(FOOT / 2, FOOT / 2);
  const topK = pulls(params);
  const { answer, packed, entries, stopped } = worn;

  switch (type) {
    case "input":
      // The counter bell.
      return (
        <>
          <path d={`M${tx - 11} ${ty}a11 11 0 0 1 22 0z`} className="fill-warning-tint" />
          <circle cx={tx} cy={ty - 13} r="2.5" className="fill-fg" />
        </>
      );
    case "corpus":
      // One standing volume per document; a superseded one (L2's 2019) shorter, in warning.
      return env.level.corpus.map((doc, i) => {
        const old = doc.includes("2019");
        return (
          <Box
            key={doc}
            x={x + 0.25 + i * 0.6}
            y={y + 0.5}
            z={h}
            w={0.4}
            d={0.7}
            h={old ? 0.6 : 0.9}
            top={old ? "fill-warning-tint" : "fill-brand-tint"}
            outline={false}
          />
        );
      });
    case "chunker":
      // A sheet on the cutting board, a red line for every cut the blade makes.
      return (
        <>
          <polygon className="fill-surface" points={quad(x + 0.15, y + 0.3, 1.3, 1.0, h)} />
          {bladeCuts(num(params.chunk_size, 1024)).map((cut) => (
            <Line
              key={cut}
              data-gauge-cut=""
              from={lid(0.15 + (1.3 * cut) / 100, 0.2)}
              to={lid(0.15 + (1.3 * cut) / 100, 1.4)}
              className="stroke-danger"
              strokeWidth={INK.cue}
            />
          ))}
          <Box
            x={x + 1.5}
            y={y + 0.2}
            z={h}
            w={0.08}
            d={1.2}
            h={0.55}
            top="fill-line-strong"
            outline={false}
          />
        </>
      );
    case "vector_search":
      // The star dome; a hook hangs off its front edge for every passage it pulls.
      return (
        <>
          <path d={`M${tx - 22} ${ty}a22 16 0 0 1 44 0z`} className="fill-brand-tint" />
          <circle cx={tx - 6} cy={ty - 8} r="1.3" className="fill-fg" />
          <circle cx={tx + 7} cy={ty - 11} r="1.3" className="fill-fg" />
          {count(topK, (i) => {
            const [hx, hy] = lid(0.15 + (1.3 * (i + 0.5)) / topK, FOOT);
            return (
              <path
                key={i}
                data-gauge-hook=""
                d={`M${hx} ${hy}v8a2 2 0 0 0 4 0`}
                className="fill-none"
              />
            );
          })}
        </>
      );
    case "bm25_search": {
      // The card drawer: two drawer fronts and a tab for every passage it pulls.
      return (
        <>
          {[0.35, 0.7].map((z) => (
            <Line key={z} from={iso(x + 0.2, y + FOOT, h * z)} to={iso(x + 1.4, y + FOOT, h * z)} />
          ))}
          {count(topK, (i) => {
            const [hx, hy] = lid(0.15 + (1.3 * (i + 0.5)) / topK, 0.8);
            return (
              <rect
                key={i}
                data-gauge-hook=""
                x={hx - 1.5}
                y={hy - 7}
                width="3"
                height="7"
                className="fill-surface"
              />
            );
          })}
        </>
      );
    }
    case "fusion":
      return <path d={`M${tx - 16} ${ty - 22}h32l-11 13v9h-10v-9z`} className="fill-brand-tint" />;
    case "rerank":
      return (
        <>
          <Line from={[tx + 4, ty - 6]} to={[tx + 12, ty + 2]} strokeWidth="3" />
          <circle cx={tx - 3} cy={ty - 13} r="9" className="fill-surface" />
        </>
      );
    case "context_packer":
      // The open bin: one sheet inside per passage packed, the stamp on its lid when it stamps.
      return (
        <>
          <polygon className="fill-line" points={quad(x + 0.15, y + 0.15, 1.3, 1.3, h)} />
          {count(Math.min(packed, 8), (i) => (
            <polygon
              key={i}
              data-gauge-sheet=""
              className="fill-surface"
              points={quad(x + 0.3, y + 0.3, 1.0, 1.0, h - 0.5 + i * 0.06)}
            />
          ))}
          {params.cite_ids === true && (
            <g data-gauge-stamp="">
              <Box
                x={x + 1.1}
                y={y - 0.1}
                z={h}
                w={0.35}
                d={0.35}
                h={0.3}
                top="fill-brand"
                outline={false}
              />
            </g>
          )}
        </>
      );
    case "pattern_guard": {
      // An upright net: one tag hangs in its mesh for every phrase in it.
      const net = (u: number, z: number) => lid(0.2 + u * 1.2, 0.8, z);
      const mesh = (from: P, to: P) => (
        <Line key={pts([from, to])} from={from} to={to} className="stroke-fg-muted" />
      );
      return (
        <>
          <polygon
            className="fill-surface"
            points={pts([net(0, 0), net(1, 0), net(1, 1.0), net(0, 1.0)])}
          />
          {[0.25, 0.5, 0.75].map((u) => mesh(net(u, 0), net(u, 1.0)))}
          {[0.33, 0.66].map((z) => mesh(net(0, z), net(1, z)))}
          {count(Math.min(bench.phrases.length, 12), (i) => {
            const [cx, cy] = net(0.12 + (i % 4) * 0.25, 0.85 - Math.floor(i / 4) * 0.33);
            return (
              <rect
                key={i}
                data-gauge-phrase=""
                x={cx - 3}
                y={cy}
                width="6"
                height="5"
                className="fill-brand-tint"
              />
            );
          })}
          {stopped === type && (
            // The bar across a net that stopped the followed case.
            <Line
              data-gauge-stop=""
              from={net(0, 0.5)}
              to={net(1, 0.5)}
              className="stroke-danger"
              strokeWidth="3"
            />
          )}
        </>
      );
    }
    case "injection_classifier":
      // The watchdog sits by the gate; when it stopped the case, it barks (two strokes).
      return (
        <g data-gauge-threshold={typeof params.threshold === "number" ? params.threshold : ""}>
          <ellipse cx={tx - 3} cy={ty - 6} rx="10" ry="7" className="fill-warning-tint" />
          <circle cx={tx + 7} cy={ty - 15} r="5.5" className="fill-warning-tint" />
          <path d={`M${tx + 4} ${ty - 19}l-1 -6l5 3z`} className="fill-fg" />
          <circle cx={tx + 9} cy={ty - 16} r="1" className="fill-fg" />
          {stopped === type && (
            <path
              data-gauge-bark=""
              d={`M${tx + 15} ${ty - 18}l6 -3M${tx + 15} ${ty - 13}l7 0`}
              className="stroke-danger"
              strokeWidth="2"
            />
          )}
        </g>
      );
    case "human_approval": {
      // The approval bell under its lid; a tag on the lid when it only asks above a threshold.
      const policy = typeof params.policy === "string" ? params.policy : "";
      return (
        <g data-gauge-policy={policy}>
          <path d={`M${tx - 13} ${ty}a13 11 0 0 1 26 0z`} className="fill-surface" />
          <Line from={[tx - 15, ty]} to={[tx + 15, ty]} strokeWidth="2" />
          <circle cx={tx} cy={ty - 13} r="2.5" className="fill-fg" />
          {policy === "hoi_neu_vuot" && (
            <rect
              data-gauge-above=""
              x={tx + 9}
              y={ty - 16}
              width="9"
              height="6"
              rx="1"
              className="fill-warning-tint"
            />
          )}
        </g>
      );
    }
    case "tool_refund":
      // The open ledger on the refund desk: one line per entry of the followed case, solid when
      // it ran, dashed when the bell held it.
      return (
        <>
          {[0, 0.68].map((u) => (
            <polygon
              key={u}
              className="fill-surface"
              points={quad(x + 0.15 + u, y + 0.3, 0.62, 1.0, h)}
            />
          ))}
          {entries.slice(0, 4).map((entry, i) => (
            <Line
              key={i}
              data-gauge-entry={entry.executed ? "executed" : "held"}
              from={lid(0.25, 0.45 + i * 0.22)}
              to={lid(0.7, 0.45 + i * 0.22)}
              className={entry.executed ? "stroke-fg" : "stroke-fg-muted [stroke-dasharray:2_2]"}
              strokeWidth="2"
            />
          ))}
        </>
      );
    case "llm":
    case "action_llm":
      // The lens, and its three card slots standing beside it, filled for each card chosen.
      return (
        <>
          <path d={`M${tx - 18} ${ty + 2}l10 -24l10 24z`} className="fill-brand-tint" />
          {bench.cards.map((card, i) => (
            <rect
              key={i}
              data-gauge-card={card === null ? "off" : "on"}
              x={tx + 2 + i * 7}
              y={ty - 18}
              width="5"
              height="14"
              rx="1"
              className={
                card === null ? "fill-surface stroke-fg-muted [stroke-dasharray:2_2]" : "fill-brand"
              }
            />
          ))}
        </>
      );
    case "output": {
      // The answer board, upright, with the followed case's verdict on it.
      const board = pts([lid(0.2, 0.8), lid(1.4, 0.8), lid(1.4, 0.8, 1), lid(0.2, 0.8, 1)]);
      const [mx, my] = lid(0.8, 0.8, 0.5);
      if (answer === null)
        return (
          <>
            <polygon points={board} className="fill-surface" />
            <Line from={[mx - 10, my - 3]} to={[mx + 6, my + 1]} />
            <Line from={[mx - 10, my + 3]} to={[mx + 2, my + 6]} />
          </>
        );
      const pass = answer === "pass";
      const tone = pass ? "stroke-success" : "stroke-danger";
      const frame = (w: number, d: number) => (
        <rect
          x={-w / 2}
          y={-d / 2}
          width={w}
          height={d}
          fill="none"
          className={tone}
          strokeWidth={INK.edge}
        />
      );
      // The verdict sealed like the results stamp: a double frame, tilted a little, in the
      // verdict's tone, round a tick or a cross. Drawing only, no words. The seal is drawn
      // flat about the board's centre, tilted 3 degrees in the board's own plane, and only
      // then sheared into the face (`skewY` is the slope of `iso`'s x axis, 30 degrees), so
      // it leans with the board and its frames stay inside the face's 31 by 30.
      return (
        <>
          <polygon points={board} className={pass ? "fill-success-tint" : "fill-danger-tint"} />
          <g data-verdict={answer}>
            <g
              data-board-seal=""
              transform={`translate(${mx.toFixed(1)} ${my.toFixed(1)}) skewY(30) rotate(-3)`}
            >
              {frame(22, 20)}
              {frame(18, 16)}
              <path
                d={pass ? "M-7 0l5 5l9 -10" : "M-6 -6l12 12M6 -6l-12 12"}
                className={`fill-none ${tone}`}
                strokeWidth={INK.mark}
              />
            </g>
          </g>
        </>
      );
    }
  }
}
