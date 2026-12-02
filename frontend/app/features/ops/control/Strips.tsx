import { useId, useMemo, type ReactElement } from "react";

import { VIZ_STAMP } from "~/features/workbench/copy";

import { integer, decimal, STRIPS_VI } from "./copy";
import type { Rule } from "./config";
import type { Episode } from "./rules";
import { AXIS_Y, geometry, LANE, VIEW, VIEW_HEIGHT } from "./stripGeometry";
import type { Series } from "./telemetry";

const RIGHT = VIEW.width - VIEW.right;

/**
 * Each rule's tone, shared by its value, its line and its labels (L1…L4): the label carries the
 * rule's number, so the tone is never the only cue.
 */
export const RULE_TONES: readonly { stroke: string; fill: string }[] = [
  { stroke: "stroke-danger", fill: "fill-danger" },
  { stroke: "stroke-warning", fill: "fill-warning" },
  { stroke: "stroke-success", fill: "fill-success" },
  { stroke: "stroke-ink", fill: "fill-ink" },
];
const FALLBACK_TONE = { stroke: "stroke-danger", fill: "fill-danger" };
const tone = (rule: number) => RULE_TONES[rule % RULE_TONES.length] ?? FALLBACK_TONE;

/** An axis number in its metric's own form: whole numbers with dots, rates with a comma. */
const tick = (v: number) => (Number.isInteger(v) ? integer(v) : decimal(v));

/**
 * The d3 strips of control-room.md §6: five stacked strips, one per metric, on one 14-day axis,
 * with the episode lane on top. d3 computes the scales and paths (strips.ts); React draws every
 * node, with presentation attributes and token classes only (CSP: no `style`), and no transition
 * anywhere: a rule edit redraws the marks in place.
 *
 * Every rule mark carries a hook: `data-cr-threshold` and `data-cr-baseline` inside the strip of
 * the rule's metric (`data-cr-strip`), `data-cr-episode` in the lane. Incident bands
 * (`data-cr-incident`) are drawn only with `showIncidents`, which the page sets after the first
 * grade (spec §6: finding the incidents is part of the task), and only for the sample.
 */
