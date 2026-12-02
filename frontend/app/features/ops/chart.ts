/**
 * The overlay's geometry (rush-hour.md §6), computed by d3 and drawn by React (spec §4 decision
 * 1): scales, line and area generators and bins only. Nothing here touches the DOM, so the
 * overlay never needs d3-selection or d3-transition, and the numbers are testable as data.
 *
 * Four lanes share one time axis, 19:00 to 19:10:
 * - the RPM gauge: calls each model was sent in the last 60 s, against the provider's 15;
 * - the 429 bursts in 10 s bins, with the retries that echo after them as a wave;
 * - the rider's lane: one tick per question the script asked;
 * - the wait strip: each regular student's wait, with the 20 s SLO line.
 */

import { bin, bisectRight, max, range, type Bin } from "d3-array";
import { scaleLinear, type ScaleLinear } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";

import { MODEL } from "./config";
import { minuteLabel } from "./copy";
import type { ModelId, SimEvent, SimResult } from "./simulate";

export const VIEW = { width: 720, height: 500, left: 44, right: 12 } as const;

/** Top and bottom of each lane's plot, in viewBox units; titles sit just above. */
export const LANES = {
  rpm: { top: 24, bottom: 144 },
  waves: { top: 182, bottom: 262 },
  rider: { top: 298, bottom: 318 },
  unanswered: { top: 354, bottom: 364 },
  waits: { top: 372, bottom: 472 },
  axis: 492,
} as const;

const STEP_MS = 5_000;
const BIN_MS = 10_000;
const WAIT_MIN_MS = 30_000;
const WAIT_MAX_MS = 90_000;
const MODELS: readonly ModelId[] = ["primary", "fallback"];

export interface Scales {
  x: ScaleLinear<number, number>;
  rpm: ScaleLinear<number, number>;
  waves: ScaleLinear<number, number>;
  wait: ScaleLinear<number, number>;
}

export interface Tick {
  at: number;
  label: string;
}

export interface Bar {
  x: number;
  y: number;
  width: number;
  height: number;
  count: number;
}

export interface Dot {
  x: number;
  y: number;
  /** Answered after the 20 s SLO. */
  late: boolean;
}

export interface RiderTick {
  x: number;
  answered: boolean;
}

export interface Geometry {
  rpm: Record<ModelId, string>;
  /** The highest count the primary model was sent within 60 s. */
  peak: number;
  bursts: Bar[];
  retryWave: string;
  rider: RiderTick[];
  waits: Dot[];
  /** Regular questions that got no answer (quá tải, cầu dao, trần ngày), at their arrival. */
  unanswered: number[];
}

const sendsOf = (r: SimResult) => r.events.filter((e) => e.model !== null);

/** Calls sent to `model` in the 60 s up to each 5 s step: the provider's sliding window. */
function windowCounts(r: SimResult, model: ModelId): [number, number][] {
  const times = sendsOf(r)
    .filter((e) => e.model === model)
    .map((e) => e.t_sent)
    .sort((a, b) => a - b);
  return range(0, MODEL.simMs + 1, STEP_MS).map((t) => [
    t,
    bisectRight(times, t) - bisectRight(times, t - MODEL.windowMs),
  ]);
}

const bins = (events: SimEvent[]) =>
  bin<SimEvent, number>()
    .value((e) => Math.min(e.t_sent, MODEL.simMs - 1))
    .domain([0, MODEL.simMs])
    .thresholds(range(BIN_MS, MODEL.simMs, BIN_MS))(events);

const burstsOf = (r: SimResult) => bins(sendsOf(r).filter((e) => e.outcome === "429"));
const retriesOf = (r: SimResult) => bins(sendsOf(r).filter((e) => e.retry > 0));

const regularFinals = (r: SimResult) =>
  r.events.filter((e) => e.final && e.who === "regular" && e.outcome !== "blocked");

/** One set of scales for the run and its ghost, so the two compare mark for mark. */
export function scalesFor(results: readonly SimResult[]): Scales {
  const x = scaleLinear()
    .domain([0, MODEL.simMs])
    .range([VIEW.left, VIEW.width - VIEW.right])
    .clamp(true);
  const rpmMax = Math.max(
    2 * MODEL.perModelPerWindow,
    ...results.flatMap((r) => MODELS.map((m) => max(windowCounts(r, m), ([, n]) => n) ?? 0)),
  );
  const waveMax = Math.max(
    5,
    ...results.flatMap((r) => [...burstsOf(r), ...retriesOf(r)].map((b) => b.length)),
  );
  const waitMax = Math.min(
    WAIT_MAX_MS,
    Math.max(
      WAIT_MIN_MS,
      ...results.flatMap((r) =>
        regularFinals(r)
          .filter((e) => e.outcome === "ok")
          .map((e) => e.t_done - e.t_arrived),
      ),
    ),
  );
  return {
    x,
    rpm: scaleLinear().domain([0, rpmMax]).nice().range([LANES.rpm.bottom, LANES.rpm.top]),
    waves: scaleLinear().domain([0, waveMax]).nice().range([LANES.waves.bottom, LANES.waves.top]),
    wait: scaleLinear()
      .domain([0, waitMax])
      .range([LANES.waits.bottom, LANES.waits.top])
      .clamp(true),
  };
}

export function geometry(r: SimResult, s: Scales): Geometry {
  const rpmLine = line()
    .x(([t]) => s.x(t))
    .y(([, n]) => s.rpm(n));
  const counts = { primary: windowCounts(r, "primary"), fallback: windowCounts(r, "fallback") };
  const mid = (b: Bin<SimEvent, number>) => s.x(((b.x0 ?? 0) + (b.x1 ?? 0)) / 2);
  const wave = area<Bin<SimEvent, number>>()
    .x(mid)
    .y0(LANES.waves.bottom)
    .y1((b) => s.waves(b.length))
    .curve(curveMonotoneX);
  const finals = regularFinals(r);
  return {
    rpm: { primary: rpmLine(counts.primary) ?? "", fallback: rpmLine(counts.fallback) ?? "" },
    peak: max(counts.primary, ([, n]) => n) ?? 0,
    bursts: burstsOf(r)
      .filter((b) => b.length > 0)
      .map((b) => {
        const x0 = s.x(b.x0 ?? 0);
        const y = s.waves(b.length);
        return {
          x: x0 + 1,
          y,
          width: Math.max(1, s.x(b.x1 ?? 0) - x0 - 2),
          height: LANES.waves.bottom - y,
          count: b.length,
        };
      }),
    retryWave: wave(retriesOf(r)) ?? "",
    rider: r.events
      .filter((e) => e.final && e.who === "rider")
      .map((e) => ({ x: s.x(e.t_arrived), answered: e.outcome === "ok" })),
    waits: finals
      .filter((e) => e.outcome === "ok")
      .map((e) => {
        const wait = e.t_done - e.t_arrived;
        return { x: s.x(e.t_arrived), y: s.wait(wait), late: wait > MODEL.sloMs };
      }),
    unanswered: finals.filter((e) => e.outcome !== "ok").map((e) => s.x(e.t_arrived)),
  };
}

/** 19:00, 19:02, … 19:10 along the bottom. */
export const timeTicks = (s: Scales): Tick[] =>
  range(0, MODEL.minutes + 1, 2).map((m) => ({ at: s.x(m * 60_000), label: minuteLabel(m) }));

/** The y of the 15-call line and of the 20 s SLO line. */
export const limitY = (s: Scales): number => s.rpm(MODEL.perModelPerWindow);
export const sloY = (s: Scales): number => s.wait(MODEL.sloMs);
