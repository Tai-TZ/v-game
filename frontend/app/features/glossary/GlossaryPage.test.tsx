import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import { buildHtml, hydratePage, removePages } from "~/test-hydrate";

import { ALPHABETICAL, filterTerms, GlossaryPage } from "./GlossaryPage";
import { TERMS } from "./terms";

afterEach(() => {
  cleanup();
  removePages();
  vi.restoreAllMocks();
});

/** The page's own status line (the frame has an empty one for the loading bar). */
const count = () => {
  const status = document.querySelector("[data-count]");
  if (!status) throw new Error("No count line.");
  return status;
};

const ids = (terms: readonly { id: string }[]) => terms.map((term) => term.id);

describe("filterTerms", () => {
  it("is every term, A to Z in Vietnamese order, for an empty or blank box", () => {
    expect(filterTerms("")).toHaveLength(TERMS.length);
    expect(filterTerms("   ")).toHaveLength(TERMS.length);
    const names = ALPHABETICAL.map((term) => term.term);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "vi")));
    // Vietnamese order, not code-point order: Đ follows D, and "Bàn" comes before "Bảng".
    expect(names.indexOf("Bàn hoàn tiền")).toBeLessThan(names.indexOf("Bảng trả lời"));
  });

  it("finds a term by its name, with the case and the marks ignored", () => {
    expect(ids(filterTerms("vom sao"))).toContain("vom-sao");
    expect(ids(filterTerms("VÒM"))).toContain("vom-sao");
    expect(ids(filterTerms("chuong"))).toEqual(
      expect.arrayContaining(["chuong-duyet", "chuong-quay"]),
    );
  });

  it("finds a term by another name, and by the one in brackets", () => {
    expect(ids(filterTerms("rrf"))).toEqual(["phau"]);
    expect(ids(filterTerms("system prompt"))).toEqual(["lang-kinh"]);
    expect(ids(filterTerms("móc kéo"))).toEqual(["top-k"]);
    expect(ids(filterTerms("ledger"))).toEqual(["so-ghi"]);
  });

  it("finds a name that has a capital Đ, typed with or without the marks", () => {
    // "Đ" must be lower-cased before it is folded to "d".
    expect(ids(filterTerms("Độ chồng lấp"))).toEqual(["bang-keo"]);
    expect(ids(filterTerms("do chong lap"))).toEqual(["bang-keo"]);
    expect(ids(filterTerms("ĐỘ NGHIÊNG"))).toEqual(["bap-benh"]);
    // "Nam châm bám Điều" is the chunker's way of cutting, an other name of Lược dao.
    expect(ids(filterTerms("Điều"))).toEqual(["luoc-dao"]);
    expect(ids(filterTerms("bám dieu"))).toEqual(["luoc-dao"]);
  });

  it("matches the words of a term, not of its meaning", () => {
    // "thủ thư" is in Vòm Sao's example only.
    expect(filterTerms("thủ thư")).toEqual([]);
  });
});

const scrollIntoView = vi.fn();

