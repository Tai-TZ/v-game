import { cleanup, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MICRO_LESSONS, microHref } from "~/features/micro/registry";
import { renderLesson } from "~/features/micro/test-render";
import { buildHtml, hydratePage, removePages, topOf } from "~/test-hydrate";
import { siteWithSleepingApi } from "~/test-site";

import PlayMicro, { clientLoader, loader, meta } from "./play-micro";

/** `/play/:zoneId/vi-mo/:lessonId` renders whichever lesson the registry finds (plan v0.7 4.5). */

afterEach(() => {
  cleanup();
  removePages();
  vi.unstubAllGlobals();
});

type LoaderData = Parameters<typeof PlayMicro>[0]["loaderData"];
const pageOf = (loaderData: LoaderData) =>
  createElement(PlayMicro, { loaderData } as unknown as Parameters<typeof PlayMicro>[0]);
const titleOf = (loaderData: LoaderData) =>
  meta({ loaderData } as unknown as Parameters<typeof meta>[0]);

const load = (zoneId: string, lessonId: string) =>
  clientLoader({ params: { zoneId, lessonId } } as Parameters<typeof clientLoader>[0]);
const build = (zoneId: string, lessonId: string) =>
  loader({ params: { zoneId, lessonId } } as unknown as Parameters<typeof loader>[0]);

describe("the micro lesson route", () => {
  it("loads each registered lesson's own page, titled by the registry", async () => {
    for (const lesson of MICRO_LESSONS) {
      const loaded = await load(lesson.zone, lesson.id);
      expect(titleOf(loaded)).toEqual([{ title: `${lesson.title} · V-Game` }]);
      renderLesson(pageOf(loaded));
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(lesson.title);
      expect(screen.getByRole("button", { name: "Kiểm tra" })).toBeDefined();
      cleanup();
    }
  });

  it("answers an unknown lesson, or a lesson under another zone, as not found", async () => {
    for (const [zone, id] of [
      ["watchtower", "khong-co"],
      ["watchtower", "ba-loai-du-lieu"],
      ["library", "thang-rui-ro-tool"],
    ] as const) {
      await expect(load(zone, id), `${zone}/${id}`).rejects.toMatchObject({
        init: { status: 404 },
      });
    }
  });
});

describe.each(MICRO_LESSONS.map((lesson) => [lesson.id, lesson] as const))(
  "the HTML the build writes for %s",
  (_id, lesson) => {
    const at = microHref(lesson);

    it("has the lesson's title and what it asks, and no control that does nothing yet", async () => {
      const opening = build(lesson.zone, lesson.id);
      expect(titleOf(opening)).toEqual([{ title: `${lesson.title} · V-Game` }]);
      const html = await buildHtml(pageOf(opening), at);
      expect(html).not.toMatch(/<!--\$[?!]-->/); // nothing left to stream in
      const shell = document.createElement("div");
      shell.innerHTML = html;
      expect(shell.querySelector("main h1")?.textContent).toBe(lesson.title);
      expect(shell.querySelector("[style]")).toBeNull(); // the CSP's style-src 'self'
      expect(shell.querySelector("main input")).toBeNull();
    });

    // React Router runs clientLoader on this page too (`hydrate`), so what is here is read once
    // by React as it is, then replaced by the lesson.
    it("is what React draws there first, and its head is the lesson's own", async () => {
      expect(clientLoader.hydrate).toBe(true);
      const asked = siteWithSleepingApi();
      const opening = pageOf(build(lesson.zone, lesson.id));
      expect((await hydratePage(opening, `${at}?chieu=1`)).complaints).toEqual([]);
      const { container, complaints } = await hydratePage(opening, at);
      expect(complaints).toEqual([]);
      const { container: page } = renderLesson(pageOf(await load(lesson.zone, lesson.id)), at);
      expect(topOf(container, 5)).toHaveLength(6);
      expect(topOf(container, 5)).toEqual(topOf(page, 5));
      expect(asked).toEqual([]);
    });
  },
);
