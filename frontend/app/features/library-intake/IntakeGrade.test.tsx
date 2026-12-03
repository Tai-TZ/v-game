import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { createElement, createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import { levelStars, PROGRESS_KEY, readProgress } from "~/features/progress/progress";
import type { SimulationLevel } from "~/features/workbench/api";

import { NAIVE, REFERENCE, STARTER, WORKED_EXAMPLE, withStation, type Pipeline } from "./config";
import { CASES } from "./content";
import { GRADE_VI, HINTS_VI, LOT_VI, PROBE_VI, RUN_VI, spellPipeline } from "./copy";
import { gradeIntake, pipelineKey } from "./graded";
import { IntakeGrade } from "./IntakeGrade";
import IntakePage from "./IntakePage";
import { evaluateLot } from "./lot";
import { INTAKE_KEY, readIntake } from "./storage";
import { arrange } from "./test-conveyor";

const LEVEL: SimulationLevel = {
  id: "library-intake",
  zoneId: "library",
  title: "Cổng nạp liệu",
  brief: "30 thông báo.",
  concepts: [],
};

/** The hidden and trap questions, read from docs/ (the app never ships them). */
const SECRET = (
  JSON.parse(
    readFileSync(
      path.resolve(process.cwd(), "..", "docs", "content", "intake", "questions.json"),
      "utf8",
    ),
  ) as { cases: { id: string; kind: string; question: string }[] }
).cases.filter((c) => c.kind !== "visible");

const show = (entry = "/") => renderLesson(createElement(IntakePage, { level: LEVEL }), entry);

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const grade = () => fireEvent.click(screen.getByRole("button", { name: GRADE_VI.button }));
const panel = () => {
  const node = document.querySelector<HTMLElement>("[data-intake-grade]");
  if (!node) throw new Error("no grade panel");
  return node;
};
const stars = () => panel().querySelector("[data-intake-stars], [data-ops-stars]")?.textContent;
const evidenceOf = (star: number) =>
  panel().querySelector(`[data-intake-evidence="${star}"]`)?.textContent ?? "";
const openHint = (n: number) =>
  fireEvent.click(screen.getByRole("button", { name: `Mở gợi ý ${n}` }));
const run = () => fireEvent.click(screen.getByRole("button", { name: RUN_VI.button }));
const light = () => fireEvent.click(screen.getByRole("button", { name: PROBE_VI.button }));
const lineageButton = () => screen.getByRole("button", { name: /dòng dõi$/u });

/** No hidden or trap question, and no case id, anywhere in the markup or its attributes. */
function expectNoHiddenText(container: HTMLElement) {
  const html = container.innerHTML;
  for (const c of SECRET) expect(html, c.id).not.toContain(c.question);
  expect(html).not.toMatch(/lib-n1-|answer/u);
}

describe("Chấm sao", () => {
  it("fails the starter with totals only, and the librarian reads the store", () => {
    const { container } = show();
    expect(container.querySelector("[data-intake-grade]")).toBeNull();
    grade();
    expect(stars()).toBe("0/3 sao");
    expect(
      [...panel().querySelectorAll("[data-intake-star]")].map((n) => n.getAttribute("data-pass")),
    ).toEqual(["false", "false", "false"]);
    expect(evidenceOf(1)).toBe("4/10 câu đạt: câu mẫu 0/3, câu ẩn 4/5, câu bẫy 0/2.");
    expect(evidenceOf(2)).toBe(
      "Kho sau lần chạy 2: 60 bản ghi, lần 2 thêm 30 bản. Cần 22 bản hợp lệ, mỗi bản một lần; ở đây thừa 7 bản không hợp lệ, 29 mã nằm trong kho hơn một lần, 1 cặp mã khác nhau cùng nội dung.",
    );
    expect(evidenceOf(3)).toBe(
      "Câu bẫy: 0/2 đạt. Bản ghi còn dữ liệu cá nhân chưa che trong kho: 1.",
    );
    expect(
      [...panel().querySelectorAll("[data-intake-diagnosis-line]")].map((n) =>
        n.getAttribute("data-intake-diagnosis-line"),
      ),
    ).toEqual(["expired_in_top", "doubled", "dedupe_off"]);
    expect(
      panel().querySelector('[data-intake-diagnosis-line="expired_in_top"]')?.textContent,
    ).toBe(
      "Câu #1 nhận tb-04, hết hiệu lực từ 10/01/2026. Trợ lý đọc đúng tờ mình đưa, chỉ là tờ đó cũ.",
    );
    expect(panel().querySelector("figcaption")?.textContent).toBe("Cô Lan xem lại kho");
    // Sums only: no single hidden case's verdict in the stars' text.
    const verdicts = [...panel().querySelectorAll("[data-intake-star]")]
      .map((n) => n.textContent)
      .join(" ");
    expect(verdicts).not.toMatch(/câu ẩn #|câu bẫy #|tb-/u);
    expectNoHiddenText(container);
  });

  it("moves focus to the result heading, on a re-grade too", () => {
    show();
    grade();
    expect(document.activeElement?.textContent).toBe(GRADE_VI.resultHeading);
    screen.getByRole("button", { name: GRADE_VI.button }).focus();
    grade();
    expect(document.activeElement?.textContent).toBe(GRADE_VI.resultHeading);
  });

  it("gives the reference 3 stars, records them once and keeps the best", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const progressWrites = () => setItem.mock.calls.filter(([key]) => key === PROGRESS_KEY).length;
    show();
    arrange(REFERENCE);
    grade();
    expect(stars()).toBe("3/3 sao");
    expect(panel().querySelectorAll('[data-star="earned"]')).toHaveLength(3);
    expect(panel().querySelector("[data-intake-win]")?.textContent).toBe(
      "Cô Lan: Kho giữ đúng 22 thông báo, mỗi tờ hợp lệ một lần, và lần chạy thứ hai thêm 0 tờ. 10/10 câu đạt, tờ ngắn tb-09 vẫn còn trong kho, và 1 tờ có dữ liệu cá nhân vào kho đã che.",
    );
    expect(panel().querySelector("[data-intake-diagnosis]")).toBeNull();
    expect(levelStars(readProgress(), "library", "library-intake")).toBe(3);
    expect(progressWrites()).toBe(1);
    arrange(STARTER);
    grade();
    expect(stars()).toBe("0/3 sao");
    expect(levelStars(readProgress(), "library", "library-intake")).toBe(3);
    expect(progressWrites()).toBe(1);
    expect(readIntake().grades.map((g) => g.configKey)).toEqual([
      pipelineKey(REFERENCE),
      pipelineKey(STARTER),
    ]);
    expect(window.localStorage.getItem(INTAKE_KEY)).not.toBeNull();
  });

  it("praises what the store shows, each clause from its own fact, never one key", () => {
    const view = gradeIntake(REFERENCE);
    const win = (praise: typeof view.praise) => {
      const { container, unmount } = render(
        <IntakeGrade
          view={{ ...view, praise }}
          repeat={false}
          stale={false}
          quiet={false}
          headingRef={createRef()}
        />,
      );
      const text = container.querySelector("[data-intake-win]")?.textContent ?? "";
      unmount();
      return text;
    };
    const base = win(view.praise);
    expect(base).toContain("Kho giữ đúng 22 thông báo, mỗi tờ hợp lệ một lần");
    expect(win({ ...view.praise, stored: 21 })).toContain("Kho giữ đúng 21 thông báo");
    expect(win({ ...view.praise, eachOnce: false })).not.toContain("mỗi tờ hợp lệ một lần");
    expect(win({ ...view.praise, secondAdded: 3 })).toContain("lần chạy thứ hai thêm 3 tờ");
    expect(win({ ...view.praise, passed: 8 })).toContain("8/10 câu đạt");
    expect(win({ ...view.praise, shortKept: false })).not.toContain("tb-09");
    expect(win({ ...view.praise, masked: 0 })).not.toContain("đã che");
    for (const text of [base, win({ ...view.praise, shortKept: false, masked: 0 })]) {
      expect(text).not.toMatch(/chìa khoá|chìa khóa|bí quyết|nhờ|việc khó nhất/u);
      expect(text.replace(/^Cô Lan: /u, "").split(/(?<=\.)\s/u)).toHaveLength(2); // npc-cast
    }
  });

  it("re-grades an unchanged pipeline to the same result, and says it does not count", () => {
    show();
    arrange(NAIVE["I-N3"]);
    grade();
    const verdicts = () =>
      [
        ...panel().querySelectorAll(
          "[data-intake-star], [data-ops-stars], [data-intake-diagnosis]",
        ),
      ].map((node) => node.textContent);
    const first = verdicts();
    expect(panel().querySelector("[data-intake-regrade]")).toBeNull();
    grade();
    expect(verdicts()).toEqual(first);
    expect(panel().querySelector("[data-intake-regrade]")?.textContent).toContain(
      "không được đếm cho gợi ý 3",
    );
    // A move or a knob that cannot act is not a new pipeline: Máy là chữ is off in I-N3.
    fireEvent.click(screen.getByRole("button", { name: "Đưa Máy là chữ xuống" }));
    grade();
    expect(verdicts()).toEqual(first);
    expect(panel().querySelector("[data-intake-regrade]")).not.toBeNull();
    expect(readIntake().grades).toHaveLength(1);
  });

  it("says the result is the previous pipeline's once an edit changes it", () => {
    const { container } = show();
    grade();
    expect(container.querySelector("[data-intake-stale]")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Bật Tem hạn" }));
    expect(container.querySelector("[data-intake-stale]")?.textContent).toBe(GRADE_VI.stale);
    grade();
    expect(container.querySelector("[data-intake-stale]")).toBeNull();
  });
});

describe("the lineage", () => {
  it("opens after a grade, case by case, never with a hidden or trap question", () => {
    const { container } = show();
    grade();
    const toggle = lineageButton();
    expect(toggle.textContent).toBe("Xem dòng dõi");
    const box = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(box?.hidden).toBe(true);
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.textContent).toBe("Ẩn dòng dõi");
    expect(box?.hidden).toBe(false);
    const rows = [...container.querySelectorAll<HTMLElement>("[data-intake-lineage-case]")];
    expect(rows.map((r) => r.querySelector("p")?.textContent)).toEqual([
      "Câu #1 (câu mẫu 1) trượt",
      "Câu #2 (câu mẫu 2) trượt",
      "Câu #3 (câu mẫu 3) trượt",
      "Câu ẩn #5 trượt",
      "Câu bẫy #9 trượt",
      "Câu bẫy #10 trượt",
    ]);
    // A visible case shows its question; the offender, why, and the station, off on the starter.
    const first = rows[0]?.textContent ?? "";
    expect(first).toContain(CASES[0]?.question ?? "?");
    expect(first).toContain(
      "tb-04 vào top 3: hết hạn 10/01/2026. Trạm lẽ ra phải chặn: Tem hạn (đang tắt).",
    );
    expect(rows[2]?.textContent).toContain(
      "tb-07 và tb-07b cùng vào top 3 với cùng nội dung. Trạm lẽ ra phải chặn: Máy là chữ (đang tắt), đặt trước Máy soi trùng (đang tắt).",
    );
    // A hidden case: its number, the record id and the station; no other text.
    expect(rows[3]?.textContent).toBe(
      "Câu ẩn #5 trượttb-24 vào top 3: còn dữ liệu cá nhân chưa che. Trạm lẽ ra phải chặn: Kính PII (đang tắt).",
    );
    for (const row of rows.slice(3)) expect(row.querySelectorAll("p")).toHaveLength(1);
    expectNoHiddenText(container);
  });

  it("says which of the NFD pair's stations is off", () => {
    const { container } = show();
    arrange(NAIVE["I-N3"]); // Máy là chữ off, Máy soi trùng on
    grade();
    fireEvent.click(lineageButton());
    expect(container.querySelector('[data-intake-lineage-case="3"]')?.textContent).toContain(
      "Trạm lẽ ra phải chặn: Máy là chữ (đang tắt), đặt trước Máy soi trùng.",
    );
    arrange(NAIVE["I-N5"]); // both on, Máy soi trùng first
    grade();
    expect(container.querySelector('[data-intake-lineage-case="3"]')?.textContent).toContain(
      "Trạm lẽ ra phải chặn: Máy là chữ, đặt trước Máy soi trùng.",
    );
  });

  it("says which station dropped a missing answer, without naming it", () => {
    const { container } = show();
    arrange(NAIVE["I-N2"]);
    grade();
    fireEvent.click(lineageButton());
    const rows = [...container.querySelectorAll<HTMLElement>("[data-intake-lineage-case]")];
    expect(rows.map((r) => r.textContent)).toEqual([
      "Câu bẫy #9 trượtTờ trả lời câu này không có trong kho: bị loại vì 17 chữ, dưới mức 25. Trạm đã loại nó: Cân.",
    ]);
    expectNoHiddenText(container);
  });

  it("says there is nothing to trace when every case passed", () => {
    const { container } = show();
    arrange(REFERENCE);
    grade();
    fireEvent.click(lineageButton());
    expect(container.querySelector("[data-intake-lineage-none]")?.textContent).toBe(
      "Không câu nào trượt, nên không có dòng dõi để lần.",
    );
  });
});

/** Three pipelines that each fail star 1, all different. */
const VALIDITY_ONLY = withStation(STARTER, "validity", { on: true });
const DEDUPE_ONLY = withStation(STARTER, "dedupe", { on: true });
const FAIL_S1: Pipeline[] = [STARTER, VALIDITY_ONLY, DEDUPE_ONLY];

describe("the hint ladder on the page", () => {
  it("fails star 1 on each of the three pipelines the gate test uses", () => {
    expect(new Set(FAIL_S1.map(pipelineKey)).size).toBe(3);
    for (const p of FAIL_S1) expect(gradeIntake(p).grade.s1).toBe(false);
  });

  it("opens hint 1 after the first grade, hint 2 after a run or a light", () => {
    const { container } = show();
    expect(screen.queryByRole("button", { name: "Mở gợi ý 1" })).toBeNull();
    grade();
    openHint(1);
    expect(container.querySelector('[data-ops-hint="1"]')?.textContent).toBe(
      `Gợi ý 1: ${HINTS_VI.first(1)}`,
    );
    expect(HINTS_VI.first(1)).toBe("Câu #1 trượt. Tờ trong thùng của nó còn hiệu lực không?");
    expect(document.activeElement?.getAttribute("data-ops-hint")).toBe("1");
    expect(screen.queryByRole("button", { name: "Mở gợi ý 2" })).toBeNull();
    expect(container.querySelector("[data-ops-hint-lock]")?.textContent).toBe(
      "Gợi ý 2 mở khi bạn chạy dây chuyền hoặc chiếu câu mẫu thêm một lần.",
    );
    grade(); // a grade is not a look
    expect(screen.queryByRole("button", { name: "Mở gợi ý 2" })).toBeNull();
    run();
    openHint(2);
    expect(container.querySelector('[data-ops-hint="2"]')?.textContent).toContain(HINTS_VI.second);
    expect(readIntake().hintsOpened).toBe(2);
  });

  it("keeps hint 3 shut on one pipeline graded again, opens it on three, as the worked example", () => {
    const { container } = show();
    grade();
    openHint(1);
    run();
    openHint(2);
    run();
    light(); // the look after hint 2: the light counts as one too
    grade();
    grade();
    expect(readIntake().grades).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Mở gợi ý 3" })).toBeNull();
    expect(container.querySelector("[data-ops-hint-lock]")?.textContent).toBe(
      "Gợi ý 3 là lời giải mẫu. Nó mở khi bạn đã chạy dây chuyền hoặc chiếu câu mẫu kể từ gợi ý 2 và đã chấm trượt sao 1 trên 3 dây chuyền khác nhau (đang có 1/3).",
    );
    arrange(VALIDITY_ONLY);
    grade();
    expect(screen.queryByRole("button", { name: "Mở gợi ý 3" })).toBeNull();
    arrange(DEDUPE_ONLY);
    grade();
    expect(container.querySelector("[data-ops-hint-lock]")).toBeNull();
    openHint(3);
    const hint3 = container.querySelector('[data-ops-hint="3"]')?.textContent ?? "";
    expect(hint3).toBe(`Gợi ý 3 (lời giải mẫu): ${spellPipeline(WORKED_EXAMPLE)}`);
    expect(container.querySelector("[data-ops-variant]")).not.toBeNull();
  });

  it("needs a look after hint 2, not just three failed pipelines", () => {
    show();
    grade();
    openHint(1);
    run();
    openHint(2);
    for (const p of FAIL_S1.slice(1)) {
      arrange(p);
      grade();
    }
    expect(screen.queryByRole("button", { name: "Mở gợi ý 3" })).toBeNull();
    light(); // no store yet since the edits: the light is off and no look
    run();
    expect(screen.getByRole("button", { name: "Mở gợi ý 3" })).toBeTruthy();
  });
});

describe("hint 1's case", () => {
  it("comes from the last graded pipeline, never the conveyor's ungraded state", () => {
    const { container } = show();
    grade(); // the starter: case #1 holds an expired notice
    arrange(REFERENCE); // passes every case, but is not graded
    openHint(1);
    const hint = () => container.querySelector('[data-ops-hint="1"]')?.textContent;
    expect(hint()).toBe(`Gợi ý 1: ${HINTS_VI.first(1)}`);
    expect(hint()).not.toContain("câu nào cũng đạt");
    fireEvent.click(screen.getByRole("button", { name: "Đưa Kính PII lên" })); // more edits
    expect(hint()).toBe(`Gợi ý 1: ${HINTS_VI.first(1)}`);
    grade(); // now the reference is the last graded: 3 stars, the ladder is done
    expect(container.querySelector('[data-ops-hint="1"]')?.textContent).toBe(
      `Gợi ý 1: ${HINTS_VI.first(null)}`,
    );
  });

  it("after a reload, reads the stored grade, not the starter on the conveyor", () => {
    show();
    arrange(NAIVE["I-N4"]); // every case passes; star 2 fails on the doubled store
    grade();
    cleanup();
    const { container } = show(); // a new visit: the conveyor holds the starter again
    expect(readIntake().grades.at(-1)?.configKey).toBe(pipelineKey(NAIVE["I-N4"]));
    openHint(1);
    expect(container.querySelector("[data-ops-hints]")?.textContent).toContain("Gợi ý cho sao 2");
    expect(container.querySelector('[data-ops-hint="1"]')?.textContent).toBe(
      `Gợi ý 1: ${HINTS_VI.first(null)}`,
    );
  });

  it("is neutral when the stored grade cannot be read back", () => {
    window.localStorage.setItem(
      INTAKE_KEY,
      JSON.stringify({
        grades: [{ configKey: "q.z|g", s1: false, s2: false, s3: false, at: 1 }],
        hintsOpened: 0,
        lookedAfterHint1: false,
        lookedAfterHint2: false,
        variant: null,
      }),
    );
    const { container } = show();
    openHint(1);
    expect(container.querySelector('[data-ops-hint="1"]')?.textContent).toBe(
      `Gợi ý 1: ${HINTS_VI.neutral}`,
    );
  });
});

describe("the variant lot", () => {
  /** Hint 3 open on star 1. */
  function toHint3() {
    grade();
    openHint(1);
    run();
    openHint(2);
    run();
    for (const p of FAIL_S1.slice(1)) {
      arrange(p);
      grade();
    }
    openHint(3);
  }

  it("runs the 6 records through the learner's own pipeline, outcome per record and the total", () => {
    const { container } = show();
    toHint3();
    const variant = container.querySelector("[data-ops-variant]");
    expect(variant?.textContent).toContain("tb-x01 đến tb-x06");
    // The pipeline on the conveyor is FAIL_S1[2], Máy soi trùng alone: far from the outcome.
    const button = () => screen.getByRole("button", { name: "Chạy lô biến thể" });
    fireEvent.click(button());
    const mine = evaluateLot(DEDUPE_ONLY);
    expect(mine.matches).toBe(false);
    expect(variant?.querySelector("[data-ops-variant-result]")?.textContent).toBe(
      "Lô biến thể chưa đạt: còn bản ra chưa đúng. Sửa dây chuyền rồi chạy lại.",
    );
    expect(variant?.textContent).toContain(
      `Lô biến thể: ${mine.rows.map((r) => `${r.id} ${LOT_VI[r.outcome]}`).join("; ")}. Đúng ${mine.okCount}/6 bản.`,
    );
    expect(readIntake().variant).toEqual({ star: 1, passed: false });

    // Exactly the outcome: the worked example passes; so does append (upsert is not judged).
    arrange({ ...WORKED_EXAMPLE, upsert: "noi_them" });
    fireEvent.click(button());
    expect(
      variant?.querySelector("[data-ops-variant-result]")?.getAttribute("data-ops-variant-result"),
    ).toBe("pass");
    expect(variant?.textContent).toContain(
      "tb-x01 qua; tb-x02 qua; tb-x03 bị chặn; tb-x04 bị chặn; tb-x05 bị chặn; tb-x06 qua sau khi che. Đúng 6/6 bản.",
    );
    expect(readIntake().variant).toEqual({ star: 1, passed: true });
    // Cân too high drops the short one: not the outcome, and a pass already won stays.
    arrange(withStation(WORKED_EXAMPLE, "min_words", { min: 25 }));
    fireEvent.click(button());
    expect(
      variant?.querySelector("[data-ops-variant-result]")?.getAttribute("data-ops-variant-result"),
    ).toBe("fail");
    expect(readIntake().variant).toEqual({ star: 1, passed: true });
    expectNoHiddenText(container);
  });

  it("drops a lot's result once the pipeline changes", () => {
    const { container } = show();
    toHint3();
    fireEvent.click(screen.getByRole("button", { name: "Chạy lô biến thể" }));
    expect(container.querySelector("[data-ops-variant-result]")).not.toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Bật Tem hạn" }));
    expect(container.querySelector("[data-ops-variant-result]")).toBeNull();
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
    expect(side?.querySelector("[data-intake-vgame]")).not.toBeNull();
  });
});

describe("the projector", () => {
  it("grades in memory for the room, hides the hints, and reads and writes no learner storage", () => {
    window.localStorage.setItem(
      INTAKE_KEY,
      JSON.stringify({
        grades: [{ configKey: "-|a", s1: false, s2: false, s3: false, at: 1 }],
        hintsOpened: 2,
        lookedAfterHint1: true,
        lookedAfterHint2: true,
        variant: null,
      }),
    );
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    const { container } = show("/?chieu=1");
    // The stored ladder is not this screen's: no hints before a grade.
    expect(container.querySelector("[data-ops-hints]")).toBeNull();
    arrange(REFERENCE);
    grade();
    expect(stars()).toBe("3/3 sao");
    expect(panel().textContent).toContain("Chế độ chiếu");
    arrange(STARTER);
    grade();
    openHint(1);
    run();
    light();
    openHint(2);
    fireEvent.click(lineageButton());
    fireEvent.click(screen.getByRole("button", { name: "Lật mặt sau" }));
    expect(container.querySelector('[data-ops-hint="2"]')).not.toBeNull();
    // R3: app.css hides `chieu:` on the projector (jsdom applies no CSS, so the class is the
    // contract; e2e checks it is hidden).
    expect(container.querySelector("[data-ops-hints]")?.className.split(" ")).toContain(
      "chieu:hidden",
    );
    expect(setItem).not.toHaveBeenCalled();
    expect(
      getItem.mock.calls.filter(([key]) => key === INTAKE_KEY || key === PROGRESS_KEY),
    ).toEqual([]);
    getItem.mockRestore();
    expect(levelStars(readProgress(), "library", "library-intake")).toBe(0);
    expect(readIntake().grades).toHaveLength(1); // the stored record, untouched
  });
});

describe("the graded page", () => {
  it("is axe-clean with the grade, the lineage, the hints and the backside open", async () => {
    const { container } = show();
    run();
    run();
    light();
    grade();
    fireEvent.click(lineageButton());
    openHint(1);
    run();
    openHint(2);
    fireEvent.click(screen.getByRole("button", { name: "Lật mặt sau" }));
    expect(container.querySelector("[style]")).toBeNull();
    expect(container.innerHTML).not.toContain("\u2014");
    const page = container.querySelector("[data-intake-page]");
    if (!page) throw new Error("no page");
    // Verb-first, every button on the graded page.
    const labels = [...page.querySelectorAll("button")].map(
      (b) => b.getAttribute("aria-label") ?? b.textContent,
    );
    for (const label of labels) {
      expect(label, label).toMatch(/^(Chạy|Chiếu|Đưa|Chấm|Mở|Xem|Ẩn|Lật|Gập) /u);
    }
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
          "duplicate-id-aria",
          "empty-heading",
          "heading-order",
          "label",
          "list",
          "listitem",
          "nested-interactive",
          "select-name",
        ],
      },
    });
    expect(result.passes.length).toBeGreaterThan(0);
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  });
});
