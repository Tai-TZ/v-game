import { readFileSync } from "node:fs";
import path from "node:path";

import { matchRoutes } from "react-router";
import { describe, expect, it } from "vitest";

import { prerenderPaths } from "./prerender";
import routes from "./routes";

/** The one source of zone content (CLAUDE.md), read on its own: not the files the list reads. */
const { zones } = JSON.parse(
  readFileSync(path.resolve(process.cwd(), "../backend/src/vgame/content/data/zones.json"), "utf8"),
) as { zones: { id: string; levels: { id: string }[] }[] };

describe("the pages the build writes", () => {
  it("are the fixed ones, and every zone, level and warm-up there is", async () => {
    expect((await prerenderPaths()).toSorted()).toEqual(
      [
        "/",
        "/play",
        "/play/so-on",
        "/play/tu-dien",
        ...zones.map((zone) => `/play/${zone.id}`),
        ...zones.flatMap((zone) => zone.levels.map((level) => `/play/${zone.id}/${level.id}`)),
        "/play/library/vi-mo/ba-loai-du-lieu",
        "/play/library/vi-mo/tu-tay-tron-rrf",
        "/play/watchtower/vi-mo/thang-rui-ro-tool",
      ].toSorted(),
    );
  });

  it("each have a route of their own, never the not-found page", async () => {
    const table = routes.map(({ path, index, file }) =>
      index ? { index, id: file } : { path: path ?? "", id: file },
    );
    for (const page of await prerenderPaths()) {
      expect(matchRoutes(table, page)?.at(-1)?.route.id, page).not.toBe("routes/not-found.tsx");
    }
  });
});
