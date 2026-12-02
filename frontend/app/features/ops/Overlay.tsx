import { useId, useMemo, type ReactElement } from "react";

import { VIZ_STAMP } from "~/features/workbench/copy";

import { geometry, LANES, limitY, scalesFor, sloY, timeTicks, VIEW } from "./chart";
import { OVERLAY_VI } from "./copy";
import type { SimResult } from "./simulate";

const RIGHT = VIEW.width - VIEW.right;

/**
 * The d3 overlay of rush-hour.md §6. d3 computes the scales, paths and bins (chart.ts); React
 * draws every node, with presentation attributes and token classes only (CSP: no `style`). No
 * transition anywhere: a knob change redraws the marks in place. Every drawn mark carries a
 * `data-ops-*` hook, so tests read the drawing, not its label.
 *
 * The previous run sits underneath as a ghost (faded, dashed), on the same scales.
 */
export function Overlay({
  result,
  previous,
}: {
  result: SimResult;
  previous: SimResult | null;
}): ReactElement {
  const titleId = useId();
  const { scales, now, ghost } = useMemo(() => {
    const scales = scalesFor(previous ? [result, previous] : [result]);
    return {
      scales,
      now: geometry(result, scales),
      ghost: previous ? geometry(previous, scales) : null,
    };
  }, [result, previous]);
  const limit = limitY(scales);
  const ticks = timeTicks(scales);
  const last = ticks.length - 1;
  const slo = sloY(scales);

  return (
    <figure data-ops-overlay="" className="min-w-0">
      {/* Below `lg` the figure scrolls inside its own box at a readable size; the page never
          scrolls sideways. The region is focusable so a keyboard can scroll it. */}
      <div
        tabIndex={0}
        role="region"
        aria-label={OVERLAY_VI.title}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-brand"
      >
        <svg
          viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
          role="img"
          aria-labelledby={titleId}
          className="block h-auto w-full min-w-[40rem] lg:min-w-0"
        >
          <title id={titleId}>{`${OVERLAY_VI.title}. ${OVERLAY_VI.caption(now.peak)}`}</title>

          {/* The RPM gauge against the provider's 15. */}
          <text x={0} y={LANES.rpm.top - 10} className="fill-fg text-[13px] font-semibold">
            {OVERLAY_VI.rpm}
          </text>
          {scales.rpm.domain()[1] !== undefined && (
            <text
              x={VIEW.left - 6}
              y={LANES.rpm.top + 4}
              textAnchor="end"
              className="fill-fg-muted text-[11px]"
            >
              {scales.rpm.domain()[1]}
            </text>
          )}
          <line
            x1={VIEW.left}
            x2={RIGHT}
            y1={LANES.rpm.bottom}
            y2={LANES.rpm.bottom}
            className="stroke-line-strong"
          />
          <line
            data-ops-rpm-limit=""
            x1={VIEW.left}
            x2={RIGHT}
            y1={limit}
            y2={limit}
            strokeDasharray="6 4"
            className="stroke-danger"
          />
          <text
            x={VIEW.left - 6}
            y={limit + 4}
            textAnchor="end"
            className="fill-danger text-[11px] font-semibold"
          >
            15
          </text>
          {ghost && (
            <g data-ops-ghost="rpm" className="opacity-30" fill="none" strokeDasharray="3 3">
              <path d={ghost.rpm.primary} strokeWidth={2} className="stroke-brand" />
              <path d={ghost.rpm.fallback} strokeWidth={2} className="stroke-success" />
            </g>
          )}
          <path
            data-ops-rpm="primary"
            d={now.rpm.primary}
            fill="none"
            strokeWidth={2}
            className="stroke-brand"
          />
          <path
            data-ops-rpm="fallback"
            d={now.rpm.fallback}
            fill="none"
            strokeWidth={2}
            className="stroke-success"
          />
          <Legend
            x={RIGHT}
            y={LANES.rpm.top - 10}
            items={[
              { label: OVERLAY_VI.primary, mark: "stroke-brand" },
              { label: OVERLAY_VI.fallback, mark: "stroke-success" },
              { label: OVERLAY_VI.limit, mark: "stroke-danger", dashed: true },
            ]}
          />

          {/* 429 bursts, and the retries that echo after them. */}
          <text x={0} y={LANES.waves.top - 10} className="fill-fg text-[13px] font-semibold">
            {OVERLAY_VI.waves}
          </text>
          <text
            x={VIEW.left - 6}
            y={LANES.waves.top + 4}
            textAnchor="end"
            className="fill-fg-muted text-[11px]"
          >
            {scales.waves.domain()[1]}
          </text>
          <line
            x1={VIEW.left}
            x2={RIGHT}
            y1={LANES.waves.bottom}
            y2={LANES.waves.bottom}
            className="stroke-line-strong"
          />
          {now.bursts.map((bar) => (
            <rect
              key={bar.x}
              data-ops-429={bar.count}
              x={bar.x}
              y={bar.y}
              width={bar.width}
              height={bar.height}
              className="fill-danger/40"
            />
          ))}
          {ghost && (
            <path
              data-ops-ghost="retry-wave"
              d={ghost.retryWave}
              fill="none"
              strokeWidth={1.5}
              strokeDasharray="3 3"
              className="stroke-warning opacity-40"
            />
          )}
          <path
            data-ops-retry-wave=""
            d={now.retryWave}
            strokeWidth={2}
            className="fill-warning/25 stroke-warning"
          />
          <Legend
            x={RIGHT}
            y={LANES.waves.top - 10}
            items={[
              { label: OVERLAY_VI.r429, mark: "fill-danger/40", box: true },
              { label: OVERLAY_VI.retries, mark: "stroke-warning" },
            ]}
          />

          {/* The rider: one tick per question, solid when answered. */}
          <text x={0} y={LANES.rider.top - 8} className="fill-fg text-[13px] font-semibold">
            {OVERLAY_VI.rider}
          </text>
          {now.rider.map((tick, index) => (
            <rect
              key={index}
              data-ops-rider={tick.answered ? "answered" : "refused"}
              x={tick.x - 0.75}
              y={LANES.rider.top}
              width={1.5}
              height={LANES.rider.bottom - LANES.rider.top}
              className={tick.answered ? "fill-fg" : "fill-line-strong"}
            />
          ))}
          <Legend
            x={RIGHT}
            y={LANES.rider.top - 8}
            items={[
              { label: OVERLAY_VI.riderOk, mark: "fill-fg", box: true },
              { label: OVERLAY_VI.riderRefused, mark: "fill-line-strong", box: true },
            ]}
          />

          {/* The wait strip with the 20 s SLO line. */}
          <text x={0} y={LANES.unanswered.top - 10} className="fill-fg text-[13px] font-semibold">
            {OVERLAY_VI.waits}
          </text>
          {now.unanswered.map((x, index) => (
            <rect
              key={index}
              data-ops-unanswered=""
              x={x - 1.5}
              y={LANES.unanswered.top}
              width={3}
              height={LANES.unanswered.bottom - LANES.unanswered.top}
              className="fill-danger"
            />
          ))}
          <text
            x={VIEW.left - 6}
            y={LANES.waits.top + 4}
            textAnchor="end"
            className="fill-fg-muted text-[11px]"
          >
            {`${Math.round((scales.wait.domain()[1] ?? 0) / 1_000)} s`}
          </text>
          <line
            x1={VIEW.left}
            x2={RIGHT}
            y1={LANES.waits.bottom}
            y2={LANES.waits.bottom}
            className="stroke-line-strong"
          />
          {ghost && (
            <g data-ops-ghost="waits" className="fill-fg-muted opacity-30">
              {ghost.waits.map((dot, index) => (
                <circle key={index} cx={dot.x} cy={dot.y} r={2} />
              ))}
            </g>
          )}
          {now.waits.map((dot, index) => (
            <circle
              key={index}
              data-ops-wait={dot.late ? "late" : "in-time"}
              cx={dot.x}
              cy={dot.y}
              r={2.5}
              className={dot.late ? "fill-danger" : "fill-brand"}
            />
          ))}
          <line
            data-ops-slo=""
            x1={VIEW.left}
            x2={RIGHT}
            y1={slo}
            y2={slo}
            strokeDasharray="6 4"
            className="stroke-danger"
          />
          <text
            x={VIEW.left - 6}
            y={slo + 4}
            textAnchor="end"
            className="fill-danger text-[11px] font-semibold"
          >
            20 s
          </text>
          <Legend
            x={RIGHT}
            y={LANES.unanswered.top - 10}
            items={[
              { label: OVERLAY_VI.slo, mark: "stroke-danger", dashed: true },
              { label: OVERLAY_VI.unanswered, mark: "fill-danger", box: true },
            ]}
          />

          {/* The shared time axis. */}
          {ticks.map((tick, index) => (
            <text
              key={tick.label}
              x={tick.at}
              y={LANES.axis}
              // The last label ends at the edge instead of running past it.
              textAnchor={index === last ? "end" : "middle"}
              className="fill-fg-muted text-[11px] tabular-nums"
            >
              {tick.label}
            </text>
          ))}
        </svg>
      </div>
      <figcaption className="mt-2 max-w-prose text-sm">{OVERLAY_VI.caption(now.peak)}</figcaption>
      <p data-viz-stamp="simulation" className="mt-1 text-xs text-fg-muted">
        {VIZ_STAMP.simulation}
        {previous && ` · ${OVERLAY_VI.ghost}`}
      </p>
    </figure>
  );
}

