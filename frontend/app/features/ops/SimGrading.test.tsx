import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { siteWithSleepingApi } from "~/test-site";

import { gated } from "./gated";
import { emptyRecord } from "./ladder";
import { SimGrading, type SimGradeCopy } from "./SimGrading";
import type { Sim, SimView } from "./useSim";

const COPY: SimGradeCopy = {
  lede: "Chấm trên dữ liệu ẩn.",
  button: "Chấm",
  resultHeading: "Kết quả",
  note: "Trên dữ liệu ẩn.",
  rules: ["Một", "Hai", "Ba"],
  sampleOnly: null,
  stale: "Kết quả cũ.",
  regrade: "Đã chấm rồi.",
  speaker: "Anh Tín",
  diagnosisHeading: "Anh Tín chẩn đoán",
};

/** The grading section of the market's first level, with this grade on the page. */
function show(grade: SimView["grade"]) {
  const sim: Sim<SimView> = {
    level: { id: "history-compaction", zoneId: "market" },
    record: emptyRecord(),
    quiet: false,
    graded: { view: { key: "k", grade }, repeat: false, n: 1 },
    headingRef: { current: null },
    variant: null,
    grade: () => undefined,
    runVariant: () => undefined,
    openHint: () => undefined,
    look: () => undefined,
    clearVariant: () => undefined,
  };
  render(
    <MemoryRouter>
      <SimGrading
        sim={sim}
        copy={COPY}
        now="k"
        words={() => ({
          evidence: () => "1/3",
          win: "Tốt.",
          diagnosis: [{ kind: "x", text: "Còn thiếu." }],
          sampleOnly: [],
        })}
      />
    </MemoryRouter>,
  );
}

const actions = () =>
  [...(document.querySelector("[data-after-grade-actions]")?.children ?? [])].map((el) => [
    el.textContent,
    el.getAttribute("href"),
    el.className.includes("bg-brand ") ? "primary" : "",
  ]);

let asked: string[];
beforeEach(() => {
  asked = siteWithSleepingApi();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("where a graded simulation leads", () => {
  it("is the next level, first of all once every star is won", async () => {
    show(gated(true, { s2: true, s3: true }));
    await screen.findByRole("link", { name: /^Sang màn kế/ });
    expect(actions()).toEqual([
      ["Sang màn kế: Đóng thùng context", "/play/market/context-packing", "primary"],
      ["Về danh sách màn", "/play/market", ""],
    ]);
    cleanup();

    show(gated(true, { s2: false, s3: false }));
    await screen.findByRole("link", { name: /^Sang màn kế/ });
    expect(actions().map(([, , look]) => look)).toEqual(["", ""]);
  });

  it("is nowhere yet without a star: the diagnosis and the knobs are what is next", () => {
    show(gated(false, { s2: true, s3: true }));
    expect(document.querySelector("[data-sim-diagnosis]")).not.toBeNull();
    expect(actions()).toEqual([]);
    expect(asked).toEqual([]);
  });
});

describe("the stars of a graded simulation", () => {
  it("stand in a column of their own, between the score and what follows from it", () => {
    show(gated(false, { s2: false, s3: false }));
    const [band, stars, rest] = [
      ...(document.querySelector("[data-result-columns]")?.children ?? []),
    ];
    expect(band?.querySelector("[data-ops-stars]")).not.toBeNull();
    expect(stars?.querySelectorAll("[data-sim-star]")).toHaveLength(3);
    expect(rest?.querySelector("[data-sim-diagnosis]")).not.toBeNull();
  });
});
