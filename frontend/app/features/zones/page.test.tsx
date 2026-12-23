import { readFileSync } from "node:fs";
import path from "node:path";

import * as v from "valibot";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loadLevelPage } from "~/features/workbench/api";

import { loadZoneList } from "./api";
import { loadZonePage } from "./page";
import { ZoneContentSchema } from "./schema";

const read = (...parts: string[]) => readFileSync(path.resolve(process.cwd(), ...parts), "utf8");

const { zones } = v.parse(
  ZoneContentSchema,
  JSON.parse(read("..", "backend", "src", "vgame", "content", "data", "zones.json")),
);

afterEach(() => vi.unstubAllGlobals());

/** The site as deployed: its committed files, and an API that never answers. Returns the API paths
 * asked. */
function siteWithSleepingApi() {
  const asked: string[] = [];
  vi.stubGlobal("fetch", (url: string) => {
    if (!url.startsWith("/content/")) {
      asked.push(url);
      return new Promise<Response>(() => undefined);
    }
    try {
      return Promise.resolve(new Response(read("public", ...url.split("/")), { status: 200 }));
    } catch {
      return Promise.resolve(new Response("", { status: 404 }));
    }
  });
  return asked;
}

describe("the site's own content while the API sleeps", () => {
  it("lists every zone for the hub", async () => {
    const asked = siteWithSleepingApi();
    const list = await loadZoneList();
    if (!list.ok) throw new Error("the list failed");
    expect(list.zones.map((zone) => [zone.id, zone.status, zone.level_count])).toEqual(
      zones.map((zone) => [zone.id, zone.status, zone.levels.length]),
    );
    expect(asked).toEqual([]);
  });

  it.each(zones.map((zone) => [zone.id, zone] as const))("shows zone %s", async (id, zone) => {
    const asked = siteWithSleepingApi();
    expect(await loadZonePage(id)).toEqual({
      kind: zone.status === "open" ? "open" : "locked",
      zone,
    });
    expect(asked).toEqual([]);
  });

  it.each(
    zones
      .filter((zone) => zone.status === "open")
      .flatMap((zone) => zone.levels.map((level) => [zone.id, level.id, level] as const)),
  )("opens %s/%s", async (zoneId, levelId, level) => {
    const asked = siteWithSleepingApi();
    const page = await loadLevelPage(zoneId, levelId);
    const kind =
      level.status !== "open"
        ? "coming-soon"
        : level.kind === "simulation"
          ? "simulation"
          : "ready";
    expect(page.kind).toBe(kind);
    expect(asked).toEqual([]);
  });

  it("says at once that a zone or a level does not exist", async () => {
    const asked = siteWithSleepingApi();
    expect(await loadZonePage("khong-co")).toEqual({ kind: "not-found" });
    expect((await loadLevelPage("library", "khong-co")).kind).toBe("not-found");
    expect(asked).toEqual([]);
  });
});

describe("loadZonePage without the site's file", () => {
  it("reports an error when the API fails too, and never asks for a malformed id", async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetch);
    expect(await loadZonePage("watchtower")).toEqual({ kind: "error" });
    fetch.mockClear();
    expect(await loadZonePage("Khu 1")).toEqual({ kind: "not-found" });
    expect(await loadZonePage(undefined)).toEqual({ kind: "not-found" });
    expect(fetch).not.toHaveBeenCalled();
  });
});
