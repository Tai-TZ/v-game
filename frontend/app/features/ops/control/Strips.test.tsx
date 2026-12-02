import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { REFERENCE, SAMPLE_SEED, STARTER, type Rule } from "./config";
import { evaluate } from "./rules";
import { Strips } from "./Strips";
import { telemetry } from "./telemetry";

afterEach(cleanup);

function show(rules: readonly Rule[], showIncidents = false) {
  const series = telemetry(SAMPLE_SEED);
  const { episodes } = evaluate(series, rules);
  const rendered = render(
    <Strips series={series} rules={rules} episodes={episodes} showIncidents={showIncidents} />,
  );
  return { ...rendered, episodes };
}

describe("the strips", () => {
  it("draws five strips, each threshold and nền × k on its rule's own strip", () => {
    const { container } = show(REFERENCE);
    const strips = [...container.querySelectorAll("[data-cr-strip]")].map((g) =>
      g.getAttribute("data-cr-strip"),
    );
    expect(strips).toEqual(["luot_hoi", "p95_ms", "tu_choi", "loi_5xx", "so_chuoi"]);
    // REFERENCE: P95 × nền (rule 0), then static lines on tu_choi, so_chuoi, loi_5xx.
    const on = (hook: string) =>
      [...container.querySelectorAll(`[${hook}]`)].map(
        (node) =>
          `${node.getAttribute(hook)}@${node.closest("[data-cr-strip]")?.getAttribute("data-cr-strip")}`,
      );
    expect(on("data-cr-baseline")).toEqual(["0@p95_ms"]);
    expect(on("data-cr-threshold").sort()).toEqual(["1@tu_choi", "2@so_chuoi", "3@loi_5xx"]);
    expect(container.querySelector('[data-cr-baseline="0"] path')?.getAttribute("d")).toMatch(/^M/);
  });

  it("draws each long-window rule's own value on its strip, in its tone, labelled L{n}", () => {
    const { container } = show(REFERENCE);
    const values = [...container.querySelectorAll("[data-cr-rule-value]")].map(
      (node) =>
        `${node.getAttribute("data-cr-rule-value")}@${node.closest("[data-cr-strip]")?.getAttribute("data-cr-strip")}`,
    );
    // REFERENCE: P95 (1 h), tu_choi (1 h) and 5xx (1 h); số chuỗi is a 5-minute rule.
    expect(values.sort()).toEqual(["0@p95_ms", "1@tu_choi", "3@loi_5xx"]);
    const first = container.querySelector('[data-cr-rule-value="1"]');
    expect(first?.querySelector("path")?.getAttribute("class")).toBe("stroke-warning");
    expect(first?.textContent).toBe("L2");
    expect(container.querySelector('[data-cr-threshold="1"] line')?.getAttribute("class")).toBe(
      "stroke-warning",
    );
  });

  it("writes every label at 14 units or more (about 12 px beside the table at 1280), and says where the spread is cut", () => {
    const { container } = show(STARTER);
    const sizes = [...container.querySelectorAll("svg text, svg tspan")].map((node) =>
      Number(/text-\[(\d+)px\]/.exec(node.getAttribute("class") ?? "")?.[1]),
    );
    expect(sizes.length).toBeGreaterThan(20);
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(14);
    const clipped = container.querySelector('[data-cr-strip="loi_5xx"] [data-cr-clipped]');
    expect(clipped?.textContent).toBe(" · vùng nhạt bị cắt ở mép trên");
    expect(container.querySelector('[data-cr-strip="so_chuoi"] [data-cr-clipped]')).toBeNull();
  });

  it("marks every episode in the lane, by rule, with the merged count", () => {
    const { container, episodes } = show(STARTER);
    const marks = [...container.querySelectorAll("rect[data-cr-episode]")];
    expect(marks.length).toBeGreaterThan(0);
    const total = marks.reduce((sum, m) => sum + Number(m.getAttribute("data-cr-merged")), 0);
    expect(total).toBe(episodes.length);
    for (const m of marks) {
      const rule = Number(m.getAttribute("data-cr-episode"));
      expect(m.getAttribute("data-cr-metric")).toBe(STARTER[rule]?.metric);
      expect(m.closest("[data-cr-strip]")).toBeNull();
    }
  });

  it("draws no incident band before the first grade, and the sample's three after", () => {
    const before = show(REFERENCE);
    expect(before.container.querySelector("[data-cr-incident]")).toBeNull();
    expect(before.container.querySelector("[data-cr-legend]")?.textContent).not.toContain("Sự cố");
    cleanup();
    const after = show(REFERENCE, true);
    const ids = [...after.container.querySelectorAll("[data-cr-incident]")].map((n) =>
      n.getAttribute("data-cr-incident"),
    );
    expect(ids).toEqual(["A", "B", "C"]);
    expect(after.container.querySelector("[data-cr-legend]")?.textContent).toContain("Sự cố");
  });

  it("keeps the drawing to a few hundred nodes, with no inline style and no animation", () => {
    const { container } = show(REFERENCE, true);
    const svg = container.querySelector("svg");
    expect(svg?.querySelectorAll("*").length).toBeLessThan(500);
    expect(container.querySelector("[style]")).toBeNull();
    expect(container.innerHTML).not.toContain("style=");
    expect(svg?.querySelectorAll("animate, animateTransform, animateMotion")).toHaveLength(0);
    // The legend is HTML, outside the scrolling region.
    const region = container.querySelector('[role="region"]');
    expect(region?.contains(container.querySelector("[data-cr-legend]"))).toBe(false);
    expect(region?.getAttribute("tabindex")).toBe("0");
  });

  it("says so in the lane when there is no rule", () => {
    const { container } = show([]);
    expect(container.querySelector("[data-cr-episode]")).toBeNull();
    expect(container.textContent).toContain("Chưa có luật");
  });
});
