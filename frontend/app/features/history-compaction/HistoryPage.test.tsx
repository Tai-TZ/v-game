import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import { levelStars, readProgress } from "~/features/progress/progress";
import type { SimulationLevel } from "~/features/workbench/api";

import HistoryPage from "./HistoryPage";
import { HISTORY_KEY } from "./storage";

const LEVEL: SimulationLevel = {
  id: "history-compaction",
  zoneId: "market",
  title: "Lịch sử phình to",
  brief: "30 lượt.",
  concepts: [],
};

const show = (path?: string) => renderLesson(createElement(HistoryPage, { level: LEVEL }), path);
const get = (selector: string): HTMLElement => {
  const node = document.querySelector<HTMLElement>(selector);
  if (!node) throw new Error(`no ${selector}`);
  return node;
};
const has = (selector: string) => document.querySelector(selector) !== null;
const click = (selector: string) => fireEvent.click(get(selector));
const slide = (selector: string, value: number) =>
  fireEvent.change(get(selector), { target: { value: String(value) } });
const grade = () => click("[data-sim-grade-button]");
/** From the starter to hint 3's settings. */
const solve = () => {
  for (const field of ["rang_buoc", "dinh_chinh", "cau_hoi_mo"])
    click(`[data-hc-field="${field}"]`);
  click('[data-hc-trigger="70"]');
  slide("[data-hc-keep]", 3);
};

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("the history page", () => {
  it("opens on the incident: turn 27 sends the crew to the old yard", () => {
    show();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Lịch sử phình to");
    expect(get('[data-hc-answer="27"]').dataset.outcome).toBe("cu");
    expect(get('[data-hc-answer="27"]').textContent).toContain("Kéo dây ra Sân A.");
    expect(get("[data-hc-notes]").textContent).toContain("Sân khấu dựng ở Sân A.");
    expect(document.querySelectorAll("[data-hc-bar]")).toHaveLength(30);
  });

  it("replays on every knob, and shows only the knobs the strategy reads", () => {
    show();
    const before = get("[data-hc-summary]").textContent;
    click('[data-hc-field="dinh_chinh"]');
    expect(get('[data-hc-answer="27"]').dataset.outcome).toBe("dung");
    expect(get("[data-hc-summary]").textContent).not.toBe(before);
    click('[data-hc-strategy="giu_cuoi"]');
    expect(has("[data-hc-field]")).toBe(false);
    expect(has("[data-hc-keep]")).toBe(true);
    click('[data-hc-strategy="noi_het"]');
    expect(has("[data-hc-keep]")).toBe(false);
    expect(has("[data-hc-trigger]")).toBe(false);
  });

  it("opens the box of the turn a question names, and takes the reader to it", () => {
    show();
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    fireEvent.click(within(get('[data-hc-answer="5"], [data-hc-answer="6"]')).getByRole("button"));
    expect(get("[data-hc-box]").dataset.hcBox).toBe("6");
    expect(document.activeElement?.textContent).toBe("Mở thùng của một lượt");
    expect(scrolled.mock.contexts).toEqual([document.activeElement]);
    expect(scrolled.mock.lastCall).toEqual([{ block: "start" }]);
    slide("[data-hc-turn]", 1);
    expect(get("[data-hc-kept]").textContent).toContain("Không có lượt cũ nào");
  });

  it("grades, saves the stars and the record, and says when the result is old", () => {
    show();
    expect(has("[data-ops-hints]")).toBe(false);
    grade();
    expect(get('[data-sim-star="1"]').dataset.pass).toBe("false");
    expect(has("[data-sim-diagnosis]")).toBe(true);
    solve();
    expect(has("[data-sim-stale]")).toBe(true);
    grade();
    expect(has("[data-sim-stale]")).toBe(false);
    expect(has("[data-sim-win]")).toBe(true);
    expect(document.activeElement?.textContent).toBe("Kết quả trên 3 buổi ẩn");
    expect(levelStars(readProgress(), "market", "history-compaction")).toBe(3);
    expect(window.localStorage.getItem(HISTORY_KEY)).toContain('"s3":true');
  });

  it("opens hint 2 after a change that moves the replay, not after a knob nothing reads", () => {
    show();
    grade();
    click("[data-ops-hint-open]");
    expect(has("[data-ops-hint-open]")).toBe(false);
    click('[data-hc-strategy="noi_het"]');
    expect(has("[data-ops-hint-open]")).toBe(true);
  });

  it("opens the worked example after three failures, then runs the variant", () => {
    show();
    grade();
    click("[data-ops-hint-open]");
    click('[data-hc-trigger="50"]');
    grade();
    click("[data-ops-hint-open]");
    slide("[data-hc-keep]", 5);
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
    expect(window.localStorage.getItem(HISTORY_KEY)).toBeNull();
    expect(levelStars(readProgress(), "market", "history-compaction")).toBe(0);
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