describe("the glossary page", () => {
  beforeEach(() => {
    // jsdom draws nothing, so it has no scrollIntoView for the jump to a #id.
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  it("lists every term as an entry with its anchor and a visible label on the filter", () => {
    renderLesson(<GlossaryPage />, "/play/tu-dien");
    expect(screen.getByRole("heading", { level: 1, name: "Từ điển một chạm" })).toBeDefined();
    const entries = document.querySelectorAll("[data-entry]");
    expect(entries).toHaveLength(TERMS.length);
    for (const entry of entries) {
      expect(entry.id).toBe(entry.getAttribute("data-entry"));
      expect(entry.querySelector("h2")?.textContent.trim()).not.toBe("");
    }
    const filter = screen.getByLabelText("Lọc theo từ");
    expect(filter.tagName).toBe("INPUT");
    // The label is text on the page, not an aria-label.
    expect(screen.getByText("Lọc theo từ").tagName).toBe("LABEL");
    expect(count().textContent).toBe(`${TERMS.length}/${TERMS.length} từ`);
  });

  it("narrows to the terms that match, says how many, and clears", () => {
    renderLesson(<GlossaryPage />, "/play/tu-dien");
    fireEvent.change(screen.getByLabelText("Lọc theo từ"), { target: { value: "rrf" } });
    const entries = document.querySelectorAll("[data-entry]");
    expect([...entries].map((entry) => entry.id)).toEqual(["phau"]);
    expect(count().textContent).toBe(`1/${TERMS.length} từ`);

    fireEvent.change(screen.getByLabelText("Lọc theo từ"), { target: { value: "zzz" } });
    expect(document.querySelectorAll("[data-entry]")).toHaveLength(0);
    expect(count().textContent).toBe("Không có từ nào khớp «zzz».");
    fireEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
    expect(document.querySelectorAll("[data-entry]")).toHaveLength(TERMS.length);
    expect(screen.getByLabelText<HTMLInputElement>("Lọc theo từ").value).toBe("");
  });

  it("shows a term's warm-up as a link, and none for a term without one", () => {
    renderLesson(<GlossaryPage />, "/play/tu-dien");
    const rag = document.getElementById("rag");
    if (!rag) throw new Error("No entry for rag.");
    expect(
      within(rag)
        .getByRole("link", { name: /Làm bài khởi động: Ba loại dữ liệu/ })
        .getAttribute("href"),
    ).toBe("/play/library/vi-mo/ba-loai-du-lieu");
    const token = document.getElementById("token");
    if (!token) throw new Error("No entry for token.");
    expect(within(token).queryByRole("link")).toBeNull();
  });

  it("jumps to the entry of a #id and hands it the focus", () => {
    renderLesson(<GlossaryPage />, "/play/tu-dien#top-k");
    const entry = document.getElementById("top-k");
    expect(entry).not.toBeNull();
    expect(document.activeElement).toBe(entry);
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("marks the entry of the #id as current, and moves the mark when a link changes the hash", () => {
    const current = () =>
      [...document.querySelectorAll("[data-entry]")]
        .filter((entry) => entry.getAttribute("data-current") === "true")
        .map((entry) => entry.id);
    const { router } = renderLesson(<GlossaryPage />, "/play/tu-dien#top-k");
    expect(current()).toEqual(["top-k"]);
    // A router link pushes the hash: the browser's `:target` does not move, the mark must.
    act(() => {
      void router.navigate("/play/tu-dien#rag");
    });
    expect(current()).toEqual(["rag"]);
    expect(document.activeElement).toBe(document.getElementById("rag"));
    act(() => {
      void router.navigate("/play/tu-dien");
    });
    expect(current()).toEqual([]);
  });

  it("marks nothing for a #id with no entry, or a hash that is not valid", () => {
    renderLesson(<GlossaryPage />, "/play/tu-dien#%E0%A4%A");
    expect(document.querySelector("[data-current='true']")).toBeNull();
    expect(document.querySelectorAll("[data-entry]")).toHaveLength(TERMS.length);
  });

  it("does not jump, and does not fail, for a #id it has no entry for", () => {
    renderLesson(<GlossaryPage />, "/play/tu-dien#khong-co");
    expect(document.activeElement).toBe(document.body);
  });
});

describe("the glossary the build writes into its page", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = scrollIntoView;
  });
  const at = "/play/tu-dien";

  it("is the whole list, in order, with nothing the CSP would refuse", async () => {
    const page = document.createElement("div");
    page.innerHTML = await buildHtml(<GlossaryPage />, at);
    expect(page.querySelector("h1")?.textContent).toBe("Từ điển một chạm");
    expect(page.querySelector("main")?.textContent).toContain("Những từ chính của game");
    expect([...page.querySelectorAll("[data-entry]")].map((entry) => entry.id)).toEqual(
      ids(ALPHABETICAL),
    );
    expect(page.querySelector("[style]")).toBeNull();
  });

  it("is what React draws there first, whatever the address adds", async () => {
    for (const url of [at, `${at}#top-k`, `${at}?chieu=1#top-k`]) {
      const { container, complaints } = await hydratePage(<GlossaryPage />, url);
      expect(complaints, url).toEqual([]);
      const current = container.querySelector("[data-current='true']")?.id ?? null;
      expect(current, url).toBe(url === at ? null : "top-k");
    }
  });

  // The page can be read, and typed in, before its code is here.
  it("filters by what was typed while the page was still loading", async () => {
    const { container } = await hydratePage(<GlossaryPage />, at, {
      before: (page) => {
        const box = page.querySelector("input");
        if (box) box.value = "rrf";
      },
    });
    expect([...container.querySelectorAll("[data-entry]")].map((entry) => entry.id)).toEqual([
      "phau",
    ]);
    expect(container.querySelector("input")?.value).toBe("rrf");
  });

  // A browser may know no Vietnamese rules: the list must not depend on them, or it would not be
  // the one in the HTML.
  it("keeps its order in a browser that sorts by other rules", async () => {
    vi.spyOn(String.prototype, "localeCompare").mockImplementation(function (
      this: string,
      other: string,
    ) {
      return this < other ? 1 : -1;
    });
    vi.resetModules();
    const elsewhere = await import("./GlossaryPage");
    expect(ids(elsewhere.ALPHABETICAL)).toEqual(ids(ALPHABETICAL));
  });
});
