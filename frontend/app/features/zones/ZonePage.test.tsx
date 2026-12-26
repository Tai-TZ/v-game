import { readFileSync } from "node:fs";
import path from "node:path";

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, createRoutesStub, RouterProvider } from "react-router";
import * as v from "valibot";
import { afterEach, describe, expect, it, vi } from "vitest";

import { saveMicro } from "~/features/micro/lastResult";
import { recordStars } from "~/features/progress/progress";
import { recordVisit } from "~/features/progress/visit";
import { ThemeProvider } from "~/features/theme/context";
import { parseThemeIndex, parseThemeManifest } from "~/features/theme/schema";
import { siteWithSleepingApi } from "~/test-site";

import type { ZonePageData } from "./page";
import { ZoneContentSchema, type Zone } from "./schema";
import { ZonePage } from "./ZonePage";
import { ConceptChips } from "./ui";

const read = (...parts: string[]): unknown =>
  JSON.parse(readFileSync(path.resolve(process.cwd(), ...parts), "utf8"));

const themes = parseThemeIndex(read("public", "themes", "index.json"));
const catalog = {
  themes,
  defaultId: themes[0]?.id ?? "",
  manifests: Object.fromEntries(
    themes.map(({ id }) => [id, parseThemeManifest(read("public", "themes", id, "manifest.json"))]),
  ),
};

// The same seed the backend serves.
const zones = v.parse(
  ZoneContentSchema,
  read("..", "backend", "src", "vgame", "content", "data", "zones.json"),
).zones;
const zone = (id: string): Zone => {
  const found = zones.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`No zone ${id} in the seed.`);
  return found;
};

