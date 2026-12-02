import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import axe from "axe-core";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import { PROGRESS_KEY, levelStars, readProgress } from "~/features/progress/progress";
import type { SimulationLevel } from "~/features/workbench/api";

import {
  HIDDEN_SEEDS,
  NAIVE,
  RANGES,
  REFERENCE,
  SAMPLE_SEED,
  STARTER,
  type OpsConfig,
} from "./config";
import { BACKSIDE_VI, percent } from "./copy";
import { diagnose } from "./diagnose";
import { configKey } from "./ladder";
import OpsLevelPage from "./OpsLevelPage";
import { simulate } from "./simulate";
import { opsKey, readOps } from "./storage";

const LEVEL: SimulationLevel = {
  id: "ops-rush-hour",
  zoneId: "operations",
  title: "Giờ cao điểm",
  brief: "Bảng đèn đỏ rực.",
  concepts: [],
};
const KEY = opsKey(LEVEL.id);

const show = (entry = "/") => renderLesson(createElement(OpsLevelPage, { level: LEVEL }), entry);

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const knob = (k: string) => {
  const node = document.querySelector<HTMLInputElement>(`[data-ops-knob="${k}"]`);
  if (!node) throw new Error(`no knob ${k}`);
  return node;
};
const toggle = (k: string, on: boolean) => {
  if (knob(k).checked !== on) fireEvent.click(knob(k));
};
const slide = (k: string, value: number) =>
  fireEvent.change(knob(k), { target: { value: String(value) } });

/** Sets the knob panel to `c` the way a learner would, one control at a time. */
function setConfig(c: OpsConfig) {
  toggle("warmup", c.warmup);
  toggle("limit-on", c.per_user_limit !== null);
  if (c.per_user_limit !== null) slide("limit", c.per_user_limit);
  slide("retry-max", c.retry.max);
  slide("backoff", RANGES.backoff_s.indexOf(c.retry.backoff_s));
  toggle("jitter", c.retry.jitter);
  toggle("respect", c.retry.respect_retry_after);
  toggle("breaker-on", c.breaker !== null);
  if (c.breaker) {
    slide("breaker-after", c.breaker.after);
    slide("breaker-open", c.breaker.open_s);
  }
  toggle("fallback-on", c.fallback !== null);
  if (c.fallback) slide("min-time-left", c.fallback.min_time_left_s);
  if (c.retry.respect_retry_after) slide("queue", c.queue_max_wait_s);
}

const gradeButton = () => screen.getByRole("button", { name: "Chấm trên 3 đêm ẩn" });
const grade = () => fireEvent.click(gradeButton());
const panel = () => {
  const node = document.querySelector<HTMLElement>("[data-ops-grade]");
  if (!node) throw new Error("no grade panel");
  return node;
};
const openHint = (n: number) =>
  fireEvent.click(screen.getByRole("button", { name: `Mở gợi ý ${n}` }));

