import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import { levelStars, readProgress } from "~/features/progress/progress";
import type { SimulationLevel } from "~/features/workbench/api";

import PackingPage from "./PackingPage";
import { PACKING_KEY } from "./storage";

const LEVEL: SimulationLevel = {
  id: "context-packing",
  zoneId: "market",
  title: "Đóng thùng context",
  brief: "Mười thùng.",
  concepts: [],
};

const show = (path?: string) => renderLesson(createElement(PackingPage, { level: LEVEL }), path);
const get = (selector: string): HTMLElement => {
  const node = document.querySelector<HTMLElement>(selector);
  if (!node) throw new Error(`no ${selector}`);
  return node;
};
const has = (selector: string) => document.querySelector(selector) !== null;
const click = (selector: string) => fireEvent.click(get(selector));
const choose = (value: string) => click(`[data-cp-choice="${value}"]`);
const slide = (name: string, value: number) =>
  fireEvent.change(get(`[data-cp-slider="${name}"]`), { target: { value: String(value) } });
const grade = () => click("[data-sim-grade-button]");
/** From the starter to hint 3's settings. */
const solve = () => {
  choose("con_hieu_luc");
  choose("dedupe");
  choose("muc_ke");
  slide("take", 4);
  slide("reserve", 500);
};

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("the packing page", () => {
  it("opens on the incident: the 2026 fees were found, and cut", () => {
    show();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Đóng thùng context");
    expect(document.querySelectorAll("[data-cp-box]")).toHaveLength(10);
    expect(get('[data-cp-box="1"]').dataset.outcome).toBe("cu");
    expect(get("[data-cp-answer]").textContent).toContain("280.000 đồng");
    const fees = get('[data-cp-sheet="phi26"] [data-role="can"]');
    expect(fees.dataset.inside).toBe("false");
    expect(fees.textContent).toContain("bị cắt");
  });

  it("repacks on every knob", () => {
    show();
    const before = get("[data-cp-summary]").textContent;
    choose("con_hieu_luc");
    expect(get('[data-cp-box="1"]').dataset.outcome).toBe("du");
    expect(get("[data-cp-answer]").textContent).toContain("350.000 đồng");
    expect(get("[data-cp-filtered]").textContent).toContain("Bảng phí quầy 2024: đã có bản thay");
    expect(get("[data-cp-summary]").textContent).not.toBe(before);
  });

  it("opens the box of the question pressed, and takes the reader to it", () => {
    show();
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    const button = within(get('[data-cp-box="6"]')).getByRole("button");
    fireEvent.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(get("[data-cp-open]").dataset.cpOpen).toBe("6");
    expect(document.activeElement?.textContent).toBe("Mở thùng của câu 6");
    // Its heading at the top of the screen: the box itself is as tall as one.
    expect(scrolled.mock.contexts).toEqual([document.activeElement]);
    expect(scrolled.mock.lastCall).toEqual([{ block: "start" }]);
    expect(get("[data-cp-open]").textContent).toContain("dừng giữa chừng");
  });

  it("grades, saves the stars and the record, and says when the result is old", () => {
    show();
    expect(has("[data-ops-hints]")).toBe(false);
    grade();
    expect(get('[data-sim-star="1"]').dataset.pass).toBe("false");
    expect(has("[data-sim-diagnosis]")).toBe(true);
    solve();
    expect(has("[data-sim-stale]")).toBe(true);
    // The old result keeps the words of the settings it graded.
    expect(get('[data-sim-line="short"]').textContent).toContain("200 token");
    grade();
    expect(has("[data-sim-stale]")).toBe(false);
    expect(has("[data-sim-win]")).toBe(true);
    expect(document.activeElement?.textContent).toBe("Kết quả trên 3 kệ ẩn");
    expect(levelStars(readProgress(), "market", "context-packing")).toBe(3);
    expect(window.localStorage.getItem(PACKING_KEY)).toContain('"s3":true');
  });

  it("opens the worked example after three failures, then runs the variant", () => {
    show();
    grade();
    click("[data-ops-hint-open]");
    choose("nam_nay");
    grade();
    click("[data-ops-hint-open]");
    choose("muc_khop");
    grade();
    click("[data-ops-hint-open]");
    expect(document.querySelectorAll("[data-ops-hint]")).toHaveLength(3);
    click("[data-ops-variant-run]");
    expect(get("[data-ops-variant-result]").dataset.opsVariantResult).toBe("fail");
    solve();
    click("[data-ops-variant-run]");
    expect(get("[data-ops-variant-result]").dataset.opsVariantResult).toBe("pass");
  });

  it("neither reads nor writes this browser's storage on the projector", () => {
    show("/?chieu=1");
    solve();
    grade();
    expect(has("[data-sim-win]")).toBe(true);
    expect(window.localStorage.getItem(PACKING_KEY)).toBeNull();
    expect(levelStars(readProgress(), "market", "context-packing")).toBe(0);
  });

  it("has no accessibility violation, graded and with its other side open", async () => {
    const { container } = show();
    grade();
    click("[data-sim-backside-toggle]");
    const { violations } = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  });
});
