import { readFileSync } from "node:fs";
import path from "node:path";

import { createElement } from "react";
import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { saveMicro } from "~/features/micro/lastResult";
import { recordStars } from "~/features/progress/progress";
import { recordVisit } from "~/features/progress/visit";
import { ZoneContentSchema } from "~/features/zones/schema";
import { WAKE_EVERY_MS } from "~/lib/wake";
import { buildHtml, hydratePage, removePages, topOf } from "~/test-hydrate";
import { siteWithSleepingApi } from "~/test-site";

import PlayZone, { clientLoader, loader, meta } from "./play-zone";

/** The one source of zone content (CLAUDE.md), so a new zone is checked with no line added. */
const { zones } = v.parse(
  ZoneContentSchema,
  JSON.parse(
    readFileSync(
      path.resolve(process.cwd(), "../backend/src/vgame/content/data/zones.json"),
      "utf8",
    ),
  ),
);
const ids = zones.map((zone) => [zone.id, zone] as const);

type LoaderData = Awaited<ReturnType<typeof loader>>;
const build = (zoneId: string) =>
  loader({ params: { zoneId } } as unknown as Parameters<typeof loader>[0]);
const pageOf = (loaderData: LoaderData) =>
  createElement(PlayZone, { loaderData } as unknown as Parameters<typeof PlayZone>[0]);

let asked: string[];
let now = Date.now();
beforeEach(() => {
  window.localStorage.clear();
  asked = siteWithSleepingApi();
  // The wake-up call goes out once per WAKE_EVERY_MS: due again in every test.
  now += WAKE_EVERY_MS;
  vi.useFakeTimers({ toFake: ["Date"], now });
});
afterEach(() => {
  removePages();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a zone's page at build time", () => {
  it.each(ids)("carries what the browser would have loaded: %s", async (id, zone) => {
    const built = await build(id);
    expect(built).toEqual({ kind: zone.status === "open" ? "open" : "locked", zone });
    expect(built).toEqual(
      await clientLoader({ params: { zoneId: id } } as unknown as Parameters<
        typeof clientLoader
      >[0]),
    );
    const title = meta({ loaderData: built } as unknown as Parameters<typeof meta>[0]);
    expect(title).toEqual([{ title: `${zone.name} · V-Game` }]);
  });

  it("stops the build rather than write a page for a zone that is not there", async () => {
    await expect(build("khong-co")).rejects.toThrow("khong-co");
  });

  it.each(ids)("names %s and says what it is about", async (id, zone) => {
    const html = await buildHtml(pageOf(await build(id)), `/play/${id}`);
    // A page left waiting for a chunk would be streamed: inline scripts, and nothing without them.
    expect(html).not.toMatch(/<!--\$[?!]-->/);
    const shell = document.createElement("div");
    shell.innerHTML = html;
    expect(shell.querySelector("main h1")?.textContent).toBe(zone.name);
    expect(shell.querySelector("main")?.textContent).toContain(zone.summary);
    expect(shell.querySelector("[style]")).toBeNull(); // the CSP's style-src 'self'
  });
});

describe("a zone's page once React has taken it over", () => {
  // Someone who has played: what the page shows of it is not in the HTML.
  beforeEach(() => {
    recordStars("library", "grounded-citation", 2);
    recordVisit("library", "grounded-citation");
    saveMicro("ba-loai-du-lieu", 8, 9);
  });

  it.each(ids)("starts from the HTML as it is: %s", async (id) => {
    const element = pageOf(await build(id));
    expect((await hydratePage(element, `/play/${id}`)).complaints).toEqual([]);
    expect((await hydratePage(element, `/play/${id}?chieu=1`)).complaints).toEqual([]);
  });

  // The head is written twice, here and in ZonePage: any difference would make the page jump.
  it.each(ids)("keeps the head where it was: %s", async (id, zone) => {
    const { html, container } = await hydratePage(pageOf(await build(id)), `/play/${id}`);
    const shell = document.createElement("div");
    shell.innerHTML = html;
    const parts = zone.concepts.length > 0 ? 5 : 3; // the topic chips, and the place of their cards
    expect(topOf(container, parts)).toHaveLength(parts + 1);
    expect(topOf(container, parts)).toEqual(topOf(shell, parts));
  });

  it("shows the levels and what this browser kept, and loads nothing but the API's wake-up", async () => {
    const { container } = await hydratePage(pageOf(await build("library")), "/play/library");
    expect(container.querySelectorAll("[data-level]")).toHaveLength(
      zones.find((zone) => zone.id === "library")?.levels.length ?? 0,
    );
    expect(container.querySelector("[data-last-visited]")).not.toBeNull();
    expect(container.querySelector("[data-warmup-done]")).not.toBeNull();
    expect(asked).toEqual(["/api/health"]);
  });
});