describe("grading on the hidden nights", () => {
  it("fails the starter with totals only: no hidden seed or single night's number in the DOM", () => {
    const { container } = show();
    expect(container.querySelector("[data-ops-grade]")).toBeNull();
    grade();
    expect(panel().querySelector("[data-ops-stars]")?.textContent).toBe("0/3 sao");
    expect(
      [...panel().querySelectorAll("[data-ops-star]")].map((n) => n.getAttribute("data-pass")),
    ).toEqual(["false", "false", "false"]);
    expect(panel().textContent).toContain("Các đêm ẩn có tải và thời điểm lỗi khác đêm mẫu.");
    const html = container.innerHTML;
    const numbers = new Set(panel().textContent.match(/\d+(?:,\d+)?/g) ?? []);
    const totalCalls = HIDDEN_SEEDS.reduce(
      (s, seed) => s + simulate(STARTER, seed).stats.providerCalls,
      0,
    );
    expect(numbers.has(String(totalCalls))).toBe(true);
    for (const seed of HIDDEN_SEEDS) {
      expect(html).not.toContain(String(seed));
      const { stats } = simulate(STARTER, seed);
      for (const value of [
        stats.regularQuestions,
        stats.providerCalls,
        stats.answered,
        Math.round((stats.answeredIn20Pct * stats.regularQuestions) / 100),
        percent(stats.answeredIn20Pct),
      ]) {
        expect(numbers.has(String(value)), `night ${seed}: ${value}`).toBe(false);
      }
    }
    // Anh Tùng reads the sample night.
    expect(panel().querySelector('[data-ops-diagnosis-line="retry_storm"]')).not.toBeNull();
  });

  it("moves focus to the result heading, on a re-grade too", () => {
    show();
    grade();
    expect(document.activeElement?.textContent).toBe("Kết quả trên 3 đêm ẩn");
    gradeButton().focus();
    grade();
    expect(document.activeElement?.textContent).toBe("Kết quả trên 3 đêm ẩn");
  });

  it("gives the reference 3 stars, records them once and keeps the best", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const progressWrites = () => setItem.mock.calls.filter(([key]) => key === PROGRESS_KEY).length;
    show();
    setConfig(REFERENCE);
    grade();
    expect(panel().querySelector("[data-ops-stars]")?.textContent).toBe("3/3 sao");
    // The praise is about the hidden nights: beside the stars, not in the sample's diagnosis.
    expect(panel().querySelector("[data-ops-win]")?.textContent).toBe(
      "Anh Tùng: Ba đêm ẩn đều qua, không phút nào quá 5 lần thử lại. Biết chờ đúng hẹn của 429 là việc khó nhất của người trực ca.",
    );
    expect(panel().querySelector("[data-ops-diagnosis] [data-ops-win]")).toBeNull();
    // The reference's sample night has nothing to diagnose: no empty box under the stars.
    expect(diagnose(simulate(REFERENCE, SAMPLE_SEED))).toEqual([]);
    expect(panel().querySelector("[data-ops-diagnosis]")).toBeNull();
    expect(levelStars(readProgress(), "operations", "ops-rush-hour")).toBe(3);
    expect(progressWrites()).toBe(1);
    setConfig(STARTER);
    grade();
    expect(panel().querySelector("[data-ops-stars]")?.textContent).toBe("0/3 sao");
    expect(levelStars(readProgress(), "operations", "ops-rush-hour")).toBe(3);
    expect(progressWrites()).toBe(1);
    expect(readOps(LEVEL.id).grades.map((g) => g.configKey)).toEqual([
      configKey(REFERENCE),
      configKey(STARTER),
    ]);
  });

  it("praises only what the 3-star config did: no retry-after line when it never waits for one", () => {
    show();
    // 3 stars with no retries at all and retry-after ignored: the fallback carries it.
    setConfig({
      ...REFERENCE,
      retry: { max: 0, backoff_s: 0, jitter: false, respect_retry_after: false },
    });
    grade();
    expect(panel().querySelector("[data-ops-stars]")?.textContent).toBe("3/3 sao");
    const win = panel().querySelector("[data-ops-win]")?.textContent ?? "";
    expect(win).toBe(
      "Anh Tùng: Ba đêm ẩn đều qua, không phút nào quá 5 lần thử lại. Giữ số lần thử lại dưới mức bão là việc khó của người trực ca.",
    );
    expect(win).not.toContain("429");
  });

  it("keeps the late-fallback line at 3 stars (G-N3), the praise above it beside the stars", () => {
    show();
    setConfig(NAIVE["G-N3"]);
    grade();
    expect(panel().querySelector("[data-ops-stars]")?.textContent).toBe("3/3 sao");
    const diagnosis = panel().querySelector("[data-ops-diagnosis]");
    expect(diagnosis?.querySelector('[data-ops-diagnosis-line="late_fallback"]')).not.toBeNull();
    expect(diagnosis?.querySelector("[data-ops-win]")).toBeNull();
    const win = panel().querySelector("[data-ops-win]");
    expect(win).not.toBeNull();
    expect((win as Node).compareDocumentPosition(diagnosis as Node) & 4).toBe(4);
  });

  it("says when the sample night is fine and the hidden nights are not", () => {
    show();
    setConfig(NAIVE["G-N4"]);
    grade();
    expect(panel().querySelector("[data-ops-sample-only]")?.textContent).toBe(
      "Sao 1, Sao 2, Sao 3 đạt trên đêm mẫu. Đêm mẫu ổn nhưng các đêm ẩn thì không: lỗi và tải rơi vào lúc khác.",
    );
    setConfig(REFERENCE);
    grade();
    expect(panel().querySelector("[data-ops-sample-only]")).toBeNull();
  });

  it("re-grades an unchanged config to the same result, and says it does not count", () => {
    show();
    grade();
    const verdicts = () =>
      [...panel().querySelectorAll("[data-ops-star], [data-ops-stars], [data-ops-diagnosis]")].map(
        (node) => node.textContent,
      );
    const first = verdicts();
    expect(panel().querySelector("[data-ops-regrade]")).toBeNull();
    grade();
    expect(verdicts()).toEqual(first);
    expect(panel().querySelector("[data-ops-regrade]")?.textContent).toContain(
      "không được đếm cho gợi ý 3",
    );
    expect(readOps(LEVEL.id).grades).toHaveLength(1);
  });

  it("says the result is the previous config's once a knob moves", () => {
    show();
    grade();
    expect(panel().querySelector("[data-ops-stale]")).toBeNull();
    toggle("warmup", true);
    expect(panel().querySelector("[data-ops-stale]")?.textContent).toBe(
      "Kết quả của cấu hình trước khi bạn chỉnh. Chấm lại để xem cấu hình mới.",
    );
    grade();
    expect(panel().querySelector("[data-ops-stale]")).toBeNull();
  });
});

