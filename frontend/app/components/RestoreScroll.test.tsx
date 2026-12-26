import { act, cleanup, render, waitFor } from "@testing-library/react";
import { createElement, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { siteWithSleepingApi } from "~/test-site";

/** Where React Router keeps how far down each history entry was left. */
const POSITIONS = "react-router-scroll-positions";
const keep = (positions: Record<string, number>) =>
  sessionStorage.setItem(POSITIONS, JSON.stringify(positions));

/** Every place the window was sent to, with what was on the page then. */
let sent: { to: unknown; page: string }[];
beforeEach(() => {
  // Each test is a document of its own: the modules start again.
  vi.resetModules();
  sent = [];
  vi.spyOn(window, "scrollTo").mockImplementation((_x: number, y: number) => {
    sent.push({ to: y, page: document.body.innerHTML });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, "");
});
const places = () => sent.map(({ to }) => to);

describe("RestoreScroll", () => {
  /** A document opened on the entry `key` of `url`, and a page at every other address. */
  async function open(url: string, key = "default", after?: ReactNode) {
    if (key !== "default") window.history.replaceState({ key }, "");
    const { RestoreScroll } = await import("./RestoreScroll");
    const { pathname, hash } = new URL(url, "http://v-game.invalid");
    const page = (
      <>
        <h2 id="bang-cau">Bảng câu</h2>
        <RestoreScroll />
        {after}
      </>
    );
    const router = createMemoryRouter([{ path: "*", element: page }], {
      initialEntries: [{ pathname, hash, key }],
    });
    render(<RouterProvider router={router} />);
    return router;
  }

  it("puts a page the build wrote back where it was left", async () => {
    keep({ k1: 1840, k2: 7 });
    await open("/play/library", "k1");
    expect(places()).toEqual([1840]);
  });

  it("does so for a page of the fallback too, whose entry has no key of its own", async () => {
    keep({ "/play/library": 640 });
    await open("/play/library");
    expect(places()).toEqual([640]);
  });

  it("does it once: from then on every place is React Router's to keep", async () => {
    keep({ k1: 1840 });
    const router = await open("/play/library", "k1");
    await act(() => router.navigate("/play"));
    await act(() => router.navigate(-1));
    expect(places()).toEqual([1840]);
  });

  it("has the last word over React Router, which noted the place on the page while it was short", async () => {
    keep({ k1: 1840 });
    // Where a loader runs again as the app starts (a warm-up): its effect comes after the page's.
    function PutBackByTheRouter() {
      useLayoutEffect(() => window.scrollTo(0, 431), []);
      return null;
    }
    await open("/play/library", "k1", <PutBackByTheRouter />);
    expect(places().at(-1)).toBe(1840);
  });

  it("goes to the part the address names when no place was kept", async () => {
    const shown = vi.fn();
    Element.prototype.scrollIntoView = shown;
    await open("/play/library/grounded-citation#bang-cau");
    expect(shown.mock.contexts).toEqual([document.getElementById("bang-cau")]);
    expect(places()).toEqual([]);
  });

  it("leaves a first visit at the top, whatever is in the storage", async () => {
    for (const kept of [null, "{broken", "null", '{"k1":"1840"}']) {
      vi.resetModules();
      if (kept === null) sessionStorage.clear();
      else sessionStorage.setItem(POSITIONS, kept);
      await open("/play/library", "k1");
      cleanup();
    }
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("no storage");
    });
    vi.resetModules();
    await open("/play/library", "k1");
    expect(places()).toEqual([]);
  });
});

// Each page the build writes with only its head: too short to hold the place until the rest is here.
describe("a page that is reloaded is back where it was left, once it is whole", () => {
  const PAGES: [string, string, string, () => Promise<ReactNode>][] = [
    ["a zone", "/play/library", "data-level=", () => zone("library")],
    [
      "a bench",
      "/play/library/grounded-citation",
      "wb-bench-title",
      () => level("library", "grounded-citation"),
    ],
    [
      "a simulation",
      "/play/market/context-packing",
      "data-sim-page",
      () => level("market", "context-packing"),
    ],
    ["a warm-up", "/play/watchtower/vi-mo/thang-rui-ro-tool", "Kiểm tra</button>", warmup],
    ["the notebook", "/play/so-on", "data-notebook-empty", notebook],
  ];

  async function zone(zoneId: string) {
    const { default: Page, loader } = await import("~/routes/play-zone");
    const loaderData = await loader({ params: { zoneId } } as unknown as Parameters<
      typeof loader
    >[0]);
    return createElement(Page, { loaderData } as unknown as Parameters<typeof Page>[0]);
  }
  async function level(zoneId: string, levelId: string) {
    const { default: Page, loader } = await import("~/routes/play-level");
    const args = { params: { zoneId, levelId } } as unknown as Parameters<typeof loader>[0];
    const loaderData = await loader(args);
    return createElement(Page, { loaderData } as unknown as Parameters<typeof Page>[0]);
  }
  /** Opens on what the build wrote, then on the lesson: React Router runs clientLoader here too. */
  async function warmup() {
    const { default: Page, loader, clientLoader } = await import("~/routes/play-micro");
    const params = { zoneId: "watchtower", lessonId: "thang-rui-ro-tool" };
    const args = { params } as unknown as Parameters<typeof loader>[0] &
      Parameters<typeof clientLoader>[0];
    type Props = Parameters<typeof Page>[0];
    function Warmup() {
      const [loaderData, setLoaderData] = useState<Props["loaderData"]>(() => loader(args));
      useEffect(() => void clientLoader(args).then(setLoaderData), []);
      return createElement(Page, { loaderData } as unknown as Props);
    }
    return <Warmup />;
  }
  async function notebook() {
    const { default: Page, loader } = await import("~/routes/play-notebook");
    const loaderData = await loader();
    return createElement(Page, { loaderData } as unknown as Parameters<typeof Page>[0]);
  }

  it.each(PAGES)("%s", async (_kind, at, whole, load) => {
    siteWithSleepingApi();
    keep({ [at]: 1840 });
    const page = await load();
    const { hydratePage, removePages } = await import("~/test-hydrate");
    const { html } = await hydratePage(page, at);
    expect(html).not.toContain(whole);
    await waitFor(() => expect(document.body.innerHTML).toContain(whole));
    expect(places()).toEqual([1840]);
    expect(sent[0]?.page).toContain(whole);
    removePages();
  });

  it("on a bench, whose machine is by then where it stays: above the bench, not in it", async () => {
    siteWithSleepingApi();
    const at = "/play/library/grounded-citation";
    keep({ [at]: 1840 });
    const { hydratePage, removePages } = await import("~/test-hydrate");
    await hydratePage(await level("library", "grounded-citation"), at);
    const then = document.createElement("div");
    then.innerHTML = sent[0]?.page ?? "";
    expect(then.querySelectorAll("[data-machine-figure]")).toHaveLength(1);
    expect(
      then.querySelector("section[aria-labelledby='wb-bench-title'] [data-machine-figure]"),
    ).toBeNull();
    removePages();
  });
});
