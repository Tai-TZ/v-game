import { act, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { recordStars } from "~/features/progress/progress";
import { readVisit } from "~/features/progress/visit";
import { WAKE_EVERY_MS } from "~/lib/wake";
import { buildHtml, hydratePage, removePages } from "~/test-hydrate";
import { siteWithSleepingApi } from "~/test-site";

import PlayLevel, { loader } from "./play-level";

/** The chunk of "Giờ cao điểm", on its way until a test lets it arrive. */
const chunk = vi.hoisted(() => {
  let arrive!: () => void;
  const here = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  return { here, arrive };
});
vi.mock("~/features/ops/OpsLevelPage", async (importOriginal) => {
  await chunk.here;
  return importOriginal();
});

/** A level's page as the build writes it, then opened by its address. */
async function page(zoneId: string, levelId: string) {
  const loaderData = await loader({ params: { zoneId, levelId } } as unknown as Parameters<
    typeof loader
  >[0]);
  const props = { loaderData } as unknown as Parameters<typeof PlayLevel>[0];
  return { element: createElement(PlayLevel, props), at: `/play/${zoneId}/${levelId}` };
}

/** One of each kind: a bench, a simulation, a level that is still coming. */
const LEVELS = [
  ["library", "grounded-citation", "Thôi bịa điều luật", "Trợ lý đang bịa ra điều luật"],
  ["market", "context-packing", "Đóng thùng context", "báo giá theo bảng phí 2024"],
  ["watchtower", "poisoned-documents", "Tài liệu", "Sắp mở"],
] as const;

let asked: string[];
let now = Date.now();
beforeEach(() => {
  window.localStorage.clear();
  asked = siteWithSleepingApi();
  // The call that wakes the API goes out once per WAKE_EVERY_MS: due again in every test, or a
  // page that must not make it would pass because an earlier one did.
  now += WAKE_EVERY_MS;
  vi.useFakeTimers({ toFake: ["Date"], now });
});
afterEach(() => {
  removePages();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a level's page in the HTML the build writes", () => {
  it.each(LEVELS)("names %s/%s and says what it is about", async (zone, level, title, words) => {
    const { element, at } = await page(zone, level);
    const html = await buildHtml(element, at);
    // A page left waiting for a chunk would be streamed: inline scripts, and nothing without them.
    expect(html).not.toMatch(/<!--\$[?!]-->/);
    const shell = document.createElement("div");
    shell.innerHTML = html;
    expect(shell.querySelector("main h1")?.textContent).toContain(title);
    expect(shell.querySelector("main")?.textContent).toContain(words);
    expect(shell.querySelector("[style]")).toBeNull(); // the CSP's style-src 'self'
  });

  it.each(LEVELS)("is what React draws there first: %s/%s", async (zone, level) => {
    recordStars("library", "grounded-citation", 3);
    const { element, at } = await page(zone, level);
    expect((await hydratePage(element, at)).complaints).toEqual([]);
    expect((await hydratePage(element, `${at}?chieu=1`)).complaints).toEqual([]);
  });

  it("becomes the bench, with nothing left to load but the API to wake", async () => {
    const { element, at } = await page("library", "grounded-citation");
    const { html, container } = await hydratePage(element, at);
    expect(html).not.toContain("wb-bench-title");
    expect(container.querySelector("#wb-bench-title")).not.toBeNull();
    expect(asked).toContain("/api/health");
    expect(asked.filter((url) => url.startsWith("/content/"))).toEqual([]);
    expect(readVisit()).toMatchObject({ zone: "library", level: "grounded-citation" });
  });

  it("keeps the way back and the theme button in place while the bench arrives", async () => {
    const { element, at } = await page("library", "grounded-citation");
    const container = document.createElement("div");
    container.innerHTML = await buildHtml(element, at);
    const names = (root: HTMLElement) =>
      [...root.querySelectorAll("header a, header button")].map((el) => el.textContent);
    const { container: live } = await hydratePage(element, at);
    expect(names(live)).toEqual(names(container));
    expect(live.querySelector("main")?.className).toBe(container.querySelector("main")?.className);
  });

  it("leaves a story opened before the app was up open, and the focus where it was", async () => {
    const { element, at } = await page("library", "grounded-citation");
    const { container } = await hydratePage(element, at, {
      before: (html) => {
        html.querySelector("[data-scene] details")?.setAttribute("open", "");
        html.querySelector<HTMLElement>("a[data-warmup]")?.focus();
      },
    });
    expect(container.querySelector("#wb-bench-title")).not.toBeNull();
    expect(container.querySelector("[data-scene] details")?.hasAttribute("open")).toBe(true);
    expect(document.activeElement).toBe(container.querySelector("a[data-warmup]"));
  });

  it("keeps the first step's row from the HTML on, and fills it once the bench is here", async () => {
    const { element, at } = await page("library", "grounded-citation");
    let row: Element | null = null;
    const { html, container } = await hydratePage(element, at, {
      before: (built) => {
        row = built.querySelector("[data-first-step-row]");
        // Room for the button, so that nothing below it moves when it comes.
        expect(row?.children).toHaveLength(1);
      },
    });
    expect(html).not.toContain("Xem máy đang sai ở đâu");
    expect(container.querySelector("[data-first-step-row]")).toBe(row);
    expect([...((row as Element | null)?.children ?? [])]).toEqual([
      container.querySelector('[data-first-step="ready"]'),
    ]);
  });

  it("stamps the scene of a level this browser holds a star for", async () => {
    recordStars("library", "grounded-citation", 1);
    const { element, at } = await page("library", "grounded-citation");
    const { html, container } = await hydratePage(element, at);
    expect(html).not.toContain("data-scene-won");
    expect(container.querySelector("[data-scene-won]")).not.toBeNull();
  });

  it("becomes the simulation once its chunk is here, and asks the API nothing", async () => {
    const { element, at } = await page("market", "context-packing");
    const { html, container } = await hydratePage(element, at);
    expect(html).toContain("data-ops-placeholder");
    await act(() => vi.dynamicImportSettled());
    await waitFor(() => expect(container.querySelector("[data-ops-placeholder]")).toBeNull());
    expect(within(container).getByRole("heading", { level: 1 }).textContent).toContain(
      "Đóng thùng context",
    );
    expect(asked).toEqual([]);
  });

  it("keeps the very head of its HTML until the simulation is here, and no other beside it", async () => {
    const { element, at } = await page("operations", "ops-rush-hour");
    let written: Element | null = null;
    const { container } = await hydratePage(element, at, {
      before: (html) => {
        written = html.querySelector("[data-sim-stamp]");
        html.querySelector<HTMLElement>("header a")?.focus();
      },
    });
    const stamps = () => container.querySelectorAll("[data-sim-stamp]");
    expect(stamps()).toHaveLength(1);
    expect(stamps()[0]).toBe(written);
    expect(document.activeElement).toBe(container.querySelector("header a"));
    chunk.arrive();
    await act(() => vi.dynamicImportSettled());
    await waitFor(() => expect(container.querySelector("[data-ops-placeholder]")).toBeNull());
    expect(stamps()).toHaveLength(1);
  });

  it("writes no visit on the projector", async () => {
    const { element, at } = await page("library", "grounded-citation");
    await hydratePage(element, `${at}?chieu=1`);
    expect(readVisit()).toBeNull();
  });
});
