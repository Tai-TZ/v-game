import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { geometry, LANES, limitY, scalesFor, sloY } from "./chart";
import { REFERENCE, SAMPLE_SEED, STARTER } from "./config";
import { Overlay } from "./Overlay";
import { simulate } from "./simulate";

afterEach(cleanup);

const starter = simulate(STARTER, SAMPLE_SEED);
const reference = simulate(REFERENCE, SAMPLE_SEED);

const attr = (node: Element | null, name: string) => Number(node?.getAttribute(name));

describe("the d3 overlay, as drawn", () => {
  it("draws both RPM lines with the simulation's paths and the 15 line where the scale puts it", () => {
    const { container } = render(<Overlay result={starter} previous={null} />);
    const scales = scalesFor([starter]);
    const drawn = geometry(starter, scales);
    const primary = container.querySelector('path[data-ops-rpm="primary"]');
    const fallback = container.querySelector('path[data-ops-rpm="fallback"]');
    expect(primary?.getAttribute("d")).toBe(drawn.rpm.primary);
    expect(primary?.getAttribute("d")).toMatch(/^M/);
    expect(fallback?.getAttribute("d")).toBe(drawn.rpm.fallback);
    const limit = container.querySelector("line[data-ops-rpm-limit]");
    expect(attr(limit, "y1")).toBe(limitY(scales));
    expect(attr(limit, "y2")).toBe(limitY(scales));
  });

  it("draws the SLO line at 20 s across the wait strip", () => {
    const { container } = render(<Overlay result={starter} previous={null} />);
    const slo = container.querySelector("line[data-ops-slo]");
    expect(slo).not.toBeNull();
    const y = sloY(scalesFor([starter]));
    expect(attr(slo, "y1")).toBe(y);
    expect(attr(slo, "y2")).toBe(y);
    expect(attr(slo, "x2") - attr(slo, "x1")).toBeGreaterThan(600);
    expect(y).toBeGreaterThan(LANES.waits.top);
    expect(y).toBeLessThan(LANES.waits.bottom);
  });

  it("draws the 429 bursts, the retry wave after them, the rider's lane and the waits", () => {
    const { container } = render(<Overlay result={starter} previous={null} />);
    const bursts = [...container.querySelectorAll("rect[data-ops-429]")];
    expect(bursts.reduce((sum, bar) => sum + Number(bar.getAttribute("data-ops-429")), 0)).toBe(
      starter.stats.r429,
    );
    const wave = container.querySelector("path[data-ops-retry-wave]");
    expect(wave?.getAttribute("d")).toBe(geometry(starter, scalesFor([starter])).retryWave);
    expect(container.querySelectorAll("rect[data-ops-rider]")).toHaveLength(90);
    expect(container.querySelectorAll("circle[data-ops-wait]").length).toBeGreaterThan(0);
    expect(container.querySelectorAll('circle[data-ops-wait="late"]').length).toBeGreaterThan(0);
  });

  it("adds the previous run as a faded ghost on the same scales, only when there is one", () => {
    const first = render(<Overlay result={reference} previous={null} />);
    expect(first.container.querySelector("[data-ops-ghost]")).toBeNull();
    cleanup();
    const { container } = render(<Overlay result={reference} previous={starter} />);
    const both = scalesFor([reference, starter]);
    const ghost = container.querySelector('[data-ops-ghost="rpm"]');
    expect(ghost?.getAttribute("class")).toContain("opacity-30");
    expect(ghost?.querySelector("path")?.getAttribute("d")).toBe(
      geometry(starter, both).rpm.primary,
    );
    expect(container.querySelector('[data-ops-ghost="retry-wave"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-ops-ghost="waits"] circle').length).toBeGreaterThan(0);
    expect(attr(container.querySelector("line[data-ops-rpm-limit]"), "y1")).toBe(limitY(both));
  });

  it("carries the Mô phỏng stamp and never an inline style", () => {
    const { container } = render(<Overlay result={reference} previous={starter} />);
    expect(container.querySelector('[data-viz-stamp="simulation"]')?.textContent).toContain(
      "Mô phỏng",
    );
    expect(container.querySelector("[style]")).toBeNull();
  });
});
