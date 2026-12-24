import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { builtPages } from "./built-pages.mjs";

let dir;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "built-pages-"));
});
afterEach(() => rm(dir, { recursive: true }));

describe("the pages of a build", () => {
  it("are its index.html files, by the address each one answers", async () => {
    const files = ["index.html", "play/index.html", "play/library/index.html"];
    for (const file of [...files, "__spa-fallback.html", "content/zones.json"]) {
      await mkdir(path.join(dir, path.dirname(file)), { recursive: true });
      await writeFile(path.join(dir, file), "");
    }
    expect(await builtPages(dir)).toEqual([
      ["/", "index.html"],
      ["/play", "play/index.html"],
      ["/play/library", "play/library/index.html"],
    ]);
  });
});