interface LegendItem {
  label: string;
  mark: string;
  dashed?: boolean;
  box?: boolean;
}

/**
 * Lays a legend out right to left with a fixed advance per character: SVG text cannot be
 * measured before it is drawn, and 6.2 units a character fits these 11-unit labels.
 */
function legendLayout(x: number, items: readonly LegendItem[]) {
  const placed: (LegendItem & { textX: number; markX: number })[] = [];
  let right = x;
  for (const item of [...items].reverse()) {
    const textX = right - item.label.length * 6.2;
    const markX = textX - 18;
    placed.push({ ...item, textX, markX });
    right = markX - 12;
  }
  return placed;
}

/** A right-aligned legend row: each item a short mark and its name. */
function Legend({ x, y, items }: { x: number; y: number; items: LegendItem[] }) {
  const placed = legendLayout(x, items);
  return (
    <g aria-hidden="true">
      {placed.map((item) => (
        <g key={item.label}>
          {item.box ? (
            <rect x={item.markX} y={y - 8} width={12} height={8} className={item.mark} />
          ) : (
            <line
              x1={item.markX}
              x2={item.markX + 12}
              y1={y - 4}
              y2={y - 4}
              strokeWidth={2}
              strokeDasharray={item.dashed ? "4 2" : undefined}
              className={item.mark}
            />
          )}
          <text x={item.textX} y={y} className="fill-fg-muted text-[11px]">
            {item.label}
          </text>
        </g>
      ))}
    </g>
  );
}
