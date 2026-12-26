import * as v from "valibot";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { LevelPageData } from "~/features/workbench/api";
import { starterBench } from "~/features/workbench/bench";
import { testEnv } from "~/features/workbench/test-fixtures";

import { ZoneListResponseSchema, ZoneSchema } from "~/features/zones/schema";
import { readContent } from "~/lib/content.server";
import { WAKE_EVERY_MS } from "~/lib/wake";
import { siteWithSleepingApi } from "~/test-site";

import { clientLoader, loader, meta } from "./play-level";

afterEach(() => vi.unstubAllGlobals());

/** The tab's title for each thing `/play/:zoneId/:levelId` can show. */
const titleOf = (loaderData: LevelPageData) => {
  const tags = meta({ loaderData } as Parameters<typeof meta>[0]);
  return tags.find((tag): tag is { title: string } => "title" in tag)?.title;
};

describe("the level page's tab title", () => {
  it("is the level's own for a level that is ready", () => {
    const env = testEnv("grounded-citation");
    const starter = starterBench(env);
    if (!starter) throw new Error("L1 starter is not drawable");
    expect(titleOf({ kind: "ready", zoneId: "library", env, starter })).toBe(
      `${env.level.title} · V-Game`,
    );
  });

  it("is the level's own for a level that is still coming, not the generic one", () => {
    expect(
      titleOf({
        kind: "coming-soon",
        zoneId: "watchtower",
        level: { id: "poisoned-documents", title: "Tài liệu nhiễm độc", brief: "Sắp mở." },
      }),
    ).toBe("Tài liệu nhiễm độc · V-Game");
  });

  it("is the level's own for a simulation level", () => {
    expect(
      titleOf({
        kind: "simulation",
        level: {
          id: "ops-rush-hour",
          zoneId: "operations",
          title: "Giờ cao điểm",
          brief: "",
          concepts: [],
        },
      }),
    ).toBe("Giờ cao điểm · V-Game");
  });

  it("stays generic when there is no level to name", () => {
    expect(titleOf({ kind: "not-found", zoneId: "library" })).toBe("Màn chơi · V-Game");
    expect(titleOf({ kind: "error", zoneId: null })).toBe("Màn chơi · V-Game");
  });
});

describe("the level route's loader", () => {
  const load = (zoneId: string, levelId: string) =>
    clientLoader({ params: { zoneId, levelId } } as unknown as Parameters<typeof clientLoader>[0]);

  it("opens a known simulation without asking the API, so a sleeping API cannot hold it", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("API asleep"));
    expect(await load("operations", "ops-rush-hour")).toEqual({
      kind: "simulation",
      level: {
        id: "ops-rush-hour",
        zoneId: "operations",
        title: "Giờ cao điểm",
        brief: expect.stringContaining("19:00, đêm mở đăng ký học phần") as unknown,
        concepts: ["Rate limit", "Thử lại có giãn cách", "Model dự phòng", "P95/P99 và SLO"],
      },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("opens the Library's intake level without the API too, in its own zone only", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("API asleep"));
    expect(await load("library", "library-intake")).toMatchObject({
      kind: "simulation",
      level: { id: "library-intake", zoneId: "library", title: "Cổng nạp liệu" },
    });
    expect(fetch).not.toHaveBeenCalled();
    expect((await load("operations", "library-intake")).kind).toBe("error");
  });

  it("wakes the API for a level that will run on it, without waiting for the answer", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + WAKE_EVERY_MS }); // past the last call
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((url) =>
        url === "/api/health"
          ? new Promise(() => undefined)
          : Promise.resolve(new Response("", { status: 404 })),
      );
    expect((await load("library", "grounded-citation")).kind).toBe("not-found");
    expect(fetch.mock.calls.map(([url]) => url)).toContain("/api/health");
    vi.useRealTimers();
  });

  it("fetches every other level, a simulation it does not know included", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("API asleep"));
    expect((await load("library", "grounded-citation")).kind).toBe("error");
    expect((await load("library", "ops-rush-hour")).kind).toBe("error");
    expect(fetch).toHaveBeenCalled();
  });
});

describe("the level route's page at build time", () => {
  const args = (zoneId: string, levelId: string) =>
    ({ params: { zoneId, levelId } }) as unknown as Parameters<typeof loader>[0];

  // Both hand the page the same data, so a page opened by its address and one reached by a link
  // are the same page.
  it("carries what the browser would have loaded, for every level there is", async () => {
    siteWithSleepingApi();
    const kinds = new Set<string>();
    const { zones } = await readContent("/zones", ZoneListResponseSchema);
    for (const { id } of zones) {
      const { levels } = await readContent(`/zones/${id}`, v.pick(ZoneSchema, ["levels"]));
      for (const level of levels) {
        const built = await loader(args(id, level.id));
        expect(built, level.id).toEqual(
          await clientLoader(args(id, level.id) as unknown as Parameters<typeof clientLoader>[0]),
        );
        kinds.add(built.kind);
      }
    }
    expect([...kinds].toSorted()).toEqual(["coming-soon", "ready", "simulation"]);
  });

  it("stops the build rather than write a page that says it failed", async () => {
    await expect(loader(args("library", "khong-co"))).rejects.toThrow("/play/library/khong-co");
    await expect(loader(args("market", "chunk-tuning"))).rejects.toThrow("not-found");
  });
});