describe("the hint ladder on the page", () => {
  it("opens hint 1 after the first grade, hint 2 after a knob change, and marks the board", () => {
    const { container } = show();
    expect(screen.queryByRole("button", { name: "Mở gợi ý 1" })).toBeNull();
    grade();
    openHint(1);
    expect(container.querySelector('[data-ops-hint="1"]')?.textContent).toContain(
      "Phút nào có nhiều 429 nhất?",
    );
    expect(document.activeElement?.getAttribute("data-ops-hint")).toBe("1");
    expect(screen.queryByRole("button", { name: "Mở gợi ý 2" })).toBeNull();
    expect(container.querySelector("[data-ops-hint-lock]")?.textContent).toBe(
      "Gợi ý 2 mở khi bạn kéo một núm và xem lại mô phỏng.",
    );
    expect(container.querySelector("th[data-ops-hint]")).toBeNull();
    toggle("warmup", true);
    openHint(2);
    expect(
      [...container.querySelectorAll("[data-ops-board] thead th[data-ops-hint]")].map((th) =>
        th.getAttribute("data-ops-col"),
      ),
    ).toEqual(["arrived", "retries"]);
    expect(readOps(LEVEL.id).hintsOpened).toBe(2);
  });

  it("counts a knob change made in the same tick as opening a hint as a look after it", () => {
    show();
    grade();
    // One batch: the second handler still sees the render from before hint 1 opened.
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Mở gợi ý 1" }));
      fireEvent.click(knob("warmup"));
    });
    expect(readOps(LEVEL.id)).toMatchObject({ hintsOpened: 1, lookedAfterHint1: true });
    expect(screen.getByRole("button", { name: "Mở gợi ý 2" })).toBeTruthy();
  });

  it("keeps hint 3 shut on three grades of the same config, and opens it on three configs", () => {
    const { container } = show();
    grade();
    openHint(1);
    toggle("jitter", true);
    toggle("jitter", false); // a look, and back to the starter
    openHint(2);
    toggle("jitter", true);
    toggle("jitter", false);
    grade();
    grade();
    expect(readOps(LEVEL.id).grades).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Mở gợi ý 3" })).toBeNull();
    expect(container.querySelector("[data-ops-hint-lock]")?.textContent).toContain("đang có 1/3");

    toggle("warmup", true);
    grade();
    toggle("jitter", true);
    grade();
    expect(container.querySelector("[data-ops-hint-lock]")).toBeNull();
    openHint(3);
    const hint3 = container.querySelector('[data-ops-hint="3"]')?.textContent ?? "";
    expect(hint3).toContain("Gợi ý 3 (lời giải mẫu)");
    expect(hint3).toContain("Chờ đúng thời gian hẹn của 429");
    // Ruling: the grade rewards respecting retry-after; jitter never earns a star.
    expect(hint3).not.toContain("jitter");
  });

  it("runs the variant night after hint 3, totals only, and keeps a pass", () => {
    const { container } = show();
    grade(); // the starter: fails star 1
    openHint(1);
    toggle("warmup", true);
    openHint(2);
    toggle("warmup", false); // the look after hint 2, back on the starter
    toggle("jitter", true);
    grade(); // a second config
    toggle("warmup", true);
    grade(); // a third
    openHint(3);
    const variant = container.querySelector("[data-ops-variant]");
    expect(variant?.textContent).toContain("Đạt sao 1 trên đêm này");
    fireEvent.click(screen.getByRole("button", { name: "Chạy đêm biến thể" }));
    expect(variant?.querySelector("[data-ops-variant-result]")?.textContent).toBe(
      "Chưa đạt sao 1 trên đêm biến thể. Chỉnh núm rồi chạy lại.",
    );
    expect(variant?.textContent).toContain("Đêm biến thể: ");
    expect(readOps(LEVEL.id).variant).toEqual({ star: 1, passed: false });
    setConfig(REFERENCE);
    fireEvent.click(screen.getByRole("button", { name: "Chạy đêm biến thể" }));
    expect(
      variant?.querySelector("[data-ops-variant-result]")?.getAttribute("data-ops-variant-result"),
    ).toBe("pass");
    expect(readOps(LEVEL.id).variant).toEqual({ star: 1, passed: true });
  });
});

