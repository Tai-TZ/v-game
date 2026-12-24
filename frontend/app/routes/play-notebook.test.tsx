import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NOTEBOOK_COPY } from "~/features/progress/NotebookPage";
import { recordStars } from "~/features/progress/progress";
import { ZoneListResponseSchema } from "~/features/zones/schema";
import { readContent } from "~/lib/content.server";
import { buildHtml, hydratePage, removePages, topOf } from "~/test-hydrate";
import { siteWithSleepingApi } from "~/test-site";

import PlayNotebook, { clientLoader, loader } from "./play-notebook";

const at = "/play/so-on";
const load = (url: string) =>
  clientLoader({ request: new Request(new URL(url, "http://v-game.invalid")) } as Parameters<
    typeof clientLoader
  >[0]);
const pageOf = (loaderData: Awaited<ReturnType<typeof loader>>) =>
  createElement(PlayNotebook, { loaderData } as unknown as Parameters<typeof PlayNotebook>[0]);

let asked: string[];
beforeEach(() => {
  asked = siteWithSleepingApi();
});
afterEach(() => {
  removePages();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe("the notebook's page at build time", () => {
  it("carries the levels of every open zone, as the browser would have loaded them", async () => {
    const built = await loader();
    const { zones } = await readContent("/zones", ZoneListResponseSchema);
    expect(built.zones.map((zone) => zone.id)).toEqual(
      zones.filter((zone) => zone.status === "open").map((zone) => zone.id),
    );
    expect(await load(at)).toEqual(built);
  });

  it("says what the notebook is, and nothing of what it holds", async () => {
    const page = document.createElement("div");
    page.innerHTML = await buildHtml(pageOf(await loader()), at);
    expect(page.querySelector("h1")?.textContent).toBe(NOTEBOOK_COPY.title);
    expect(page.querySelector("main")?.textContent).toContain(NOTEBOOK_COPY.lead);
    expect(page.querySelector("main")?.textContent).toContain(NOTEBOOK_COPY.local);
    // The build has no record of the visitor's: "nothing to review" would be a guess.
    expect(page.querySelector("[data-notebook-empty]")).toBeNull();
    expect(page.querySelector("[style]")).toBeNull(); // the CSP's style-src 'self'
  });

  it("opens on this browser's own record, with nothing left to load", async () => {
    recordStars("library", "grounded-citation", 2);
    const { html, container, complaints } = await hydratePage(pageOf(await loader()), at);
    expect(complaints).toEqual([]);
    expect(container.querySelectorAll("[data-notebook-level]")).toHaveLength(1);
    expect(asked).toEqual([]);
    const built = document.createElement("div");
    built.innerHTML = html;
    expect(topOf(container, 3)).toEqual(topOf(built, 3)); // title, lead and the note stay put
  });

  it("shows nothing of it on the projector, at no moment", async () => {
    recordStars("library", "grounded-citation", 2);
    const read = vi.spyOn(Storage.prototype, "getItem");
    const { container, complaints } = await hydratePage(pageOf(await loader()), `${at}?chieu=1`);
    expect(complaints).toEqual([]);
    expect(container.querySelector("[data-notebook-projector]")).not.toBeNull();
    expect(container.querySelector("[data-notebook-level]")).toBeNull();
    expect(read.mock.calls.map(([key]) => key)).not.toContain("vg-progress-v1");
    read.mockRestore();
  });
});
