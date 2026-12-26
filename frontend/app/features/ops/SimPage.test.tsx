import { cleanup, fireEvent, render } from "@testing-library/react";
import { createElement, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import type { SimulationLevel } from "~/features/workbench/api";

import PackingPage from "../context-packing/PackingPage";
import HistoryPage from "../history-compaction/HistoryPage";
import IntakePage from "../library-intake/IntakePage";
import RoutingPage from "../model-routing/RoutingPage";
import ControlRoomPage from "./control/ControlRoomPage";
import OpsLevelPage from "./OpsLevelPage";
import { SimSection } from "./SimPage";

type Page = (props: { level: SimulationLevel }) => ReactElement;

/** Every simulation page: a knob that changes its sample, and where the page says the result. */
const PAGES: readonly [id: string, Page, knob?: string, result?: string][] = [
  ["ops-rush-hour", OpsLevelPage, '[data-ops-knob="warmup"]', '[data-sim-page] [role="status"]'],
  ["ops-control-room", ControlRoomPage, '[data-cr-remove="0"]', "[data-cr-count]"],
  ["history-compaction", HistoryPage, '[data-hc-strategy="giu_cuoi"]', "[data-hc-summary]"],
  ["context-packing", PackingPage, '[data-cp-choice="con_hieu_luc"]', "[data-cp-summary]"],
  ["model-routing", RoutingPage, '[data-mr-choice="model"]', "[data-mr-summary]"],
  // Its result comes from a button beside the conveyor, not from the knobs: no strip.
  ["library-intake", IntakePage],
];

const get = (selector: string): HTMLElement => {
  const node = document.querySelector<HTMLElement>(selector);
  if (!node) throw new Error(`no ${selector}`);
  return node;
};
const texts = (selector: string) =>
  [...document.querySelectorAll(selector)].map((node) => node.textContent);
const show = (id: string, page: Page) => {
  const level: SimulationLevel = { id, zoneId: "market", title: "Màn", brief: "", concepts: [] };
  return renderLesson(createElement(page, { level }));
};

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("a simulation page", () => {
  it.each(PAGES)("%s says what each star asks for before the first grade", (id, page) => {
    show(id, page);
    expect(document.querySelector("[data-sim-grade]")).toBeNull();
    const goals = texts("[data-goals] li > span:last-child");
    expect(goals).toHaveLength(3);
    expect(get("[data-goals]").textContent).toMatch(/Chấm trên .+\. Sao 2 và sao 3 chỉ tính khi/u);
    fireEvent.click(get("[data-sim-grade-button]"));
    // The same three rules the result is read against.
    expect(texts("[data-sim-star] > p:nth-child(2)")).toEqual(goals);
  });

  it.each(PAGES.filter(([, , knob]) => knob))(
    "%s keeps the sample's own numbers beside the knobs",
    (id, page, knob = "", result = "") => {
      show(id, page);
      const strip = get("[data-sim-strip]");
      const before = strip.textContent;
      fireEvent.click(get(knob));
      expect(strip.textContent).not.toBe(before);
      const numbers = strip.textContent.match(/\d[\d.,/]*/gu) ?? [];
      expect(numbers.length).toBeGreaterThan(0);
      for (const n of numbers) expect(get(result).textContent).toContain(n);
      // Said once: the page's own status line is what a screen reader hears.
      expect(strip.getAttribute("aria-hidden")).toBe("true");
      // Last in its section, or `sticky` would let it go before the knobs have passed.
      expect(strip.parentElement?.lastElementChild).toBe(strip);
      expect(strip.parentElement?.contains(get(knob))).toBe(true);
    },
  );

  it.each(PAGES)(
    "%s puts a fresh result at the top of the screen, not under the fold",
    (id, page) => {
      const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
      show(id, page);
      fireEvent.click(get("[data-sim-grade-button]"));
      const heading = get("[data-sim-grade] h3");
      expect(document.activeElement).toBe(heading);
      expect(scrolled.mock.contexts).toEqual([heading]);
      expect(scrolled.mock.calls).toEqual([[{ block: "start" }]]);
    },
  );

  it("draws no strip for a section that has none", () => {
    render(<SimSection title="Bảng">x</SimSection>);
    expect(document.querySelector("[data-sim-strip]")).toBeNull();
  });
});
