import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { STARTER, WORKED_EXAMPLE, type RoutingConfig } from "./config";
import { SAMPLE } from "./grade";
import { Rails } from "./Rails";
import { stateOf, travelAll } from "./simulate";

const drawing = (config: RoutingConfig) =>
  createElement(Rails, { trips: travelAll(SAMPLE, config), config });
const all = (selector: string) => [...document.querySelectorAll(selector)];
const car = (n: number): SVGElement => {
  const found = document.querySelector<SVGElement>(`[data-mr-car="${n}"]`);
  if (!found) throw new Error(`no wagon ${n}`);
  return found;
};
/** Where a wagon stands, in the drawing's own units. */
const at = (n: number): { x: number; y: number } => {
  const place = car(n).getAttribute("class") ?? "";
  const along = (axis: RegExp) => Number(axis.exec(place)?.[1]);
  return { x: along(/translate-x-\[(\d+)px\]/u), y: along(/translate-y-\[(\d+)px\]/u) };
};
const width = (): number =>
  Number(document.querySelector("[data-mr-rails]")?.getAttribute("viewBox")?.split(" ")[2]);

afterEach(cleanup);

describe("the rails", () => {
  it("put every task on the one shared track while nothing switches, all of them in view", () => {
    render(drawing(STARTER));
    expect(all("[data-mr-car]")).toHaveLength(12);
    const places = SAMPLE.map((_, i) => at(i + 1));
    expect(new Set(places.map((p) => p.y)).size).toBe(1);
    const xs = places.map((p) => p.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(all("[data-mr-car]").map((wagon) => wagon.textContent)).toEqual(
      SAMPLE.map((_, i) => String(i + 1)),
    );
    // Side by side: no wagon stands on another, none leaves the drawing.
    for (let i = 1; i < xs.length; i++) expect((xs[i] ?? 0) - (xs[i - 1] ?? 0)).toBeGreaterThan(18);
    expect(Math.max(...xs) + 9).toBeLessThanOrEqual(width());
    expect(all('[data-mr-track][data-open="true"]')).toHaveLength(1);
    expect(document.querySelector("[data-mr-rails]")?.textContent).toContain("Ray chung");
  });

  it("move a wagon to its own track when the switch does, and keep it the same wagon", () => {
    const { rerender } = render(drawing(STARTER));
    const before = car(5);
    const from = at(5);
    const places = SAMPLE.map((_, i) => at(i + 1).x);
    rerender(drawing(WORKED_EXAMPLE));
    expect(car(5)).toBe(before); // moved, not drawn anew: this is what lets it slide
    expect(at(5).y).not.toBe(from.y);
    expect(car(5).dataset.ray).toBe("tra_tinh");
    // Tasks of one kind share a line, no two kinds share one, and each line fills from the switch.
    const lines = new Map<string, { x: number; y: number }[]>();
    SAMPLE.forEach((task, i) => lines.set(task.ray, [...(lines.get(task.ray) ?? []), at(i + 1)]));
    const ys = [...lines.values()].map((line) => new Set(line.map((p) => p.y)));
    expect(ys.map((of) => of.size)).toEqual([1, 1, 1, 1]);
    expect(new Set(ys.flatMap((of) => [...of])).size).toBe(4);
    // On the rails drawn for that kind, not beside them.
    for (const [ray, line] of lines)
      expect(document.querySelector(`[data-mr-track="${ray}"] path`)?.getAttribute("d")).toContain(
        ` ${line[0]?.y}H`,
      );
    for (const line of lines.values())
      expect(line.map((p) => p.x)).toEqual(places.slice(0, line.length));
    expect(all('[data-mr-track][data-open="true"]')).toHaveLength(4);
  });

  it("say on the switch who picks the track, and how sure it has to be", () => {
    const hub = () => all("[data-mr-hub] tspan").map((line) => line.textContent);
    const { rerender } = render(drawing(STARTER));
    expect(hub()).toEqual(["Không ghi"]);
    rerender(drawing({ ...STARTER, router: "tu_khoa" }));
    expect(hub()).toEqual(["Từ khoá"]);
    rerender(drawing(WORKED_EXAMPLE));
    expect(hub()).toEqual(["Model nhỏ", "từ 75%"]);
  });

  it("say on each open track what runs there", () => {
    render(drawing(WORKED_EXAMPLE));
    const text = (ray: string) => document.querySelector(`[data-mr-track="${ray}"]`)?.textContent;
    expect(text("phan_loai")).toBe("Ray Phân loại: cỡ Nhỏ");
    expect(text("tra_tinh")).toBe("Ray Tra và tính: cỡ Vừa, có dụng cụ");
  });

  it("draw what came of each task by shape, not by colour alone", () => {
    // Every state at once: a big model for the labels is late, a small one is too weak for #5.
    const config: RoutingConfig = {
      ...WORKED_EXAMPLE,
      rays: {
        phan_loai: { size: "lon", tools: false },
        tom_tat: { size: "vua", tools: false },
        tra_tinh: { size: "nho", tools: true },
        con_lai: { size: "lon", tools: false },
      },
    };
    render(drawing(config));
    const trips = travelAll(SAMPLE, config);
    const shapes = new Map<string, string>();
    const colours = new Set<string | null | undefined>();
    trips.forEach((trip, i) => {
      const state = stateOf(trip);
      expect(car(i + 1).dataset.state).toBe(state);
      const mark = car(i + 1).querySelector(`[data-mr-mark="${state}"]`);
      expect(mark?.children.length, `mark of #${i + 1}`).toBeGreaterThan(0);
      colours.add(
        car(i + 1)
          .querySelector("rect")
          ?.getAttribute("class"),
      );
      shapes.set(
        state,
        [...(mark?.children ?? [])].map((c) => `${c.tagName}${c.getAttribute("d") ?? ""}`).join(),
      );
    });
    expect([...shapes.keys()].sort()).toEqual(["doan", "dung", "qua_han", "qua_suc"]);
    expect(new Set(shapes.values()).size).toBe(4);
    expect(colours.size).toBe(4);
  });

  it("are for the eye, with a legend in words", () => {
    render(drawing(STARTER));
    expect(document.querySelector("[data-mr-rails]")?.getAttribute("aria-hidden")).toBe("true");
    const legend = all("[data-mr-legend] li").map((row) => [
      row.querySelector("[data-mr-mark]")?.getAttribute("data-mr-mark"),
      row.textContent,
    ]);
    expect(legend).toEqual([
      ["dung", "Đúng"],
      ["doan", "Đoán số"],
      ["qua_suc", "Quá sức"],
      ["qua_han", "Quá hạn"],
    ]);
  });
});