export function Strips({
  series,
  rules,
  episodes,
  showIncidents = false,
}: {
  series: Series;
  rules: readonly Rule[];
  episodes: readonly Episode[];
  showIncidents?: boolean;
}): ReactElement {
  const titleId = useId();
  const g = useMemo(
    () => geometry(series, rules, episodes, showIncidents),
    [series, rules, episodes, showIncidents],
  );
  const lastDay = g.days.length - 1;

  return (
    <figure data-cr-strips="" className="min-w-0">
      <Legend showIncidents={showIncidents} />
      {/* Below `xl` the figure scrolls inside its own box at a readable size; the page never
          scrolls sideways. The region is focusable so a keyboard can scroll it. */}
      <div
        tabIndex={0}
        role="region"
        aria-label={STRIPS_VI.region}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-brand"
      >
        <svg
          viewBox={`0 0 ${VIEW.width} ${VIEW_HEIGHT}`}
          role="img"
          aria-labelledby={titleId}
          className="block h-auto w-full min-w-[44rem] xl:min-w-0"
        >
          <title id={titleId}>{STRIPS_VI.title}</title>

          {g.weekends.map((w) => (
            <rect
              key={w.x}
              data-cr-weekend=""
              x={w.x}
              y={g.top}
              width={w.width}
              height={g.bottom - g.top}
              className="fill-subtle"
            />
          ))}
          {g.incidents.map((band) => (
            <g key={band.id} data-cr-incident={band.id}>
              <rect
                x={band.x}
                y={g.top}
                width={band.width}
                height={g.bottom - g.top}
                className="fill-accent-tint"
              />
              <text x={band.x + 3} y={g.top + 11} className="fill-fg text-[14px] font-semibold">
                {band.id}
              </text>
            </g>
          ))}
          <path d={g.grid} fill="none" strokeWidth={1} className="stroke-line" />

          {/* The episode lane: one row per rule, at the top. */}
          <text x={0} y={LANE.top - 12} className="fill-fg text-[15px] font-semibold">
            {STRIPS_VI.lane}
          </text>
          {rules.length === 0 && (
            <text x={VIEW.left} y={LANE.top + 10} className="fill-fg-muted text-[14px]">
              {STRIPS_VI.noRules}
            </text>
          )}
          {rules.map((_, i) => (
            <text
              key={i}
              x={VIEW.left - 6}
              y={LANE.top + i * LANE.row + LANE.bar}
              textAnchor="end"
              className="fill-fg-muted text-[14px]"
            >
              {STRIPS_VI.row(i)}
            </text>
          ))}
          {g.episodes.map((e) => (
            <rect
              key={`${e.rule}-${e.x}`}
              data-cr-episode={e.rule}
              data-cr-metric={e.metric}
              data-cr-merged={e.count}
              x={e.x}
              y={e.y}
              width={e.width}
              height={LANE.bar}
              className="fill-danger"
            />
          ))}

          {g.strips.map((s) => (
            <g key={s.metric} data-cr-strip={s.metric}>
              <text x={0} y={s.top - 10} className="fill-fg text-[15px] font-semibold">
                {STRIPS_VI.strip(s.metric)}
                {s.clipped && (
                  <tspan data-cr-clipped="" className="fill-fg-muted text-[14px] font-normal">
                    {` · ${STRIPS_VI.clipped}`}
                  </tspan>
                )}
              </text>
              <text
                x={VIEW.left - 6}
                y={s.top + 4}
                textAnchor="end"
                className="fill-fg-muted text-[14px] tabular-nums"
              >
                {tick(s.domain[1])}
              </text>
              <text
                x={VIEW.left - 6}
                y={s.bottom}
                textAnchor="end"
                className="fill-fg-muted text-[14px] tabular-nums"
              >
                {tick(s.domain[0])}
              </text>
              <line
                x1={VIEW.left}
                x2={RIGHT}
                y1={s.bottom}
                y2={s.bottom}
                className="stroke-line-strong"
              />
              <path data-cr-spread="" d={s.spread} className="fill-brand/15" />
              <path
                data-cr-line=""
                d={s.line}
                fill="none"
                strokeWidth={1}
                className="stroke-brand/60"
              />
              {/* What each long-window rule compares: its own trailing value. */}
              {s.values.map((v) => (
                <g key={v.rule} data-cr-rule-value={v.rule}>
                  <path d={v.d} fill="none" strokeWidth={1.5} className={tone(v.rule).stroke} />
                  <text
                    x={VIEW.left + 2}
                    y={v.labelY - 4}
                    className={`${tone(v.rule).fill} text-[14px] font-semibold`}
                  >
                    {STRIPS_VI.mark(v.rule)}
                  </text>
                </g>
              ))}
              {s.baselines.map((b) => (
                <g key={b.rule} data-cr-baseline={b.rule}>
                  <path
                    d={b.d}
                    fill="none"
                    strokeWidth={1.5}
                    strokeDasharray="2 3"
                    className={tone(b.rule).stroke}
                  />
                  <text
                    x={RIGHT - 2}
                    y={b.labelY - 4}
                    textAnchor="end"
                    className={`${tone(b.rule).fill} text-[14px] font-semibold`}
                  >
                    {STRIPS_VI.mark(b.rule)}
                  </text>
                </g>
              ))}
              {s.thresholds.map((t) => (
                <g key={t.rule} data-cr-threshold={t.rule}>
                  <line
                    x1={VIEW.left}
                    x2={RIGHT}
                    y1={t.y}
                    y2={t.y}
                    strokeWidth={1.5}
                    strokeDasharray="6 4"
                    className={tone(t.rule).stroke}
                  />
                  <text
                    x={RIGHT - 2}
                    y={t.y - 4}
                    textAnchor="end"
                    className={`${tone(t.rule).fill} text-[14px] font-semibold`}
                  >
                    {STRIPS_VI.mark(t.rule)}
                  </text>
                </g>
              ))}
            </g>
          ))}

          {/* The shared 14-day axis. */}
          <text x={0} y={AXIS_Y} className="fill-fg-muted text-[14px]">
            {STRIPS_VI.day}
          </text>
          {g.days.map((d, index) => (
            <text
              key={d.label}
              x={d.x}
              y={AXIS_Y}
              textAnchor={index === lastDay ? "end" : "middle"}
              className="fill-fg-muted text-[14px] tabular-nums"
            >
              {d.label}
            </text>
          ))}
        </svg>
      </div>
      <figcaption className="mt-2 max-w-prose text-sm">{STRIPS_VI.caption}</figcaption>
      <p data-viz-stamp="simulation" className="mt-1 text-xs text-fg-muted">
        {VIZ_STAMP.simulation}
      </p>
    </figure>
  );
}

interface LegendItem {
  label: string;
  /** The mark's look, in the drawing's own colours. */
  mark: string;
}

const LINE = "inline-block h-0.5 w-4 shrink-0";
const DASHED = "inline-block w-4 shrink-0 border-t-2 border-dashed";
const DOTTED = "inline-block w-4 shrink-0 border-t-2 border-dotted";
const BOX = "inline-block size-3 shrink-0";

const LEGEND: readonly LegendItem[] = [
  { label: STRIPS_VI.hourly, mark: `${LINE} bg-brand/60` },
  { label: STRIPS_VI.spread, mark: `${BOX} bg-brand/15` },
  { label: STRIPS_VI.ruleValue, mark: `${LINE} bg-fg` },
  { label: STRIPS_VI.threshold, mark: `${DASHED} border-fg` },
  { label: STRIPS_VI.baseline, mark: `${DOTTED} border-fg` },
  { label: STRIPS_VI.episode, mark: `${BOX} bg-danger` },
  { label: STRIPS_VI.weekend, mark: `${BOX} bg-subtle border border-line` },
];

/**
 * Every mark of the drawing, named once in HTML above it (rush-hour's final review M2): it wraps
 * with the page at the page's type size, and never sits off screen while the figure scrolls.
 */
function Legend({ showIncidents }: { showIncidents: boolean }) {
  const items = showIncidents
    ? [...LEGEND, { label: STRIPS_VI.incident, mark: `${BOX} bg-accent-tint` }]
    : LEGEND;
  return (
    <ul
      data-cr-legend=""
      aria-label={STRIPS_VI.legend}
      className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted"
    >
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-2">
          <span aria-hidden="true" className={item.mark} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
