import { describe, expect, it } from "vitest";

import { geometry, LANES, limitY, scalesFor, sloY, timeTicks } from "./chart";
import { MODEL, REFERENCE, SAMPLE_SEED, STARTER, type OpsConfig } from "./config";
import { simulate } from "./simulate";

const run = (config: OpsConfig) => simulate(config, SAMPLE_SEED);

/** The y values a path's commands visit (M, L, C and friends, d3's absolute output). */
const ys = (d: string) =>
  (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number).filter((_, index) => index % 2 === 1);

describe("the overlay geometry", () => {
  const starter = run(STARTER);
  const scales = scalesFor([starter]);
  const drawn = geometry(starter, scales);

  it("puts the 15 line and the 20 s SLO line on their scales, inside their lanes", () => {
    expect(limitY(scales)).toBe(scales.rpm(15));
    expect(limitY(scales)).toBeGreaterThan(LANES.rpm.top);
    expect(limitY(scales)).toBeLessThan(LANES.rpm.bottom);
    expect(sloY(scales)).toBe(scales.wait(MODEL.sloMs));
    expect(sloY(scales)).toBeGreaterThan(LANES.waits.top);
    expect(sloY(scales)).toBeLessThan(LANES.waits.bottom);
  });

  it("draws the starter's primary model far over the 15 line", () => {
    expect(drawn.peak).toBeGreaterThan(MODEL.perModelPerWindow);
    expect(drawn.rpm.primary).toMatch(/^M/);
    // Higher on the page is a smaller y: some point of the line sits above the 15 line.
    expect(Math.min(...ys(drawn.rpm.primary))).toBeLessThan(limitY(scales));
  });

  it("bins the 429 bursts and lifts the retry wave above its floor after them", () => {
    expect(drawn.bursts.reduce((sum, bar) => sum + bar.count, 0)).toBe(starter.stats.r429);
    expect(Math.min(...ys(drawn.retryWave))).toBeLessThan(LANES.waves.bottom);
  });

  it("keeps the retry wave flat on a night with no retries", () => {
    const quiet = run({ ...STARTER, retry: { ...STARTER.retry, max: 0 } });
    expect(quiet.stats.retries).toBe(0);
    const flat = geometry(quiet, scalesFor([quiet]));
    expect(new Set(ys(flat.retryWave))).toEqual(new Set([LANES.waves.bottom]));
  });

  it("gives the rider a tick per question and each regular answer a dot", () => {
    const riderFinals = starter.events.filter((e) => e.final && e.who === "rider");
    expect(drawn.rider).toHaveLength(riderFinals.length);
    expect(drawn.rider.length).toBe(90);
    const answered = starter.events.filter(
      (e) => e.final && e.who === "regular" && e.outcome === "ok",
    );
    expect(drawn.waits).toHaveLength(answered.length);
    expect(drawn.waits.filter((dot) => dot.late).length).toBe(
      answered.filter((e) => e.t_done - e.t_arrived > MODEL.sloMs).length,
    );
  });

  it("shares one set of scales between a run and its ghost", () => {
    const reference = run(REFERENCE);
    const both = scalesFor([reference, starter]);
    expect(both.rpm.domain()).toEqual(scales.rpm.domain());
    expect(scalesFor([reference]).rpm.domain()[1]).toBeLessThan(both.rpm.domain()[1] ?? 0);
  });

  it("labels 19:00 to 19:10 every two minutes", () => {
    expect(timeTicks(scales).map((tick) => tick.label)).toEqual([
      "19:00",
      "19:02",
      "19:04",
      "19:06",
      "19:08",
      "19:10",
    ]);
  });
});