function renderPage(data: ZonePageData, onRetry = vi.fn(), entry = "/") {
  // A data router: the page frame reads the navigation and revalidation state.
  const router = createMemoryRouter(
    [{ path: "*", element: <ZonePage data={data} onRetry={onRetry} /> }],
    { initialEntries: [entry] },
  );
  render(
    <ThemeProvider catalog={catalog}>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
  return onRetry;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("ZonePage", () => {
  it("lists the warm-up micro lesson just before the level it prepares", () => {
    renderPage({ kind: "open", zone: zone("watchtower") });
    const items = [...document.querySelectorAll<HTMLElement>("ol > li")];
    const warmup = items.findIndex((li) => li.dataset.warmupRow !== undefined);
    const w1 = items.findIndex((li) => li.dataset.level === "direct-injection");
    expect(warmup).toBeGreaterThanOrEqual(0);
    expect(warmup).toBe(w1 - 1);
    expect(
      screen
        .getByRole("link", { name: "Làm bài khởi động Thang rủi ro tool" })
        .getAttribute("href"),
    ).toBe("/play/watchtower/vi-mo/thang-rui-ro-tool");
  });

  it("draws a coming level apart from an open one", () => {
    renderPage({ kind: "open", zone: zone("watchtower") });
    expect(document.querySelector('[data-level="direct-injection"]')?.classList).toContain(
      "vg-card",
    );
    const look = (id: string) =>
      document.querySelector<HTMLElement>(`[data-level="${id}"]`)?.dataset.look;
    expect(look("direct-injection")).toBe("open");
    expect(look("poisoned-documents")).toBe("coming");
    expect(document.querySelector('[data-level="poisoned-documents"]')?.className).toContain(
      "border-dashed",
    );
  });

  it("writes in the three weights of the type scale (art §8.1), a status as heavy as a label", () => {
    // The watchtower has a level that is open and levels still coming.
    renderPage({ kind: "open", zone: zone("watchtower") });
    const main = screen.getByRole("main");
    expect(main.querySelector(".font-medium")).toBeNull();
    const statuses = within(main).getAllByText(/^(Đang|Sắp) mở$/);
    expect(statuses.map((status) => status.textContent)).toEqual(["Đang mở", "Sắp mở", "Sắp mở"]);
    for (const status of statuses) expect(status.classList).toContain("font-semibold");
  });

  it("offers the session download on an open zone only", () => {
    renderPage({ kind: "open", zone: zone("library") });
    expect(document.querySelector("[data-session-export]")).not.toBeNull();
    cleanup();
    renderPage({ kind: "locked", zone: zone("market") });
    expect(document.querySelector("[data-session-export]")).toBeNull();
  });

  it("lists the library's two warm-ups, each just before its own level (plan v0.7 4.5)", () => {
    renderPage({ kind: "open", zone: zone("library") });
    const items = [...document.querySelectorAll<HTMLElement>("ol > li")];
    const before = (level: string) =>
      items[items.findIndex((li) => li.dataset.level === level) - 1];
    expect(before("grounded-citation")?.dataset.warmupRow).toBe("");
    expect(before("article-number-lookup")?.dataset.warmupRow).toBe("");
    // L2 has none: the row before it is L1 itself.
    expect(before("chunk-tuning")?.dataset.level).toBe("grounded-citation");
    expect(
      ["Ba loại dữ liệu", "Tự tay trộn RRF"].map((title) =>
        screen.getByRole("link", { name: `Làm bài khởi động ${title}` }).getAttribute("href"),
      ),
    ).toEqual(["/play/library/vi-mo/ba-loai-du-lieu", "/play/library/vi-mo/tu-tay-tron-rrf"]);
  });

  it("marks a warm-up as done with its last score, in words and an icon, on its own row only", () => {
    saveMicro("ba-loai-du-lieu", 8, 9);
    renderPage({ kind: "open", zone: zone("library") });
    const rows = [...document.querySelectorAll<HTMLElement>("[data-warmup-row]")];
    expect(rows).toHaveLength(2);
    const [kinds, rrf] = rows;
    const mark = kinds?.querySelector("[data-warmup-done]");
    expect(mark?.textContent).toBe("Đã làm · 8/9");
    expect(mark?.querySelector("svg")).not.toBeNull();
    expect(rrf?.querySelector("[data-warmup-done]")).toBeNull();
    // Still a way to do it again.
    expect(screen.getByRole("link", { name: "Làm bài khởi động Ba loại dữ liệu" })).toBeDefined();
  });

  // The projected page is the room's, not the teacher's: what this browser remembers of a
  // warm-up is the teacher's own result and would be shown to the class.
  it("marks no warm-up as done on the projector, whatever this browser kept", () => {
    saveMicro("ba-loai-du-lieu", 8, 9);
    renderPage({ kind: "open", zone: zone("library") }, vi.fn(), "/play/library?chieu=1");
    expect(document.querySelectorAll("[data-warmup-row]")).toHaveLength(2);
    expect(document.querySelector("[data-warmup-done]")).toBeNull();
  });

  it("marks no warm-up before one was checked", () => {
    renderPage({ kind: "open", zone: zone("library") });
    expect(document.querySelector("[data-warmup-done]")).toBeNull();
  });

  it("lists no warm-up in a zone without one", () => {
    renderPage({ kind: "open", zone: zone("market") });
    expect(document.querySelectorAll("[data-level]").length).toBeGreaterThan(0);
    expect(document.querySelector("[data-warmup-row]")).toBeNull();
  });

  it("opens the watchtower on W1 only: the levels still coming have no way in", () => {
    renderPage({ kind: "open", zone: zone("watchtower") });

    const rows = [...document.querySelectorAll<HTMLElement>("[data-level]")];
    expect(rows.map((row) => [row.dataset.level, row.dataset.levelStatus])).toEqual([
      ["direct-injection", "open"],
      ["poisoned-documents", "coming_soon"],
      ["turncoat-agent", "coming_soon"],
    ]);
    expect(screen.getByRole("link", { name: "Vào màn Cổng thành" }).getAttribute("href")).toBe(
      "/play/watchtower/direct-injection",
    );
    for (const row of rows.slice(1)) {
      expect(row.querySelector("a")).toBeNull();
      expect(row.textContent).toContain("Sắp mở");
    }
  });

  it("lists the open zone's levels in order, each with a 'Vào màn' link to its workbench", () => {
    renderPage({ kind: "open", zone: zone("library") });

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Thư viện" })).toBeDefined();
    const list = document.querySelector("ol");
    if (!list) throw new Error("no level list");
    const titles = within(list)
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(titles).toEqual([
      "Thôi bịa điều luật",
      "Lược dao chunk",
      "Hỏi bằng số điều",
      "Cổng nạp liệu",
    ]);
    const enter = screen.getAllByRole("link", { name: /^Vào màn / });
    expect(enter.map((link) => link.getAttribute("href"))).toEqual([
      "/play/library/grounded-citation",
      "/play/library/chunk-tuning",
      "/play/library/article-number-lookup",
      "/play/library/library-intake",
    ]);
    expect(screen.queryByRole("button", { name: "Đang xây" })).toBeNull();
    expect(screen.getAllByText("Sự cố")).toHaveLength(1);

    const back = screen.getAllByRole("link", { name: "Về khuôn viên" });
    for (const link of back) expect(link.getAttribute("href")).toBe("/play?at=library");
  });

  it("draws the topic chips the glossary knows as words with a card, and the others as text", () => {
    renderPage({ kind: "open", zone: zone("library") });
    const chips = [...document.querySelectorAll("ul > li")].filter((li) =>
      li.textContent.includes("Chia chunk"),
    );
    expect(chips.length).toBeGreaterThan(0);
    const word = screen.getAllByRole("button", { name: "Chia chunk" })[0];
    expect(word?.getAttribute("data-term")).toBe("chunk");
    // The card opens under the row of chips, not inside the chip.
    if (word) fireEvent.click(word);
    const card = document.querySelector("[data-term-card]");
    expect(card).not.toBeNull();
    expect(card?.closest("li")).toBeNull();
  });

  it("leaves a chip with no word in the glossary as text", () => {
    renderPage({ kind: "open", zone: zone("watchtower") });
    expect(screen.getByText("Vá lỗ hổng").closest("button")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Red-team" })[0]?.getAttribute("data-term")).toBe(
      "red-team",
    );
  });

  it("links the glossary from the foot of an open zone", () => {
    renderPage({ kind: "open", zone: zone("library") });
    expect(screen.getByRole("link", { name: "Mở từ điển" }).getAttribute("href")).toBe(
      "/play/tu-dien",
    );
  });

  it("fetches the code of the page a link opens while the player is about to press it", () => {
    vi.useFakeTimers();
    // Only a framework router prefetches; the plain one above ignores the prop.
    const Site = createRoutesStub([
      {
        path: "/play/:zoneId",
        Component: () => (
          <ZonePage data={{ kind: "open", zone: zone("library") }} onRetry={() => undefined} />
        ),
      },
      ...[":zoneId/:levelId", ":zoneId/vi-mo/:lessonId", "tu-dien", "so-on"].map((path) => ({
        path: `/play/${path}`,
        Component: () => null,
      })),
    ]);
    render(
      <ThemeProvider catalog={catalog}>
        <Site initialEntries={["/play/library"]} />
      </ThemeProvider>,
    );
    const fetched = () => document.querySelectorAll('link[rel="modulepreload"]').length;
    const links = [
      ...screen.getAllByRole("link", { name: /^(Vào màn|Làm bài khởi động) / }),
      screen.getByRole("link", { name: "Mở từ điển" }),
      screen.getByRole("link", { name: "Mở sổ ôn" }),
    ];
    expect(links).toHaveLength(8);
    for (const link of links) {
      expect(fetched()).toBe(0);
      fireEvent.mouseEnter(link);
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(fetched(), link.getAttribute("href") ?? "").toBeGreaterThan(0);
      fireEvent.mouseLeave(link);
    }
  });

  it("keeps the hub's chips plain: ConceptChips without a renderer draws no Term", () => {
    render(<ConceptChips concepts={["Chia chunk", "Top-k"]} />);
    expect(document.querySelector("[data-term]")).toBeNull();
    expect(screen.getByText("Chia chunk")).toBeDefined();
  });

  it("shows a coming-soon zone as locked, with level titles but no buttons", () => {
    renderPage({ kind: "locked", zone: zone("watchtower") });
    expect(screen.getByRole("heading", { name: "Khu này sắp mở" })).toBeDefined();
    expect(screen.getByText("Cổng thành")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Đang xây" })).toBeNull();
  });

  it("explains an unknown zone and links back to the campus", () => {
    renderPage({ kind: "not-found" });
    expect(screen.getByRole("heading", { level: 1, name: "Không tìm thấy khu này" })).toBeDefined();
    expect(screen.getByText("Đường dẫn không khớp khu nào trong khuôn viên.")).toBeDefined();
    const back = screen.getAllByRole("link", { name: "Về khuôn viên" });
    expect(back.every((link) => link.getAttribute("href") === "/play")).toBe(true);
  });

  it("shows an API error as an alert with a working retry", () => {
    const onRetry = renderPage({ kind: "error" });
    expect(screen.getByRole("alert")).toBeDefined();
    screen.getByRole("button", { name: "Thử lại" }).click();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  describe("the player's own record", () => {
    const row = (id: string) => {
      const found = document.querySelector<HTMLElement>(`[data-level="${id}"]`);
      if (!found) throw new Error(`No row for ${id}.`);
      return found;
    };
    const earned = (id: string) => row(id).querySelectorAll('[data-star="earned"]').length;
    const empty = (id: string) => row(id).querySelectorAll('[data-star="empty"]').length;
    const isPrimary = (id: string) =>
      screen.getByRole("link", { name: `Vào màn ${zoneTitle(id)}` }).className;
    const zoneTitle = (id: string) =>
      zones.flatMap((z) => z.levels).find((level) => level.id === id)?.title ?? id;
    /** The names of the links that stand out: one at most. */
    const leading = () =>
      [...document.querySelectorAll<HTMLElement>("main a")]
        .filter((link) => link.classList.contains("bg-brand"))
        .map((link) => link.getAttribute("aria-label") ?? link.textContent);

    it("shows the stars a level earned as icons, with the count in words", () => {
      recordStars("library", "grounded-citation", 2);
      recordStars("library", "chunk-tuning", 3);
      renderPage({ kind: "open", zone: zone("library") });
      expect([earned("grounded-citation"), empty("grounded-citation")]).toEqual([2, 1]);
      expect(row("grounded-citation").querySelector("[data-stars]")?.textContent).toBe("2/3 sao");
      expect([earned("chunk-tuning"), empty("chunk-tuning")]).toEqual([3, 0]);
      expect(row("chunk-tuning").querySelector("[data-stars]")?.textContent).toBe("3/3 sao");
      // Not played: the goal, three open stars.
      expect([earned("article-number-lookup"), empty("article-number-lookup")]).toEqual([0, 3]);
      expect(row("article-number-lookup").querySelector("[data-stars]")?.textContent).toBe(
        "0/3 sao",
      );
    });

    it("draws no stars on a level that is still coming", () => {
      renderPage({ kind: "open", zone: zone("watchtower") });
      expect(row("poisoned-documents").querySelector("[data-stars]")).toBeNull();
      expect(row("direct-injection").querySelector("[data-stars]")).not.toBeNull();
    });

    it("marks the level last opened 'Đang làm' and makes it the one to go on with", () => {
      recordVisit("library", "chunk-tuning");
      renderPage({ kind: "open", zone: zone("library") });
      const marked = [...document.querySelectorAll("[data-last-visited]")];
      expect(marked).toHaveLength(1);
      expect(marked[0]?.textContent).toBe("Đang làm");
      expect(row("chunk-tuning").contains(marked[0] ?? null)).toBe(true);
      expect(isPrimary("chunk-tuning")).toContain("bg-brand");
      expect(isPrimary("grounded-citation")).not.toContain("bg-brand ");
    });

    it("says 'Lần trước' instead of 'Đang làm' on a level that already has all three stars", () => {
      recordStars("library", "chunk-tuning", 3);
      recordVisit("library", "chunk-tuning");
      renderPage({ kind: "open", zone: zone("library") });
      const marked = [...document.querySelectorAll("[data-last-visited]")];
      expect(marked.map((mark) => mark.textContent)).toEqual(["Lần trước"]);
      expect(row("chunk-tuning").contains(marked[0] ?? null)).toBe(true);
    });

    // One button stands out, and it is what is left to do: a level with all its stars is not.
    it("leads to the next level once the one last opened has all three stars", () => {
      recordStars("library", "grounded-citation", 3);
      recordVisit("library", "grounded-citation");
      renderPage({ kind: "open", zone: zone("library") });
      expect(leading()).toEqual(["Vào màn Lược dao chunk"]);
    });

    it("leads to the first level still short of three stars when the visit is elsewhere", () => {
      recordStars("library", "grounded-citation", 3);
      recordStars("library", "chunk-tuning", 3);
      recordVisit("market", "context-packing");
      renderPage({ kind: "open", zone: zone("library") });
      expect(leading()).toEqual(["Vào màn Hỏi bằng số điều"]);
    });

    it("leads on to the next zone, and to no level, once every open level has its stars", async () => {
      siteWithSleepingApi();
      for (const { id } of zone("library").levels) recordStars("library", id, 3);
      recordVisit("library", "library-intake");
      renderPage({ kind: "open", zone: zone("library") });
      const done = document.querySelector<HTMLElement>("[data-zone-done]");
      expect(done?.textContent).toContain("Bạn đã đủ 3 sao ở mọi màn đang mở của khu này.");
      await waitFor(() => {
        expect(leading()).toHaveLength(1);
      });
      const [next] = zones
        .slice(zones.findIndex((z) => z.id === "library") + 1)
        .filter((z) => z.status === "open");
      expect(next).toBeDefined();
      expect(leading()).toEqual([`Sang khu kế: ${next?.name ?? ""}`]);
      expect(done?.querySelector("a")?.getAttribute("href")).toBe(`/play/${next?.id ?? ""}`);
    });

    it("says nothing of a finished zone while a level of it has a star left", () => {
      recordStars("library", "grounded-citation", 3);
      renderPage({ kind: "open", zone: zone("library") });
      expect(document.querySelector("[data-zone-done]")).toBeNull();
    });

    it("keeps 'Đang làm' for a level with two stars or fewer", () => {
      recordStars("library", "chunk-tuning", 2);
      recordVisit("library", "chunk-tuning");
      renderPage({ kind: "open", zone: zone("library") });
      expect(document.querySelector("[data-last-visited]")?.textContent).toBe("Đang làm");
    });

    it("ignores a remembered level that is coming soon now: no mark, and the first level leads", () => {
      recordVisit("watchtower", "poisoned-documents");
      renderPage({ kind: "open", zone: zone("watchtower") });
      expect(document.querySelector("[data-last-visited]")).toBeNull();
      expect(isPrimary("direct-injection")).toContain("bg-brand ");
    });

    it("keeps the first level as the one to start with when the visit is in another zone", () => {
      recordVisit("watchtower", "direct-injection");
      renderPage({ kind: "open", zone: zone("library") });
      expect(document.querySelector("[data-last-visited]")).toBeNull();
      expect(isPrimary("grounded-citation")).toContain("bg-brand ");
    });

    it("links to the notebook from the page footer", () => {
      renderPage({ kind: "open", zone: zone("library") });
      expect(screen.getByRole("link", { name: "Mở sổ ôn" }).getAttribute("href")).toBe(
        "/play/so-on",
      );
    });

    // The projected page is the room's: stars and the place last visited are the teacher's own.
    it("shows none of it on the projector, whatever this browser kept", () => {
      recordStars("library", "grounded-citation", 2);
      recordVisit("library", "chunk-tuning");
      renderPage({ kind: "open", zone: zone("library") }, vi.fn(), "/play/library?chieu=1");
      expect(document.querySelectorAll("[data-level]")).toHaveLength(4);
      expect(document.querySelector("[data-stars]")).toBeNull();
      expect(document.querySelector("[data-last-visited]")).toBeNull();
      expect(screen.queryByRole("link", { name: "Mở sổ ôn" })).toBeNull();
      expect(isPrimary("grounded-citation")).toContain("bg-brand ");
    });

    it("leads the room to the first level, whatever stars the teacher's browser holds", () => {
      for (const { id } of zone("library").levels) recordStars("library", id, 3);
      renderPage({ kind: "open", zone: zone("library") }, vi.fn(), "/play/library?chieu=1");
      expect(leading()).toEqual(["Vào màn Thôi bịa điều luật"]);
      expect(document.querySelector("[data-zone-done]")).toBeNull();
    });
  });
});
