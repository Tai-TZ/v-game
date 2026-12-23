import type { ReactElement } from "react";

import { CAP } from "./config";
import { CHART_VI, integer } from "./copy";
import { STAR_RULES } from "./grade";
import type { Play } from "./simulate";

const SLOT = 10;
const BAR = 7;
const H = 100;
/** Room under the bars for the compaction marks. */
const FOOT = 8;

/**
 * One bar per request: what the cache already held at the bottom, what was read fresh on top, a
 * mark under the requests that compacted first, and a frame around the turn whose box is open.
 * The drawing is for the eye; the table under it carries the same numbers.
 */
export function TurnChart({ play, turn }: { play: Play; turn: number }): ReactElement {
  const width = play.requests.length * SLOT;
  const y = (tokens: number) => (H * tokens) / CAP;
  return (
    <figure data-hc-chart="">
      <svg
        viewBox={`0 0 ${width} ${H + FOOT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        className="h-48 w-full rounded-md bg-subtle"
      >
        {play.requests.map((r) => {
          const x = (r.turn - 1) * SLOT + (SLOT - BAR) / 2;
          return (
            <g key={r.turn} data-hc-bar={r.turn}>
              {r.turn === turn && (
                <rect
                  x={(r.turn - 1) * SLOT}
                  y={0}
                  width={SLOT}
                  height={H + FOOT}
                  className="fill-highlight"
                />
              )}
              <rect
                x={x}
                y={H - y(r.cached)}
                width={BAR}
                height={y(r.cached)}
                className="fill-line-strong"
              />
              <rect
                x={x}
                y={H - y(r.total)}
                width={BAR}
                height={y(r.total - r.cached)}
                className="fill-brand"
              />
              {r.compacted && (
                <rect x={x} y={H + 2} width={BAR} height={FOOT - 3} className="fill-ink" />
              )}
            </g>
          );
        })}
        <line
          x1={0}
          x2={width}
          y1={H - STAR_RULES.maxPeak}
          y2={H - STAR_RULES.maxPeak}
          strokeDasharray="5 4"
          vectorEffect="non-scaling-stroke"
          className="stroke-ink stroke-1"
        />
        <line
          x1={0}
          x2={width}
          y1={0.5}
          y2={0.5}
          vectorEffect="non-scaling-stroke"
          className="stroke-danger stroke-2"
        />
      </svg>
      <figcaption className="mt-2 text-xs text-fg-muted">
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          <Key className="bg-line-strong">{CHART_VI.cached}</Key>
          <Key className="bg-brand">{CHART_VI.fresh}</Key>
          <Key className="bg-ink">{CHART_VI.compacted}</Key>
        </ul>
        <p className="mt-1">
          {CHART_VI.limit}. {CHART_VI.room}.
        </p>
      </figcaption>
      <details className="mt-2 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4">
          {CHART_VI.table}
        </summary>
        <div
          className="max-h-72 overflow-auto"
          tabIndex={0}
          role="region"
          aria-label={CHART_VI.table}
        >
          <table className="w-full text-right tabular-nums">
            <thead>
              <tr>
                {CHART_VI.columns.map((name) => (
                  <th key={name} scope="col" className="px-2 py-1 font-semibold">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {play.requests.map((r) => (
                <tr key={r.turn} className="border-t border-line">
                  <th scope="row" className="px-2 py-1 font-normal">
                    {r.turn}
                  </th>
                  <td className="px-2 py-1">{integer(r.total)}</td>
                  <td className="px-2 py-1">{integer(r.cached)}</td>
                  <td className="px-2 py-1">{r.compacted ? CHART_VI.yes : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function Key({ className, children }: { className: string; children: string }): ReactElement {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden="true" className={`size-3 shrink-0 rounded-sm ${className}`} />
      {children}
    </li>
  );
}
