import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import type { SimulationLevel } from "~/features/workbench/api";

import { CASES, RECORDS } from "./content";
import { CONVEYOR_VI, NPC_VI, PAGE_VI, PROBE_VI, RUN_VI, STORE_VI } from "./copy";
import IntakePage from "./IntakePage";

afterEach(cleanup);

// eslint-disable-next-line no-control-regex -- the test looks for control characters
const CONTROLS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/u;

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

const show = () => {
  const view = renderLesson(createElement(IntakePage, { level: LEVEL }));
  const q = (selector: string) => view.container.querySelector<HTMLElement>(selector);
  const all = (selector: string) => [...view.container.querySelectorAll<HTMLElement>(selector)];
  const text = (selector: string) => q(selector)?.textContent ?? "";
  const runButton = () => screen.getByRole("button", { name: RUN_VI.button });
  return { ...view, q, all, text, run: () => fireEvent.click(runButton()) };
};

describe("Cổng nạp liệu's page", () => {
  it("opens in the page order: stamp, the three complaints, both lines, conveyor, run, probe", () => {
    const { q, all, text } = show();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("Cổng nạp liệu");
    expect(h1.parentElement?.querySelector("[data-intake-stamp]")?.textContent).toBe("Mô phỏng");
    expect(all("[data-intake-complaints] li").map((li) => li.textContent)).toEqual([
      ...PAGE_VI.complaints,
    ]);
    expect(PAGE_VI.complaints).toHaveLength(3);
    expect(text('[data-intake-npc-line="apprentice"]')).toBe(
      "Em nạp hết cho nhanh ạ. Lọc làm gì cho mất công.",
    );
    expect(text('[data-intake-npc-line="librarian"]')).toBe(
      "Trợ lý không bịa đâu. Nó đọc đúng những gì mình đưa vào.",
    );
    expect(q('[data-intake-npc-line="librarian"]')?.previousElementSibling?.textContent).toBe(
      `${NPC_VI.librarian.name}, thủ thư ca tối`,
    );
    const order = [
      "[data-intake-stamp]",
      "[data-intake-complaints]",
      "[data-intake-conveyor]",
      "[data-intake-run]",
      "[data-intake-probe]",
    ].map((selector) => q(selector));
    order.forEach((node) => expect(node).not.toBeNull());
    for (let i = 1; i < order.length; i += 1) {
      expect((order[i - 1] as Node).compareDocumentPosition(order[i] as Node) & 4).toBe(4);
    }
    expect(text("[data-intake-not-run]")).toBe(RUN_VI.notRun);
    expect(text("[data-intake-next]")).toBe(RUN_VI.next[0]);
  });

  it("runs once, then the next day's cron on what the first left, then starts over", () => {
    const { q, text, run } = show();
    run();
    expect(text('[data-intake-store-run="1"] [data-intake-count]')).toBe("30 bản ghi");
    expect(q('[data-intake-store-run="2"]')).toBeNull();
    // Nối thêm: tb-12 arrives twice.
    expect(text('[data-intake-store-run="1"] [data-intake-copies]')).toBe(STORE_VI.copies(1));
    expect(text("[data-intake-run-status]")).toBe(RUN_VI.done(1, 30, 0));
    expect(text("[data-intake-next]")).toBe(RUN_VI.next[1]);

    run();
    expect(text('[data-intake-store-run="1"] [data-intake-count]')).toBe("30 bản ghi");
    expect(text('[data-intake-store-run="2"] [data-intake-count]')).toBe("60 bản ghi");
    expect(text('[data-intake-store-run="2"] [data-intake-added]')).toBe("lần 2 thêm 30 bản");
    expect(text('[data-intake-store-run="2"] [data-intake-copies]')).toBe(STORE_VI.copies(31));
    expect(text("[data-intake-next]")).toBe(RUN_VI.next[2]);

    run();
    expect(q('[data-intake-store-run="2"]')).toBeNull();
    expect(text('[data-intake-store-run="1"] [data-intake-count]')).toBe("30 bản ghi");
  });

  it("overwrites by id on Ghi đè theo mã: run 2 adds nothing, and no copies line", () => {
    const { q, text, run } = show();
    fireEvent.click(screen.getByRole("radio", { name: "Ghi đè theo mã" }));
    run();
    run();
    // tb-12's second copy overwrites its first, in run 1 already.
    expect(text('[data-intake-store-run="1"] [data-intake-count]')).toBe("29 bản ghi");
    expect(text('[data-intake-store-run="2"] [data-intake-count]')).toBe("29 bản ghi");
    expect(text('[data-intake-store-run="2"] [data-intake-added]')).toBe("lần 2 thêm 0 bản");
    expect(q("[data-intake-copies]")).toBeNull();
  });

  it("empties the store on any edit, and a toggle changes the next run", () => {
    const { q, text, run } = show();
    run();
    expect(text('[data-intake-store-run="1"] [data-intake-count]')).toBe("30 bản ghi");
    fireEvent.click(screen.getByRole("checkbox", { name: "Bật Tem hạn" }));
    expect(q("[data-intake-runs]")).toBeNull();
    expect(text("[data-intake-not-run]")).toBe(RUN_VI.reset);
    expect(text("[data-intake-next]")).toBe(RUN_VI.next[0]);
    run();
    // tb-03 and tb-04 expired before the story's day.
    expect(text('[data-intake-store-run="1"] [data-intake-count]')).toBe("28 bản ghi");
    expect(text('[data-intake-dropped="drop_expired"]')).toBe(CONVEYOR_VI.dropped(2));
    // A move empties it too.
    fireEvent.click(screen.getByRole("button", { name: "Đưa Tem hạn lên" }));
    expect(q("[data-intake-runs]")).toBeNull();
  });

  it("groups the bin by reason, with the id, the title and the chip, never the broken text", () => {
    const { all, q, container, run } = show();
    for (const name of ["Bật Kính soi chữ", "Bật Tem hạn", "Bật Ô kiểm trường"]) {
      fireEvent.click(screen.getByRole("checkbox", { name }));
    }
    const station = q('[data-intake-station="required_fields"]');
    if (!station) throw new Error("no Ô kiểm trường");
    const fields = within(station);
    fireEvent.click(fields.getByRole("checkbox", { name: /noi_dung/u }));
    run();
    expect(
      all("[data-intake-bin-group]").map((g) => g.getAttribute("data-intake-bin-group")),
    ).toEqual(["expired", "invalid", "missing"]);
    const chips = (reason: string) =>
      all(`[data-intake-bin-group="${reason}"] [data-intake-chip]`).map((c) =>
        c.getAttribute("data-intake-chip"),
      );
    expect(chips("expired")).toEqual(["tb-03", "tb-04"]);
    expect(chips("invalid")).toEqual(["tb-25", "tb-26"]);
    expect(chips("missing")).toEqual(["tb-27"]);
    expect(q('[data-intake-bin-group="expired"] h4')?.textContent).toBe("Hết hạn (2)");
    const tb04 = q('[data-intake-chip="tb-04"]');
    expect(tb04?.textContent).toContain("hết hạn 10/01/2026");
    expect(tb04?.textContent).toContain("Lịch thi cuối kỳ học kỳ 1 năm học 2025–2026");
    expect(q('[data-intake-chip="tb-25"]')?.textContent).toContain("ký tự hỏng");
    expect(q('[data-intake-chip="tb-27"]')?.textContent).toContain("thiếu noi_dung");

    // tb-26's title holds C1 controls: they show as U+FFFD, and nothing invisible reaches the page.
    const tb26 = RECORDS.find((r) => r.id === "tb-26");
    expect(tb26?.tieu_de).toMatch(/[\u0080-\u009F]/u);
    expect(q('[data-intake-chip="tb-26"]')?.textContent).toContain("\uFFFD");
    expect(container.textContent).not.toMatch(CONTROLS);
    // The bodies of the broken records never show.
    for (const id of ["tb-25", "tb-26"]) {
      const body = RECORDS.find((r) => r.id === id)?.noi_dung ?? "";
      expect(container.textContent).not.toContain(body.slice(0, 40));
    }
  });

  it("lights the 3 visible cases only, with rank, id, title and cosine, and never the answer", () => {
    const { q, all, container, run } = show();
    const probe = screen.getByRole("button", { name: PROBE_VI.button });
    expect((probe as HTMLButtonElement).disabled).toBe(true);
    expect(q("[data-intake-probe]")?.textContent).toContain(PROBE_VI.needRun);

    run();
    fireEvent.click(probe);
    expect(q("[data-intake-index-stamp]")?.textContent).toBe("Tính sẵn từ chỉ mục");
    const cases = all("[data-intake-probe-case]");
    expect(cases).toHaveLength(3);
    const visible = CASES.filter((c) => c.kind === "visible");
    cases.forEach((node, i) => {
      expect(node.textContent).toContain(visible[i]?.question ?? "?");
      expect(node.querySelectorAll("[data-intake-hit]")).toHaveLength(3);
    });
    // Case 1 on the starter's store: last year's exam schedule first (complaint 1).
    const first = all('[data-intake-probe-case="1"] [data-intake-hit]');
    expect(first.map((h) => h.getAttribute("data-intake-hit"))).toEqual([
      "tb-04",
      "tb-05",
      "tb-19",
    ]);
    expect(first[0]?.textContent).toContain("Hạng 1");
    expect(first[0]?.textContent).toContain("Lịch thi cuối kỳ học kỳ 1 năm học 2025–2026");
    expect(first[0]?.querySelector("[data-intake-cos]")?.textContent).toBe("Cosine 0,8965");
    // Case 3: tb-07 and its NFD twin in one top 3 (complaint 3).
    expect(
      all('[data-intake-probe-case="3"] [data-intake-hit]').map((h) =>
        h.getAttribute("data-intake-hit"),
      ),
    ).toEqual(["tb-07", "tb-07b", "tb-27"]);

    const results = q("[data-intake-probe-results]");
    expect(results?.textContent).not.toMatch(/đáp án|đúng|sai/iu);
    const html = container.innerHTML;
    for (const c of CASES.filter((k) => k.kind !== "visible")) expect(html).not.toContain(c.id);
    for (const c of SECRET) expect(html, c.id).not.toContain(c.question);
    expect(html).not.toMatch(/answer|lib-n1-/u);
  });

  it("drops the light when the store changes: a new run or an edit", () => {
    const { q, run } = show();
    run();
    fireEvent.click(screen.getByRole("button", { name: PROBE_VI.button }));
    expect(q("[data-intake-probe-results]")).not.toBeNull();
    run();
    expect(q("[data-intake-probe-results]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: PROBE_VI.button }));
    expect(q("[data-intake-probe-results]")?.textContent).toContain(PROBE_VI.against(2));
    fireEvent.click(screen.getByRole("checkbox", { name: "Bật Máy là chữ" }));
    expect(q("[data-intake-probe-results]")).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: PROBE_VI.button }).disabled).toBe(
      true,
    );
  });

  it("never brings back an old light: run 1, light, run 2, run 1 again", () => {
    const { q, run } = show();
    run();
    fireEvent.click(screen.getByRole("button", { name: PROBE_VI.button }));
    expect(q("[data-intake-probe-results]")?.textContent).toContain(PROBE_VI.against(1));
    run(); // run 2
    expect(q("[data-intake-probe-results]")).toBeNull();
    run(); // starts over: run 1's very store is on show again, and still no light
    expect(q('[data-intake-store-run="2"]')).toBeNull();
    expect(q("[data-intake-probe-results]")).toBeNull();
    expect(q('[data-intake-probe] [role="status"]')?.textContent).toBe("");
    fireEvent.click(screen.getByRole("button", { name: PROBE_VI.button }));
    expect(q("[data-intake-probe-results]")).not.toBeNull();
  });

  it("says nothing about same-id copies under Nối thêm when there are none", () => {
    const { q, text, run } = show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Bật Máy soi trùng" }));
    run();
    // Máy soi trùng drops tb-12's second copy in run 1: no copy shares an id.
    expect(text('[data-intake-store-run="1"] [data-intake-count]')).toBe("29 bản ghi");
    expect(q('[data-intake-store-run="1"] [data-intake-copies]')).toBeNull();
    run();
    expect(text('[data-intake-store-run="2"] [data-intake-copies]')).toBe(STORE_VI.copies(29));
  });

  it("has no inline style anywhere, and every transition is cut with reduced motion", () => {
    const { container, run } = show();
    run();
    run();
    fireEvent.click(screen.getByRole("button", { name: PROBE_VI.button }));
    expect(container.querySelector("[style]")).toBeNull();
    expect(container.innerHTML).not.toContain("style=");
    const page = container.querySelector("[data-intake-page]");
    const classes = [...(page?.querySelectorAll("[class]") ?? [])].map(
      (node) => node.getAttribute("class") ?? "",
    );
    expect(classes.filter((c) => /\banimate-/u.test(c))).toEqual([]);
    const moving = classes.filter((c) => /(^|\s)transition/u.test(c));
    expect(moving.length).toBeGreaterThan(0);
    for (const c of moving) expect(c).toContain("motion-reduce:transition-none");
  });

  it("keeps its copy free of em dashes, with verb-first buttons", () => {
    const { container, run } = show();
    run();
    fireEvent.click(screen.getByRole("button", { name: PROBE_VI.button }));
    expect(container.textContent).not.toContain("\u2014");
    const page = container.querySelector("[data-intake-page]");
    const labels = [...(page?.querySelectorAll("button") ?? [])].map(
      (b) => b.getAttribute("aria-label") ?? b.textContent,
    );
    expect(labels.length).toBeGreaterThan(14);
    for (const label of labels) {
      expect(label, label).toMatch(/^(Chạy|Chiếu|Đưa|Chấm) /u);
    }
  });

  it("passes axe's structural rules, run twice and lit", async () => {
    const { container, run } = show();
    run();
    run();
    fireEvent.click(screen.getByRole("button", { name: PROBE_VI.button }));
    const page = container.querySelector("[data-intake-page]");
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
          "duplicate-id-aria",
          "heading-order",
          "label",
          "label-content-name-mismatch",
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
