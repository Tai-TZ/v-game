import { cleanup, fireEvent, screen } from "@testing-library/react";
import axe from "axe-core";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import type { SimulationLevel } from "~/features/workbench/api";

import { SAMPLE_SEED, STARTER } from "./config";
import { knobsOf } from "./knobState";
import OpsLevelPage, { nextPlay } from "./OpsLevelPage";
import { simulate } from "./simulate";

afterEach(cleanup);

const LEVEL: SimulationLevel = {
  id: "ops-rush-hour",
  zoneId: "operations",
  title: "Giờ cao điểm",
  brief: "Bảng đèn đỏ rực.",
  concepts: [],
};

const show = () => renderLesson(createElement(OpsLevelPage, { level: LEVEL }));

const cardValue = (container: HTMLElement, key: string) =>
  container.querySelector(`[data-ops-card="${key}"] [data-ops-value]`)?.textContent;

describe("the rush-hour page", () => {
  it("opens in the page order: stamp, story, knobs, cards, board", () => {
    const { container } = show();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("Giờ cao điểm");
    expect(h1.parentElement?.querySelector("[data-ops-stamp]")?.textContent).toBe("Mô phỏng");
    const order = [
      "[data-ops-stamp]",
      "[data-ops-npc-line]",
      "[data-ops-knobs]",
      "[data-ops-cards]",
      "[data-ops-board]",
    ].map((selector) => container.querySelector(selector));
    order.forEach((node) => expect(node).not.toBeNull());
    for (let i = 1; i < order.length; i += 1) {
      const before = order[i - 1] as Node;
      // DOCUMENT_POSITION_FOLLOWING: the next one comes after the previous one.
      expect(before.compareDocumentPosition(order[i] as Node) & 4).toBe(4);
    }
    expect(container.querySelector("[data-ops-npc-line]")?.textContent).toBe(
      "Máy không sập vì đông người. Máy sập vì ai cũng bấm lại cùng một lúc.",
    );
  });

  it("re-runs the sample seed on a knob change and keeps the last run as the ghost", () => {
    const { container } = show();
    expect(cardValue(container, "p95")).toBe("52,0 s");
    expect(container.querySelector("[data-ops-before]")).toBeNull();
    fireEvent.click(screen.getByLabelText("Chờ đúng thời gian hẹn của 429"));
    const p95 = cardValue(container, "p95");
    expect(p95).not.toBe("52,0 s");
    const expected = simulate(
      { ...STARTER, retry: { ...STARTER.retry, respect_retry_after: true } },
      SAMPLE_SEED,
    );
    expect(cardValue(container, "calls")).toBe(String(expected.stats.providerCalls));
    expect(container.querySelector('[data-ops-card="p95"] [data-ops-before]')?.textContent).toBe(
      "trước: 52,0 s",
    );
    expect(container.querySelector("[data-ops-ghost]")).not.toBeNull();
    expect(container.querySelector('[data-ops-page] [role="status"]')?.textContent).toBe(
      `Đã chạy lại. Trả lời trong 20 s: ${cardValue(container, "answered")}. P95: ${p95}. ${expected.stats.providerCalls} lời gọi provider.`,
    );
  });

  it("re-runs nothing when the change cannot alter the simulation", () => {
    const play = {
      knobs: knobsOf(STARTER),
      result: simulate(STARTER, SAMPLE_SEED),
      previous: null,
    };
    // Cửa xoay is off, so its slider is not part of the run.
    const same = nextPlay(play, { ...play.knobs, limit: 7 });
    expect(same.result).toBe(play.result);
    expect(same.previous).toBeNull();
    const moved = nextPlay(play, { ...play.knobs, retryMax: 0 });
    expect(moved.result).not.toBe(play.result);
    expect(moved.previous).toBe(play.result);
  });

  it("draws the board as ten minute rows and the overlay beside it", () => {
    const { container } = show();
    expect(container.querySelectorAll("[data-ops-board] tbody tr")).toHaveLength(10);
    expect(container.querySelector('path[data-ops-rpm="primary"]')).not.toBeNull();
    expect(container.querySelector("line[data-ops-slo]")).not.toBeNull();
  });

  it("puts the overlay behind Xem biểu đồ below lg, and opens it on request", () => {
    const { container } = show();
    const toggle = screen.getByRole("button", { name: "Xem biểu đồ" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.getAttribute("class")).toContain("lg:hidden");
    const box = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(box?.contains(container.querySelector("[data-ops-overlay]"))).toBe(true);
    expect(box?.className.split(" ")).toEqual(["hidden", "lg:block"]);
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.textContent).toBe("Ẩn biểu đồ");
    expect(box?.className).toBe("block");
  });

  it("has no inline style anywhere, ghost and all", () => {
    const { container } = show();
    fireEvent.click(screen.getByLabelText("Đánh thức API trước 19:00"));
    expect(container.querySelector("[data-ops-ghost]")).not.toBeNull();
    expect(container.querySelector("[style]")).toBeNull();
    expect(container.innerHTML).not.toContain("style=");
  });

  it("moves nothing with reduced motion: no animation, and every transition is cut", () => {
    const { container } = show();
    const page = container.querySelector("[data-ops-page]");
    const classes = [...(page?.querySelectorAll("[class]") ?? [])].map(
      (node) => node.getAttribute("class") ?? "",
    );
    expect(classes.length).toBeGreaterThan(50);
    expect(classes.filter((c) => /\banimate-/.test(c))).toEqual([]);
    const moving = classes.filter((c) => /(^|\s)transition/.test(c));
    expect(moving.length).toBeGreaterThan(0);
    for (const c of moving) expect(c).toContain("motion-reduce:transition-none");
    expect(page?.querySelectorAll("animate, animateTransform, animateMotion")).toHaveLength(0);
  });

  it("passes axe's structural rules", async () => {
    const { container } = show();
    fireEvent.click(screen.getByRole("button", { name: "Xem biểu đồ" }));
    const page = container.querySelector("[data-ops-page]");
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
          "definition-list",
          "dlitem",
          "label",
          "list",
          "listitem",
          "nested-interactive",
          "role-img-alt",
          "scope-attr-valid",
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
