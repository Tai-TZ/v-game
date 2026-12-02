import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import type { SimulationLevel } from "~/features/workbench/api";

import { MAX_RULES, SAMPLE_SEED, STARTER, type Rule } from "./config";
import ControlRoomPage, { playOf } from "./ControlRoomPage";
import { scoreNight } from "./grade";
import { evaluate } from "./rules";
import { telemetry } from "./telemetry";

afterEach(cleanup);

const LEVEL: SimulationLevel = {
  id: "ops-control-room",
  zoneId: "operations",
  title: "Phòng điều khiển",
  brief: "14 ngày số liệu.",
  concepts: [],
};

const show = () => renderLesson(createElement(ControlRoomPage, { level: LEVEL }));
const count = (container: HTMLElement) =>
  container.querySelector("[data-cr-count]")?.textContent ?? "";
const expected = (rules: readonly Rule[]) =>
  `${evaluate(telemetry(SAMPLE_SEED), rules).episodes.length} đợt báo động trên đêm mẫu`;
const card = (container: HTMLElement, index: number) => {
  const node = container.querySelector<HTMLElement>(`fieldset[data-cr-rule="${index}"]`);
  if (!node) throw new Error(`no card ${index}`);
  return within(node);
};

describe("the control room page", () => {
  it("opens in the page order: stamp, the operator's line, rules, result, table", () => {
    const { container } = show();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("Phòng điều khiển");
    expect(h1.parentElement?.querySelector("[data-cr-stamp]")?.textContent).toBe("Mô phỏng");
    const order = [
      "[data-cr-stamp]",
      "[data-cr-npc-line]",
      "[data-cr-rules]",
      "[data-cr-summary]",
      "[data-cr-table]",
    ].map((selector) => container.querySelector(selector));
    order.forEach((node) => expect(node).not.toBeNull());
    for (let i = 1; i < order.length; i += 1) {
      expect((order[i - 1] as Node).compareDocumentPosition(order[i] as Node) & 4).toBe(4);
    }
    expect(container.querySelector("[data-cr-npc-line]")?.textContent).toBe(
      "Máy không hỏng lúc nó sập. Máy hỏng từ lúc nó bắt đầu chậm mà không ai biết.",
    );
    expect(container.querySelector("[data-ops-control-page]")).not.toBeNull();
  });

  it("replays the sample on every add, edit and remove", () => {
    const { container } = show();
    expect(count(container)).toBe(expected(STARTER));
    const status = () => container.querySelector('[data-cr-summary] ~ [role="status"]');
    expect(status()?.textContent).toBe("");

    // Add: luot_hoi > 400 lượt/5 phút joins as rule 3, then becomes a refusal rule.
    fireEvent.click(screen.getByRole("button", { name: "Thêm luật" }));
    expect(container.querySelectorAll("[data-cr-summary-rule]")).toHaveLength(3);
    fireEvent.change(card(container, 2).getByLabelText("Metric"), {
      target: { value: "tu_choi" },
    });
    const refusal: Rule = { metric: "tu_choi", kind: "nguong", threshold: 10, window: 5, hold: 0 };
    const withRefusals: Rule[] = [...STARTER, refusal];
    expect(count(container)).toBe(expected(withRefusals));
    expect(count(container)).not.toBe(expected(STARTER));

    // Edit: the new rule on a 1-hour window, held 15 minutes.
    fireEvent.change(card(container, 2).getByLabelText("Cửa sổ"), { target: { value: "60" } });
    fireEvent.change(card(container, 2).getByLabelText("Thời gian giữ"), {
      target: { value: "15" },
    });
    const edited: Rule[] = [...STARTER, { ...refusal, window: 60, hold: 15 }];
    expect(count(container)).toBe(expected(edited));
    const n = evaluate(telemetry(SAMPLE_SEED), edited).episodes.length;
    expect(status()?.textContent).toBe(`Đã phát lại 14 ngày: ${n} đợt báo động.`);

    // Remove: rule 1 goes, the others keep their settings.
    fireEvent.click(screen.getByRole("button", { name: "Bỏ luật 1" }));
    expect(count(container)).toBe(expected(edited.slice(1)));
    fireEvent.click(screen.getByRole("button", { name: "Bỏ luật 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Bỏ luật 1" }));
    expect(count(container)).toBe("0 đợt báo động trên đêm mẫu");
    expect(screen.getByText("Chưa có luật nào để phát lại.")).toBeTruthy();
  });

  it("lists each rule's start times, then sums up the rest", () => {
    const { container } = show();
    const series = telemetry(SAMPLE_SEED);
    const { episodes } = evaluate(series, STARTER);
    const p95 = episodes.filter((e) => e.rule === 0);
    const line = container.querySelector('[data-cr-summary-rule="0"]')?.textContent ?? "";
    expect(line).toContain("P95 thời gian trả lời > 4.000 ms, cửa sổ 5 phút, không giữ");
    expect(line).toContain(`${p95.length} đợt, bắt đầu lúc:`);
    if (p95.length > 6) expect(line).toContain(`và ${p95.length - 6} đợt nữa`);
  });

  it("stops at 4 rules", () => {
    const { container } = show();
    const add = screen.getByRole<HTMLButtonElement>("button", { name: "Thêm luật" });
    for (let i = 0; i < 5; i++) fireEvent.click(add);
    expect(container.querySelectorAll("fieldset[data-cr-rule]")).toHaveLength(MAX_RULES);
    expect(container.querySelectorAll("[data-cr-summary-rule]")).toHaveLength(MAX_RULES);
    expect(add.disabled).toBe(true);
  });

  it("shows the 14-day table, and the strips behind Xem biểu đồ below xl", () => {
    const { container } = show();
    expect(container.querySelectorAll("[data-cr-table] tbody tr")).toHaveLength(14);
    const toggle = screen.getByRole("button", { name: "Xem biểu đồ" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.getAttribute("class")).toContain("xl:hidden");
    const box = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(box?.contains(container.querySelector("[data-cr-strips]"))).toBe(true);
    expect(box?.className.split(" ")).toEqual(["hidden", "xl:block"]);
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.textContent).toBe("Ẩn biểu đồ");
    expect(box?.className).toBe("block");
    // The starter's two static lines, each on its own strip.
    expect(
      container.querySelector('[data-cr-strip="p95_ms"] [data-cr-threshold="0"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-cr-strip="loi_5xx"] [data-cr-threshold="1"]'),
    ).not.toBeNull();
    expect(container.querySelector("[data-cr-episode]")).not.toBeNull();
  });

  it("draws no incident band before a grade", () => {
    const { container } = show();
    fireEvent.click(screen.getByRole("button", { name: "Xem biểu đồ" }));
    expect(container.querySelector("[data-cr-incident]")).toBeNull();
    expect(container.textContent).not.toMatch(/Sự cố [ABC]/);
  });

  it("scores the sample with every replay, for the grade to come", () => {
    const series = telemetry(SAMPLE_SEED);
    const play = playOf(series, [...STARTER]);
    expect(play.evaluation).toEqual(evaluate(series, STARTER));
    expect(play.night).toEqual(scoreNight(series, play.evaluation.episodes));
  });

  it("has no inline style anywhere, and every transition is cut with reduced motion", () => {
    const { container } = show();
    fireEvent.click(screen.getByRole("button", { name: "Thêm luật" }));
    expect(container.querySelector("[style]")).toBeNull();
    expect(container.innerHTML).not.toContain("style=");
    const page = container.querySelector("[data-ops-control-page]");
    const classes = [...(page?.querySelectorAll("[class]") ?? [])].map(
      (node) => node.getAttribute("class") ?? "",
    );
    expect(classes.filter((c) => /\banimate-/.test(c))).toEqual([]);
    const moving = classes.filter((c) => /(^|\s)transition/.test(c));
    expect(moving.length).toBeGreaterThan(0);
    for (const c of moving) expect(c).toContain("motion-reduce:transition-none");
  });

  it("passes axe's structural rules", async () => {
    const { container } = show();
    fireEvent.click(screen.getByRole("button", { name: "Xem biểu đồ" }));
    const page = container.querySelector("[data-ops-control-page]");
    if (!page) throw new Error("no page");
    const result = await axe.run(page, {
      runOnly: {
        type: "rule",
        values: [
          "aria-allowed-attr",
          "aria-allowed-role",
          "aria-required-children",
          "aria-required-parent",
          "aria-valid-attr-value",
          "button-name",
          "label",
          "label-content-name-mismatch",
          "list",
          "listitem",
          "nested-interactive",
          "role-img-alt",
          "scope-attr-valid",
          "select-name",
          "svg-img-alt",
          "th-has-data-cells",
          "td-headers-attr",
        ],
      },
    });
    expect(result.passes.length).toBeGreaterThan(0);
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  });
});
