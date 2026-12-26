import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import { levelStars, readProgress } from "~/features/progress/progress";
import type { SimulationLevel } from "~/features/workbench/api";

import type { Ray, Size } from "./config";
import RoutingPage from "./RoutingPage";

/** Where past learners' records are kept: a new key would lose them. */
const KEY = "vg.market.v1.model-routing";
const LEVEL: SimulationLevel = {
  id: "model-routing",
  zoneId: "market",
  title: "Ghi ray",
  brief: "Mười hai việc.",
  concepts: [],
};

const show = (path?: string) => renderLesson(createElement(RoutingPage, { level: LEVEL }), path);
const get = (selector: string): HTMLElement => {
  const node = document.querySelector<HTMLElement>(selector);
  if (!node) throw new Error(`no ${selector}`);
  return node;
};
/** Everything this browser keeps for the site. */
const stored = () =>
  Object.fromEntries(
    Object.keys(window.localStorage).map((key) => [key, window.localStorage.getItem(key)]),
  );
const has = (selector: string) => document.querySelector(selector) !== null;
const click = (selector: string) => fireEvent.click(get(selector));
const choose = (router: string) => click(`[data-mr-choice="${router}"]`);
const sure = (value: number) =>
  fireEvent.change(get('[data-mr-slider="sure"]'), { target: { value: String(value) } });
