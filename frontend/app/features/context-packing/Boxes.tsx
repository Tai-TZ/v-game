import type { ReactElement } from "react";

import { CAP } from "./config";
import { BOXES_VI, OUTCOME_VI } from "./copy";
import type { Box, Outcome } from "./simulate";

export const TONE: Readonly<Record<Outcome, string>> = {
  du: "text-success",
  lan: "text-warning",
  cu: "text-danger",
  thieu: "text-danger",
};

const H = 12;

/** One box: what was read, by part, then the room kept for the answer at the far end. */
function Bar({ box, reserve }: { box: Box; reserve: number }): ReactElement {
  const { fixed, byRole } = box;
  const parts = [
    { key: "fixed", tokens: fixed, className: "fill-ink" },
    { key: "can", tokens: byRole.can, className: "fill-brand" },
    { key: "cu", tokens: byRole.cu, className: "fill-danger" },
    { key: "khac", tokens: byRole.sao + byRole.khac, className: "fill-line-strong" },
  ];
  let x = 0;
  return (
    <svg
      viewBox={`0 0 ${CAP} ${H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      data-cp-bar=""
      className="mt-2 h-4 w-full rounded-sm bg-subtle"
    >
      <rect x={CAP - reserve} y={0} width={reserve} height={H} className="fill-highlight" />
      {parts.map(({ key, tokens, className }) => {
        const from = x;
        x += tokens;
        return <rect key={key} x={from} y={0} width={tokens} height={H} className={className} />;
      })}
    </svg>
  );
}

const KEYS = [
  { key: "fixed", className: "bg-ink" },
  { key: "can", className: "bg-brand" },
  { key: "cu", className: "bg-danger" },
  { key: "khac", className: "bg-line-strong" },
  { key: "reserve", className: "bg-highlight" },
] as const;

/** The sample's boxes, one row per question. The bars are for the eye; each row says the same. */
export function Boxes({
  boxes,
  reserve,
  open,
  onOpen,
}: {
  boxes: readonly Box[];
  reserve: number;
  /** Index of the box shown below. */
  open: number;
  onOpen: (index: number) => void;
}): ReactElement {
  return (
    <div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
        {KEYS.map(({ key, className }) => (
          <li key={key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`size-3 shrink-0 rounded-sm ${className}`} />
            {BOXES_VI.keys[key]}
          </li>
        ))}
      </ul>
      <ol data-cp-boxes="" className="mt-3 divide-y divide-line border-y border-line">
        {boxes.map((box, i) => (
          <li
            key={box.question.id}
            data-cp-box={i + 1}
            data-outcome={box.outcome}
            className="py-2 text-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <button
                type="button"
                aria-pressed={i === open}
                onClick={() => onOpen(i)}
                className={`min-h-11 min-w-0 text-left underline underline-offset-4 ${
                  i === open ? "font-semibold" : ""
                }`}
              >
                {i + 1}. {box.question.user}
              </button>
              <span className={`shrink-0 pt-3 font-semibold ${TONE[box.outcome]}`}>
                {OUTCOME_VI[box.outcome]}
              </span>
            </div>
            <Bar box={box} reserve={reserve} />
            <p className="mt-1 text-xs text-fg-muted tabular-nums">{BOXES_VI.row(box)}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