describe("Lật mặt sau", () => {
  it("opens after a grade with the engine table, the P99 sum, jitter and the tạm latencies", () => {
    const { container } = show();
    expect(screen.queryByRole("button", { name: "Lật mặt sau" })).toBeNull();
    grade();
    const flip = screen.getByRole("button", { name: "Lật mặt sau" });
    const side = document.getElementById(flip.getAttribute("aria-controls") ?? "");
    expect(side?.hidden).toBe(true);
    fireEvent.click(flip);
    expect(flip.getAttribute("aria-expanded")).toBe("true");
    expect(side?.hidden).toBe(false);
    expect(container.querySelectorAll("[data-ops-backside-row]")).toHaveLength(7);
    expect(container.querySelector('[data-ops-backside-row="retry"] td')?.textContent).toBe(
      "Thử lại tối đa 3 lần, giãn cách 0 s; không chờ hẹn của 429",
    );
    const text = side?.textContent ?? "";
    expect(text).toContain("1 − 0,99¹⁰ ≈ 9,6 %");
    // Spacing and jitter can move a grade in this model (a longer backoff finds the window
    // emptier; equal jitter shortens the wait), so the copy neither says they change nothing
    // nor that they earn a star, and the missing herd is not given as the reason.
    const jitter = container.querySelector("[data-ops-jitter]")?.textContent ?? "";
    expect(jitter).toBe(BACKSIDE_VI.jitter);
    expect(jitter).toContain(
      "đàn không hiện ra ở đây. Giãn cách và jitter không được chấm riêng: sao chỉ nhìn kết quả, gồm tỉ lệ trả lời trong 20 s, số lần gọi và thử lại mỗi phút, và việc sinh viên thường không bị chặn.",
    );
    expect(jitter).not.toMatch(/đổi số sao|không đổi|được sao|thêm sao|chìa khoá|hẹn của 429/);
    const latency = container.querySelector("[data-ops-latency]")?.textContent ?? "";
    expect(latency).toContain("trung vị 3 s, dài nhất 8 s (tạm)");
    expect(latency).toContain("trung vị 7 s, dài nhất 16 s (tạm)");
    // Ruling: G-N3 costs no star, so no copy may say it does.
    expect(text).not.toMatch(/mất sao|trượt sao/);
  });
});

describe("the projector", () => {
  it("grades in memory for the room and reads and writes no learner storage", () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        grades: [],
        hintsOpened: 2,
        lookedAfterHint1: true,
        lookedAfterHint2: true,
        variant: null,
      }),
    );
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    const { container } = show("/?chieu=1");
    // The stored ladder is not this screen's: no hint shows before a grade.
    expect(container.querySelector("[data-ops-hints]")).toBeNull();
    setConfig(REFERENCE);
    grade();
    expect(panel().querySelector("[data-ops-stars]")?.textContent).toBe("3/3 sao");
    expect(panel().textContent).toContain("Chế độ chiếu");
    setConfig(STARTER);
    grade();
    openHint(1);
    toggle("warmup", true);
    openHint(2);
    fireEvent.click(screen.getByRole("button", { name: "Lật mặt sau" }));
    expect(container.querySelector('[data-ops-hint="2"]')).not.toBeNull();
    // R3: the hints, the variant with them, are the pairs' to open; app.css hides `chieu:` on
    // the projector (jsdom applies no CSS, so the class is the contract; e2e checks it shows).
    expect(container.querySelector("[data-ops-hints]")?.className.split(" ")).toContain(
      "chieu:hidden",
    );
    expect(setItem).not.toHaveBeenCalled();
    expect(getItem.mock.calls.filter(([key]) => key === KEY || key === PROGRESS_KEY)).toEqual([]);
    expect(levelStars(readProgress(), "operations", "ops-rush-hour")).toBe(0);
  });
});

describe("the graded page", () => {
  it("is axe-clean with the grade, the hints and the backside open", async () => {
    const { container } = show();
    grade();
    openHint(1);
    toggle("warmup", true);
    openHint(2);
    fireEvent.click(screen.getByRole("button", { name: "Lật mặt sau" }));
    expect(container.querySelector("[style]")).toBeNull();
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
          "empty-heading",
          "heading-order",
          "label",
          "list",
          "listitem",
          "nested-interactive",
          "scope-attr-valid",
          "svg-img-alt",
          "th-has-data-cells",
          "td-headers-attr",
        ],
      },
    });
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  });
});