const size = (ray: Ray, to: Size) => click(`[data-mr-ray="${ray}"] [data-mr-size="${to}"]`);
const tools = (ray: Ray) => click(`[data-mr-ray="${ray}"] [data-mr-tools]`);
const grade = () => click("[data-sim-grade-button]");
const task = (n: number) => get(`[data-mr-task="${n}"]`);
/** From the starter to hint 3's settings. */
const solve = () => {
  choose("model");
  sure(75);
  size("phan_loai", "nho");
  size("tom_tat", "vua");
  size("tra_tinh", "vua");
  tools("tra_tinh");
  tools("con_lai");
};

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("the routing page", () => {
  it("opens on the incident: one shared track, the biggest model, and a guess for order 118", () => {
    show();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Ghi ray");
    expect(get("[data-sim-scene]").textContent).toContain("Khách huỷ đơn 118 sau giờ giao.");
    expect(get("[data-sim-scene]").textContent).toContain("đơn 118 vẫn sai là sao hả em?");
    expect(get("[data-goals]").textContent).toContain("không quá 55 xu");
    // What a knob does, and what each size costs, stand beside the knobs.
    expect(screen.getByText(/Đổi cách ghi thì 12 việc mẫu đổi ray ngay\./)).toBeTruthy();
    expect(
      screen.getByText(/Nhỏ 1 xu, Vừa 20 xu, Lớn 40 xu; viết ra đắt gấp 5 lần\./),
    ).toBeTruthy();
    expect(document.querySelectorAll("[data-mr-ray]")).toHaveLength(1);
    expect(get("[data-mr-ray] legend").textContent).toBe("Ray chung");
    expect(document.querySelectorAll("[data-mr-ray] [data-mr-task]")).toHaveLength(12);
    expect(task(1).textContent).toContain("Đoán số");
    expect(get("[data-mr-open]").dataset.mrOpen).toBe("1");
    expect(get("[data-mr-open]").textContent).toContain("Đoán số. Phải xem sổ đơn hàng");
    expect(get("[data-mr-summary]").getAttribute("role")).toBe("status");
    expect(get("[data-mr-summary]").textContent).toBe(
      "8/12 việc đúng, trung bình 38,8 xu mỗi việc, 0 việc quá hạn.",
    );
  });

  it("sends each task to a card of its own kind once a model switches", () => {
    show();
    choose("model");
    expect(
      [...document.querySelectorAll("[data-mr-ray] legend")].map((l) => l.textContent),
    ).toEqual(["Ray Phân loại", "Ray Tóm tắt", "Ray Tra và tính", "Ray Còn lại"]);
    const kept = (ray: Ray) =>
      [...document.querySelectorAll<HTMLElement>(`[data-mr-ray="${ray}"] [data-mr-task]`)].map(
        (row) => Number(row.dataset.mrTask),
      );
    // At 50 % the contract and the double charge follow a guess that was barely one.
    expect(kept("tom_tat")).toEqual([3, 6, 8, 10]);
    expect(kept("tra_tinh")).toEqual([1, 5, 9, 12]);
    expect(kept("con_lai")).toEqual([]);
    expect(get('[data-mr-ray="con_lai"]').textContent).toContain("Chưa có việc nào đi ray này.");
    sure(75);
    expect(kept("con_lai")).toEqual([8, 12]);
    expect(get("[data-mr-summary]").textContent).toContain("0 việc ghi nhầm ray");
  });

  it("says how each switch works, and asks how sure only when a model switches", () => {
    show();
    const note = (router: string) => {
      const id = get(`[data-mr-choice="${router}"]`).getAttribute("aria-describedby") ?? "";
      return document.getElementById(id)?.textContent;
    };
    const chosen = () =>
      [...document.querySelectorAll<HTMLInputElement>("[data-mr-choice]")]
        .filter((input) => input.checked)
        .map((input) => input.dataset.mrChoice);
    expect(chosen()).toEqual(["khong"]);
    expect(note("khong")).toBe("Việc nào cũng đi chung một ray.");
    expect(note("tu_khoa")).toContain("Phân loại (“phân loại”, “loại nào”, “nhãn”)");
    expect(note("model")).toContain("Nó đoán ray, kèm độ chắc.");
    for (const router of ["tu_khoa", "khong"]) {
      choose(router);
      expect(chosen()).toEqual([router]);
      expect(has('[data-mr-slider="sure"]')).toBe(false);
    }
    choose("model");
    expect(chosen()).toEqual(["model"]);
    sure(75);
    const slider = get('[data-mr-slider="sure"]');
    expect(["min", "max", "step", "aria-valuetext"].map((n) => slider.getAttribute(n))).toEqual([
      "50",
      "95",
      "5",
      "75%",
    ]);
  });

  it("shows what each track is set to, and adds up the tasks on it", () => {
    show();
    solve();
    const set = (ray: Ray) =>
      [...document.querySelectorAll<HTMLInputElement>(`[data-mr-ray="${ray}"] input`)]
        .filter((input) => input.checked)
        .map((input) => input.dataset.mrSize ?? input.getAttribute("role"));
    expect(set("phan_loai")).toEqual(["nho"]);
    expect(set("tra_tinh")).toEqual(["vua", "switch"]);
    expect(set("con_lai")).toEqual(["lon", "switch"]);
    const card = (ray: Ray) => get(`[data-mr-ray="${ray}"]`).textContent;
    expect(card("tra_tinh")).toContain("3/3 việc đúng, 56,6 xu mỗi việc.");
    expect(card("con_lai")).toContain("2/2 việc đúng, 145,0 xu mỗi việc.");
  });

  it("runs the sample again on a track's own knobs", () => {
    show();
    tools("con_lai");
    expect(task(1).textContent).toContain("Đúng");
    size("con_lai", "nho");
    expect(task(1).textContent).toContain("Đúng");
    expect(task(8).textContent).toContain("Quá sức");
    expect(task(8).querySelector('[data-mr-mark="qua_suc"]')).not.toBeNull();
    expect(get('[data-mr-open] [data-mr-option="nho+"]').textContent).toContain("Đang dùng");
  });

  it("solves the sample with the worked example, and says so in the drawing, the line and the strip", () => {
    show();
    solve();
    expect(get("[data-mr-summary]").textContent).toBe(
      "12/12 việc đúng, trung bình 45,5 xu mỗi việc, 0 việc quá hạn, 0 việc ghi nhầm ray.",
    );
    expect(document.querySelectorAll('[data-mr-car][data-state="dung"]')).toHaveLength(12);
    // One strip, and it stays in view on a phone beside every knob of the page.
    expect(document.querySelectorAll("[data-sim-strip]")).toHaveLength(1);
    const strip = get("[data-sim-strip]");
    expect(strip.textContent).toBe("12/12 đúng · 45,5 xu mỗi việc · 0 quá hạn");
    const knobs = document.querySelectorAll("input");
    expect(knobs.length).toBeGreaterThan(12);
    for (const knob of knobs) expect(strip.parentElement?.contains(knob)).toBe(true);
  });

  it("lays open the task pressed, and takes the reader to it", () => {
    show();
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    choose("tu_khoa");
    expect(get("[data-mr-summary]").textContent).toContain("4 việc ghi nhầm ray.");
    const button = within(task(9)).getByRole("button", { name: /^9\. / });
    fireEvent.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(get("[data-mr-open]").dataset.mrOpen).toBe("9");
    expect(document.activeElement?.textContent).toBe("Mở việc 9");
    // Its heading at the top of the screen, not on the last line of it.
    expect(scrolled.mock.contexts).toEqual([document.activeElement]);
    expect(scrolled.mock.lastCall).toEqual([{ block: "start" }]);
    expect(get("[data-mr-open]").textContent).toContain("Thấy chữ “phân loại” trước tiên");
  });

  it("grades, saves the stars and the record, and says when the result is old", () => {
    show();
    expect(has("[data-ops-hints]")).toBe(false);
    grade();
    expect(get('[data-sim-star="1"]').dataset.pass).toBe("false");
    expect(get('[data-sim-line="no-tools"]').textContent).toContain("Ray chung chưa có dụng cụ");
    solve();
    expect(has("[data-sim-stale]")).toBe(true);
    // The old result keeps the words of the settings it graded.
    expect(get('[data-sim-line="no-tools"]').textContent).toContain("Ray chung chưa có dụng cụ");
    grade();
    expect(has("[data-sim-stale]")).toBe(false);
    // The speaker brings the colon, so the praise is a sentence of its own after it.
    expect(get("[data-sim-win]").textContent).toMatch(/^Cô chủ quầy: Cả ba kệ đều qua\. /);
    expect(document.activeElement?.textContent).toBe("Kết quả trên 3 kệ ẩn");
    expect(levelStars(readProgress(), "market", "model-routing")).toBe(3);
    expect(window.localStorage.getItem(KEY)).toContain('"s3":true');
  });

  it("warns when the sample passes and the hidden shelves do not", () => {
    show();
    solve();
    sure(70);
    expect(get("[data-mr-summary]").textContent).toContain("12/12 việc đúng");
    grade();
    expect(get('[data-sim-star="1"]').dataset.pass).toBe("false");
    expect(get("[data-sim-sample-only]").textContent).toContain("Sao 1 đạt trên kệ mẫu");
  });

  it("opens the worked example after three failures; copying it fails the variant's star 2", () => {
    show();
    choose("model");
    sure(75);
    size("tom_tat", "vua");
    size("tra_tinh", "vua");
    tools("tra_tinh");
    tools("con_lai");
    sure(90); // right everywhere, and too dear: star 2 is the one to work on
    grade();
    click("[data-ops-hint-open]");
    sure(95);
    grade();
    click("[data-ops-hint-open]");
    tools("phan_loai");
    grade();
    click("[data-ops-hint-open]");
    expect(document.querySelectorAll("[data-ops-hint]")).toHaveLength(3);
    tools("phan_loai");
    size("phan_loai", "nho");
    sure(75);
    click("[data-ops-variant-run]");
    expect(get("[data-ops-variant-result]").dataset.opsVariantResult).toBe("fail");
    expect(get("[data-ops-variant]").textContent).toContain("55,7 xu mỗi việc (hạn 45)");
    size("tom_tat", "nho");
    // A new setting: the old verdict is not its own.
    expect(has("[data-ops-variant-result]")).toBe(false);
    click("[data-ops-variant-run]");
    expect(get("[data-ops-variant-result]").dataset.opsVariantResult).toBe("pass");
  });

  it("neither reads nor writes this browser's storage on the projector", () => {
    show();
    grade();
    expect(has("[data-ops-hints]")).toBe(true);
    const kept = stored();
    expect(Object.keys(kept)).toContain(KEY);
    cleanup();
    show("/?chieu=1");
    // This browser has a grade on record, which opens the hints: the projector does not see it.
    expect(has("[data-ops-hints]")).toBe(false);
    solve();
    grade();
    expect(has("[data-sim-win]")).toBe(true);
    expect(stored()).toEqual(kept);
  });

  it("has no accessibility violation, switched, graded and with its other side open", async () => {
    const { container } = show();
    choose("model");
    grade();
    click("[data-sim-backside-toggle]");
    expect(get("[data-sim-backside]").textContent).toContain("Ngoài đời ghi việc bằng gì");
    const { violations, passes } = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    expect(passes.length).toBeGreaterThan(10);
  });
});
