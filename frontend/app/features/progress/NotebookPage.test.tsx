import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import * as v from "valibot";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import { saveMicro } from "~/features/micro/lastResult";
import { saveNight } from "~/features/redblue/storage";
import { PRINCIPLE_VI } from "~/features/workbench/copy";
import { saveHints } from "~/features/workbench/hints";
import { recordRun } from "~/features/workbench/storage";
import { ZoneContentSchema } from "~/features/zones/schema";

import { NotebookPage, type NotebookData } from "./NotebookPage";
import { recordStars } from "./progress";
import { recordVisit } from "./visit";

const zones = v.parse(
  ZoneContentSchema,
  JSON.parse(
    readFileSync(
      path.resolve(process.cwd(), "..", "backend", "src", "vgame", "content", "data", "zones.json"),
      "utf8",
    ),
  ),
).zones;

const ok: NotebookData = { ok: true, zones };

function show(data: NotebookData = ok, entry = "/play/so-on", onRetry = vi.fn()) {
  renderLesson(<NotebookPage data={data} onRetry={onRetry} />, entry);
  return onRetry;
}

const played = () => {
  recordStars("library", "grounded-citation", 2);
  recordRun("grounded-citation", {
    body: "{}",
    at: new Date(2026, 10, 27, 12).getTime(),
    stars: 2,
    tokens: 1,
    budget: 2,
    cases: [],
  });
  saveMicro("ba-loai-du-lieu", 8, 9, new Date(2026, 10, 20, 12).getTime());
  saveHints("grounded-citation", {
    targets: {},
    log: [],
    fails: {},
    picks: [{ at: 1, target: "s1", n: 1, pick: "nguon", right: true }],
  });
  recordVisit("library", "grounded-citation", new Date(2026, 10, 27, 12).getTime());
};

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  Reflect.deleteProperty(navigator, "clipboard");
});

describe("NotebookPage", () => {
  it("says the data stays in this browser, and what each level kept", () => {
    played();
    show();
    expect(screen.getByRole("heading", { level: 1, name: "Sổ ôn" })).toBeDefined();
    expect(screen.getByText("Dữ liệu chỉ nằm trên trình duyệt này.")).toBeDefined();
    const level = document.querySelector<HTMLElement>('[data-notebook-level="grounded-citation"]');
    expect(level?.classList).toContain("vg-card");
    if (!level) throw new Error("no card");
    expect(level.textContent).toContain("Thôi bịa điều luật");
    expect(level.querySelector("[data-stars]")?.textContent).toBe("2/3 sao");
    expect(level.querySelectorAll('[data-star="earned"]')).toHaveLength(2);
    expect(level.querySelector("[data-notebook-last]")?.textContent).toContain("27/11/2026");
    expect(level.querySelector("[data-notebook-warmup]")?.textContent).toContain(
      "Ba loại dữ liệu8/9",
    );
    expect(level.querySelector("[data-notebook-principles]")?.textContent).toContain(
      PRINCIPLE_VI.nguon,
    );
    // The level's key terms, each a link to its card in the glossary.
    const terms = [...level.querySelectorAll<HTMLAnchorElement>("[data-notebook-terms] a")];
    expect(terms.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Bịa thông tin (hallucination)", "/play/tu-dien#bia"],
      ["Truy xuất (RAG)", "/play/tu-dien#rag"],
      ["Trích dẫn nguồn (Máy đóng tem)", "/play/tu-dien#trich-dan"],
    ]);
    expect(
      screen.getByRole("link", { name: "Vào màn Thôi bịa điều luật" }).getAttribute("href"),
    ).toBe("/play/library/grounded-citation");
    // Levels the player never touched are not listed.
    expect(document.querySelector('[data-notebook-level="chunk-tuning"]')).toBeNull();
  });

  it("keeps a Đêm Đỏ–Xanh row on a level whose nights were played, and only there", () => {
    played();
    saveNight("direct-injection", 1, {
      held: true,
      blocked: 4,
      total_attacks: 4,
      wrong_blocks: 0,
    });
    show();
    const row = document.querySelector(
      '[data-notebook-level="direct-injection"] [data-notebook-nights]',
    );
    expect(row?.textContent).toBe("Đêm Đỏ–Xanhđêm cao nhất giữ vững 1, tốt nhất chặn 4/4");
    expect(document.querySelectorAll("[data-notebook-nights]")).toHaveLength(1);
  });

  it("offers the way in when nothing is stored", () => {
    show();
    expect(document.querySelector("[data-notebook-empty]")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Vào khuôn viên" }).getAttribute("href")).toBe("/play");
    expect(screen.queryByRole("button", { name: "Chép tóm tắt" })).toBeNull();
    // The note is there even then.
    expect(screen.getByText("Dữ liệu chỉ nằm trên trình duyệt này.")).toBeDefined();
  });

  it("shows the empty state, not a crash, when every record is corrupt", () => {
    for (const key of ["vg-progress-v1", "vg.visit.v1", "vg.hints.v1.grounded-citation"]) {
      window.localStorage.setItem(key, "{broken");
    }
    show();
    expect(document.querySelector("[data-notebook-empty]")).not.toBeNull();
  });

  it("copies a plain-text summary with the copy button", async () => {
    played();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Chép tóm tắt" }));
    await waitFor(() =>
      expect(document.querySelector("[data-copy-status]")?.textContent).toBe("Đã chép tóm tắt."),
    );
    const text = String(writeText.mock.calls[0]?.[0]);
    expect(text).toContain("Thư viện");
    expect(text).toContain("- Thôi bịa điều luật: 2/3 sao, lần cuối 27/11/2026");
    expect(text).toContain(`Nguyên lý đã gặp: ${PRINCIPLE_VI.nguon}`);
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("shows the summary to copy by hand when the clipboard is not there or refuses", async () => {
    played();
    show();
    // jsdom has no clipboard.
    fireEvent.click(screen.getByRole("button", { name: "Chép tóm tắt" }));
    const box = await screen.findByLabelText("Tóm tắt để chép tay");
    expect((box as HTMLTextAreaElement).value).toContain("Thôi bịa điều luật: 2/3 sao");
    expect(document.querySelector("[data-copy-status]")?.textContent).toContain("chép tay");
    cleanup();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Chép tóm tắt" }));
    expect(await screen.findByLabelText("Tóm tắt để chép tay")).toBeDefined();
  });

  // The projected page is the room's: the notebook is the teacher's own and shows none of it.
  it("shows a neutral message and none of the player's data on the projector", () => {
    played();
    show(ok, "/play/so-on?chieu=1");
    expect(document.querySelector("[data-notebook-projector]")).not.toBeNull();
    expect(document.querySelector("[data-notebook-level]")).toBeNull();
    expect(document.querySelector("[data-stars]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Chép tóm tắt" })).toBeNull();
    expect(document.body.textContent).not.toContain("Thôi bịa điều luật");
    expect(document.body.textContent).not.toContain("27/11/2026");
  });

  it("says when the level list did not load, and retries", () => {
    const onRetry = show({ ok: false });
    expect(screen.getByRole("alert").textContent).toContain("Chưa tải được danh sách màn.");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
