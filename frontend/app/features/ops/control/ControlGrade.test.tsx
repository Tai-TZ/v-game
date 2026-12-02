import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { createElement, createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import { PROGRESS_KEY, levelStars, readProgress } from "~/features/progress/progress";
import type { SimulationLevel } from "~/features/workbench/api";

import {
  HIDDEN_SEEDS,
  NAIVE,
  REFERENCE,
  SAMPLE_SEED,
  STARTER,
  WORKED_EXAMPLE,
  type Rule,
} from "./config";
import ControlRoomPage from "./ControlRoomPage";
import { ControlGrade } from "./ControlGrade";
import { gradeNights, nightOf, ruleSetKey } from "./controlNights";
import { bucketLabel, duration, ruleText } from "./copy";
import { CONTROL_KEY, readControl } from "./storage";
import { telemetry } from "./telemetry";

const LEVEL: SimulationLevel = {
  id: "ops-control-room",
  zoneId: "operations",
  title: "Phòng điều khiển",
  brief: "14 ngày số liệu.",
  concepts: [],
};

const show = (entry = "/") => renderLesson(createElement(ControlRoomPage, { level: LEVEL }), entry);

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const field = (index: number, name: string) => {
  const node = document.querySelector<HTMLInputElement | HTMLSelectElement>(
    `fieldset[data-cr-rule="${index}"] [data-cr-field="${name}"]`,
  );
  if (!node) throw new Error(`no ${name} on rule ${index}`);
  return node;
};
const set = (index: number, name: string, value: string | number) =>
  fireEvent.change(field(index, name), { target: { value: String(value) } });

/** Builds `rules` on the cards the way a learner would: clear them, then add and fill each. */
function setRules(rules: readonly Rule[]) {
  while (document.querySelector("fieldset[data-cr-rule]")) {
    fireEvent.click(screen.getByRole("button", { name: "Bỏ luật 1" }));
  }
  rules.forEach((rule, i) => {
    fireEvent.click(screen.getByRole("button", { name: "Thêm luật" }));
    set(i, "metric", rule.metric);
    set(i, "kind", rule.kind);
    set(i, "threshold", rule.threshold);
    set(i, "window", rule.window);
    set(i, "hold", rule.hold);
  });
}

const gradeButton = () => screen.getByRole("button", { name: "Chấm trên 3 đêm ẩn" });
const grade = () => fireEvent.click(gradeButton());
const panel = () => {
  const node = document.querySelector<HTMLElement>("[data-ops-grade]");
  if (!node) throw new Error("no grade panel");
  return node;
};
const stars = () => panel().querySelector("[data-ops-stars]")?.textContent;
const evidenceOf = (star: number) =>
  panel().querySelector(`[data-ops-evidence="${star}"]`)?.textContent ?? "";
const openHint = (n: number) =>
  fireEvent.click(screen.getByRole("button", { name: `Mở gợi ý ${n}` }));
/** A small edit the replay can tell apart: rule 1's hold, and back. */
const lookTwice = () => {
  const hold = field(0, "hold").value;
  set(0, "hold", hold === "0" ? 15 : 0);
  set(0, "hold", hold);
};

const LOAD: Rule = { metric: "luot_hoi", kind: "nguong", threshold: 400, window: 5, hold: 0 };

describe("grading on the hidden nights", () => {
  it("fails the starter with totals only: no seed or single night's number in the DOM", () => {
    const { container } = show();
    expect(container.querySelector("[data-ops-grade]")).toBeNull();
    grade();
    expect(stars()).toBe("0/3 sao");
    expect(
      [...panel().querySelectorAll("[data-ops-star]")].map((n) => n.getAttribute("data-pass")),
    ).toEqual(["false", "false", "false"]);

    const nights = HIDDEN_SEEDS.map((seed) => nightOf(telemetry(seed), STARTER));
    const falses = nights.map((n) => n.falseAlarms);
    const sum = falses.reduce((s, x) => s + x, 0);
    const worst = Math.max(...falses);
    expect(evidenceOf(3)).toBe(
      `3 đêm ẩn: ${sum} đợt báo động giả cộng lại; đêm nhiều nhất có ${worst}.`,
    );
    expect(evidenceOf(1)).toBe(
      "3 đêm ẩn: bắt được 3/9 sự cố. Chưa bắt được ở ít nhất một đêm: B, C.",
    );
    const slowestA = Math.max(...nights.map((n) => n.ttdMinutes.A ?? 0));
    expect(evidenceOf(2)).toBe(
      `3 đêm ẩn, đêm chậm nhất của từng sự cố: A ${duration(slowestA)} (hạn 16 giờ); B chưa bắt được; C chưa bắt được.`,
    );

    // No single night's count or time in the hidden nights' verdicts (the diagnosis below reads
    // the sample, whose own counts may happen to match), nor a seed anywhere on the page.
    const text = [...panel().querySelectorAll("[data-ops-star], [data-ops-stars]")]
      .map((n) => n.textContent)
      .join(" ");
    const html = container.innerHTML;
    for (const f of falses.filter((f) => f !== worst)) {
      expect(text).not.toContain(`${f} đợt`);
      expect(text).not.toContain(`có ${f}.`);
    }
    for (const n of nights) {
      const a = n.ttdMinutes.A;
      if (a != null && a !== slowestA) expect(text).not.toContain(duration(a));
    }
    for (const seed of HIDDEN_SEEDS) expect(html).not.toContain(String(seed));

    // The operator reads the sample night, naming the metric of each line.
    expect(
      [...panel().querySelectorAll("[data-ops-diagnosis-line]")].map((n) =>
        n.getAttribute("data-ops-diagnosis-line"),
      ),
    ).toEqual(["late", "false_alarms", "no_refusal_rule", "series_jump"]);
    expect(panel().querySelector('[data-ops-diagnosis-line="late"]')?.textContent).toBe(
      "Sự cố A bắt đầu ngày 3, 10:00, luật đầu tiên trên P95 thời gian trả lời bắt đầu kêu sau 16 giờ 10 phút, quá hạn 16 giờ của sự cố này.",
    );
    expect(panel().querySelector("figcaption")?.textContent).toBe(
      "Cô trực trạm vận hành xem lại đêm mẫu",
    );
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
    setRules(REFERENCE);
    grade();
    expect(stars()).toBe("3/3 sao");
    expect(panel().querySelectorAll('[data-star="earned"]')).toHaveLength(3);
    expect(panel().querySelector("[data-ops-win]")?.textContent).toBe(
      "Cô trực trạm vận hành: Ba đêm ẩn đều qua: sự cố nào cũng có luật đúng metric kêu trong hạn, và không đêm nào quá 1 báo động giả. Em so P95 với nền của từng đêm, và cả ba đêm, mỗi đêm một mức thường, đều thấy A trong hạn.",
    );
    // Nothing to say about the reference's sample: no empty box under the stars.
    expect(panel().querySelector("[data-ops-diagnosis]")).toBeNull();
    expect(levelStars(readProgress(), "operations", "ops-control-room")).toBe(3);
    expect(progressWrites()).toBe(1);
    setRules(STARTER);
    grade();
    expect(stars()).toBe("0/3 sao");
    expect(levelStars(readProgress(), "operations", "ops-control-room")).toBe(3);
    expect(progressWrites()).toBe(1);
    expect(readControl().grades.map((g) => g.configKey)).toEqual([
      ruleSetKey(REFERENCE),
      ruleSetKey(STARTER),
    ]);
    expect(window.localStorage.getItem(CONTROL_KEY)).not.toBeNull();
  });

  it("praises what the rules do: the baseline sentence only for a baseline P95 rule", () => {
    const sample = telemetry(SAMPLE_SEED);
    const view = gradeNights(REFERENCE, sample, nightOf(sample, REFERENCE));
    const win = (baselineP95: boolean) => {
      const { container, unmount } = render(
        <ControlGrade
          view={{ ...view, praise: { baselineP95 } }}
          repeat={false}
          stale={false}
          quiet={false}
          headingRef={createRef()}
        />,
      );
      const text = container.querySelector("[data-ops-win]")?.textContent ?? "";
      unmount();
      return text;
    };
    expect(win(true)).toContain("Em so P95 với nền của từng đêm");
    expect(win(false)).not.toContain("nền");
    expect(win(false)).toContain(
      "Em canh đủ ba tín hiệu: độ trễ, tỉ lệ từ chối và số chuỗi metric.",
    );
    // Never one knob as the key to the stars.
    for (const text of [win(true), win(false)]) {
      expect(text).not.toMatch(/chìa khoá|bí quyết|việc khó nhất|nhờ/);
      expect(text.split(/(?<=\.)\s/)).toHaveLength(2); // npc-cast: at most two sentences
    }
  });

  it("says when the sample night is fine and the hidden nights are not, and names the load rule", () => {
    show();
    setRules([...REFERENCE.slice(0, 3), LOAD]);
    grade();
    expect(stars()).toBe("2/3 sao");
    expect(panel().querySelector("[data-ops-sample-only]")?.textContent).toBe(
      "Sao 3 đạt trên đêm mẫu, nhưng các đêm ẩn thì chưa: sự cố rơi vào giờ khác, lớn nhỏ khác, và mỗi đêm có mức P95 thường của riêng nó.",
    );
    expect(panel().querySelector('[data-ops-diagnosis-line="load_rule"]')?.textContent).toBe(
      "Lượt hỏi là tải, không phải triệu chứng: luật trên lượt hỏi không bắt được sự cố nào ở đây.",
    );
    setRules(REFERENCE);
    grade();
    expect(panel().querySelector("[data-ops-sample-only]")).toBeNull();
    expect(panel().querySelector('[data-ops-diagnosis-line="load_rule"]')).toBeNull();
  });

  it("re-grades an unchanged set, in any order, to the same result, and says it does not count", () => {
    show();
    setRules(NAIVE["CR-N4"]);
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
    setRules([...NAIVE["CR-N4"]].reverse());
    grade();
    expect(verdicts()).toEqual(first);
    expect(panel().querySelector("[data-ops-regrade]")).not.toBeNull();
    expect(readControl().grades).toHaveLength(1);
  });

  it("says the result is the previous set's once a rule changes", () => {
    show();
    grade();
    expect(panel().querySelector("[data-ops-stale]")).toBeNull();
    set(0, "hold", 15);
    expect(panel().querySelector("[data-ops-stale]")?.textContent).toBe(
      "Kết quả của bộ luật trước khi bạn sửa. Chấm lại để xem bộ luật mới.",
    );
    grade();
    expect(panel().querySelector("[data-ops-stale]")).toBeNull();
  });
});

describe("the incident bands", () => {
  it("draws the sample's bands, and lists them, only after the first grade", () => {
    const { container } = show();
    fireEvent.click(screen.getByRole("button", { name: "Xem biểu đồ" }));
    expect(container.querySelector("[data-cr-incident]")).toBeNull();
    expect(container.querySelector("[data-cr-incidents]")).toBeNull();
    set(0, "hold", 15); // an edit is not a grade
    expect(container.querySelector("[data-cr-incident]")).toBeNull();
    grade();
    const sample = telemetry(SAMPLE_SEED);
    expect(
      [...container.querySelectorAll("[data-cr-incident]")].map((n) =>
        n.getAttribute("data-cr-incident"),
      ),
    ).toEqual(sample.incidents.map((i) => i.id));
    expect(
      [...container.querySelectorAll("[data-cr-incident-item]")].map((n) => n.textContent),
    ).toEqual([
      `A, độ trễ phình dần: ${bucketLabel(sample.incidents[0]?.start ?? 0)} đến ${bucketLabel(sample.incidents[0]?.end ?? 0)}.`,
      `B, từ chối nhảy vọt sau lần nạp dữ liệu: ngày 9, 14:00 đến ngày 10, 09:55.`,
      `C, số chuỗi metric nổ: ngày 11, 08:00 đến ngày 14, 23:55.`,
    ]);
    // Never a hidden night's: their incidents start elsewhere.
    for (const seed of HIDDEN_SEEDS) {
      for (const inc of telemetry(seed).incidents) {
        expect(container.querySelector("[data-cr-incidents]")?.textContent).not.toContain(
          bucketLabel(inc.start),
        );
      }
    }
  });

  it("keeps the bands on a later visit, once this browser has graded", () => {
    show();
    grade();
    cleanup();
    const { container } = show();
    expect(container.querySelector("[data-ops-grade]")).toBeNull();
    expect(container.querySelectorAll("[data-cr-incident]")).toHaveLength(3);
  });
});

describe("the hint ladder on the page", () => {
  it("opens hint 1 after the first grade, hint 2 after an edit, and marks the table", () => {
    const { container } = show();
    expect(screen.queryByRole("button", { name: "Mở gợi ý 1" })).toBeNull();
    grade();
    openHint(1);
    expect(container.querySelector('[data-ops-hint="1"]')?.textContent).toBe(
      "Gợi ý 1: Sự cố nào người dùng thấy mà máy chủ không báo lỗi?",
    );
    expect(document.activeElement?.getAttribute("data-ops-hint")).toBe("1");
    expect(screen.queryByRole("button", { name: "Mở gợi ý 2" })).toBeNull();
    expect(container.querySelector("[data-ops-hint-lock]")?.textContent).toBe(
      "Gợi ý 2 mở khi bạn sửa một luật và xem lại đêm mẫu.",
    );
    expect(container.querySelector("th[data-cr-hint]")).toBeNull();
    set(0, "hold", 15);
    openHint(2);
    expect(
      [...container.querySelectorAll("[data-cr-table] thead th[data-cr-hint]")].map((th) =>
        th.getAttribute("data-cr-col"),
      ),
    ).toEqual(["tu_choi", "so_chuoi"]);
    expect(readControl().hintsOpened).toBe(2);
  });

  it("keeps hint 3 shut on one set graded again (in another order too), opens it on three sets", () => {
    const { container } = show();
    setRules(NAIVE["CR-N5"]);
    grade();
    openHint(1);
    lookTwice();
    openHint(2);
    lookTwice(); // the look after hint 2, back on the same set
    grade();
    setRules([...NAIVE["CR-N5"]].reverse());
    grade();
    expect(readControl().grades).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Mở gợi ý 3" })).toBeNull();
    expect(container.querySelector("[data-ops-hint-lock]")?.textContent).toBe(
      "Gợi ý 3 là lời giải mẫu. Nó mở khi bạn đã sửa một luật kể từ gợi ý 2 và đã chấm trượt sao 1 trên 3 bộ luật khác nhau (đang có 1/3).",
    );

    setRules(STARTER);
    grade();
    setRules(NAIVE["CR-N1"]);
    grade();
    expect(container.querySelector("[data-ops-hint-lock]")).toBeNull();
    openHint(3);
    const hint3 = container.querySelector('[data-ops-hint="3"]')?.textContent ?? "";
    expect(hint3).toContain("Gợi ý 3 (lời giải mẫu)");
    // The worked example as config.ts has it, rule by rule; the 5xx rule stays the variant's.
    for (const rule of WORKED_EXAMPLE) expect(hint3).toContain(ruleText(rule));
    expect(hint3).toContain("P95 thời gian trả lời > nền × 1,10, cửa sổ 1 giờ, giữ 1 giờ");
    expect(hint3).not.toContain(ruleText(REFERENCE[3]));
    expect(hint3).not.toMatch(/5xx|biến thể/);
    // Nor does the variant's own text hand over a rule: it names D, never a threshold.
    const variant = container.querySelector("[data-ops-variant]")?.textContent ?? "";
    expect(variant).toContain("tỉ lệ lỗi 5xx tăng thật trong 3 giờ");
    expect(variant).not.toMatch(/cửa sổ|giữ \d|> \d/);
  });

  it("runs the variant night after hint 3 on the failing star, totals only, and keeps a pass", () => {
    const { container } = show();
    grade(); // the starter: fails star 1
    openHint(1);
    lookTwice();
    openHint(2);
    lookTwice();
    setRules(NAIVE["CR-N1"]);
    grade();
    setRules(NAIVE["CR-N2"]);
    grade();
    openHint(3);
    const variant = container.querySelector("[data-ops-variant]");
    expect(variant?.textContent).toContain("Đạt sao 1 trên đêm này");
    expect(variant?.textContent).toContain("sự cố thứ tư, D");
    fireEvent.click(screen.getByRole("button", { name: "Chạy đêm biến thể" }));
    expect(variant?.querySelector("[data-ops-variant-result]")?.textContent).toBe(
      "Chưa đạt sao 1 trên đêm biến thể. Sửa luật rồi chạy lại.",
    );
    // The starter's 5xx rule sees D, and nothing else.
    expect(variant?.textContent).toContain(
      "Sao 1: Đêm biến thể: bắt được 1/4 sự cố. Chưa bắt được: A, B, C.",
    );
    expect(readControl().variant).toEqual({ star: 1, passed: false });
    // The reference's first three rules miss D: still not star 1 here.
    setRules(REFERENCE.slice(0, 3));
    fireEvent.click(screen.getByRole("button", { name: "Chạy đêm biến thể" }));
    expect(variant?.textContent).toContain("Chưa bắt được: D.");
    setRules(REFERENCE);
    fireEvent.click(screen.getByRole("button", { name: "Chạy đêm biến thể" }));
    expect(
      variant?.querySelector("[data-ops-variant-result]")?.getAttribute("data-ops-variant-result"),
    ).toBe("pass");
    expect(readControl().variant).toEqual({ star: 1, passed: true });
    for (const seed of [...HIDDEN_SEEDS, 77_019]) {
      expect(container.innerHTML).not.toContain(String(seed));
    }
  });
});

describe("Lật mặt sau", () => {
  it("opens after a grade, with the V-Game section", () => {
    show();
    expect(screen.queryByRole("button", { name: "Lật mặt sau" })).toBeNull();
    grade();
    const flip = screen.getByRole("button", { name: "Lật mặt sau" });
    const side = document.getElementById(flip.getAttribute("aria-controls") ?? "");
    expect(side?.hidden).toBe(true);
    fireEvent.click(flip);
    expect(flip.getAttribute("aria-expanded")).toBe("true");
    expect(flip.textContent).toBe("Gập mặt sau");
    expect(side?.hidden).toBe(false);
    expect(side?.querySelector("[data-cr-vgame]")).not.toBeNull();
  });
});

describe("the projector", () => {
  it("grades in memory for the room and reads and writes no learner storage", () => {
    window.localStorage.setItem(
      CONTROL_KEY,
      JSON.stringify({
        grades: [{ configKey: "-", s1: false, s2: false, s3: false, at: 1 }],
        hintsOpened: 2,
        lookedAfterHint1: true,
        lookedAfterHint2: true,
        variant: null,
      }),
    );
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    const { container } = show("/?chieu=1");
    // The stored ladder is not this screen's: no hint and no band before a grade.
    expect(container.querySelector("[data-ops-hints]")).toBeNull();
    expect(container.querySelector("[data-cr-incident]")).toBeNull();
    setRules(REFERENCE);
    grade();
    expect(stars()).toBe("3/3 sao");
    expect(panel().textContent).toContain("Chế độ chiếu");
    setRules(STARTER);
    grade();
    openHint(1);
    lookTwice();
    openHint(2);
    fireEvent.click(screen.getByRole("button", { name: "Lật mặt sau" }));
    expect(container.querySelector('[data-ops-hint="2"]')).not.toBeNull();
    // R3: app.css hides `chieu:` on the projector (jsdom applies no CSS, so the class is the
    // contract; e2e checks it is hidden).
    expect(container.querySelector("[data-ops-hints]")?.className.split(" ")).toContain(
      "chieu:hidden",
    );
    expect(setItem).not.toHaveBeenCalled();
    expect(
      getItem.mock.calls.filter(([key]) => key === CONTROL_KEY || key === PROGRESS_KEY),
    ).toEqual([]);
    expect(levelStars(readProgress(), "operations", "ops-control-room")).toBe(0);
  });
});

describe("the graded page", () => {
  it("is axe-clean with the grade, the bands, the hints and the backside open", async () => {
    const { container } = show();
    fireEvent.click(screen.getByRole("button", { name: "Xem biểu đồ" }));
    grade();
    openHint(1);
    lookTwice();
    openHint(2);
    fireEvent.click(screen.getByRole("button", { name: "Lật mặt sau" }));
    expect(container.querySelector("[style]")).toBeNull();
    expect(container.innerHTML).not.toContain("—");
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
          "empty-heading",
          "heading-order",
          "label",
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
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  });
});
