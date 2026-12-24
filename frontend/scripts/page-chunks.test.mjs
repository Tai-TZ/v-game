import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { LAZY_TABLES, lazyPages, withPreloads } from "./page-chunks.mjs";

describe("the module that draws a page", () => {
  it("is read from the table the route opens it with", () => {
    const table = `const CHUNKS = {
      "context-packing": () => import("~/features/context-packing/PackingPage"),
      "ops-rush-hour": () =>
        import("./OpsLevelPage").then((m) => m.OpsLevelPage),
    };`;
    expect(lazyPages("app/routes/play-level.tsx", table)).toEqual({
      "context-packing": "app/features/context-packing/PackingPage.tsx",
      "ops-rush-hour": "app/routes/OpsLevelPage.tsx",
    });
  });

  it("is not guessed: a lazy page without its id beside it stops the build", () => {
    const table = `const CHUNKS = { "a-b": () => import("./A"), other: load(() => import("./B")) };`;
    expect(() => lazyPages("app/routes/x.tsx", table)).toThrow(/app\/routes\/x\.tsx/);
    expect(() => lazyPages("app/routes/x.tsx", "")).toThrow(/app\/routes\/x\.tsx/);
  });

  it.each(LAZY_TABLES)("is there for every page of %s as it is today", (file) => {
    const pages = lazyPages(file, readFileSync(file, "utf8"));
    expect(Object.keys(pages).length).toBeGreaterThan(2);
    for (const module of Object.values(pages)) {
      expect(readFileSync(module, "utf8")).toMatch(/^export /m);
    }
  });
});

describe("a page's HTML", () => {
  const manifest = {
    "app/x/XPage.tsx": { file: "assets/XPage-1.js", imports: ["_shared.js", "_here.js"] },
    "_shared.js": { file: "assets/shared-2.js", imports: ["_deep.js", "app/x/XPage.tsx"] },
    "_deep.js": { file: "assets/deep-3.js" },
    "_here.js": { file: "assets/here-4.js" },
  };
  const html =
    '<head><link rel="modulepreload" href="/assets/here-4.js"/></head><body><p>x</p></body>';
  const named = (page) =>
    Array.from(page.matchAll(/<link rel="modulepreload"([^>]*)>/g), (match) => match[1]);

  it("names the page's chunk and all it stands on, after what the app itself starts with", () => {
    const page = withPreloads(html, manifest, "app/x/XPage.tsx");
    expect(named(page)).toEqual([
      ' href="/assets/here-4.js"/',
      ' href="/assets/XPage-1.js" fetchpriority="low"/',
      ' href="/assets/shared-2.js" fetchpriority="low"/',
      ' href="/assets/deep-3.js" fetchpriority="low"/',
    ]);
    // Nothing else of the page moves: its inline scripts keep their hashes.
    expect(page.replace(/<link rel="modulepreload"[^>]*fetchpriority="low"\/>/g, "")).toBe(html);
    expect(page.indexOf("deep-3")).toBeLessThan(page.indexOf("</head>"));
  });

  it("is refused when the build has no such chunk, or the page no head", () => {
    expect(() => withPreloads(html, manifest, "app/x/Gone.tsx")).toThrow(/app\/x\/Gone\.tsx/);
    expect(() => withPreloads("<p>x</p>", manifest, "app/x/XPage.tsx")).toThrow(/head/);
  });
});
