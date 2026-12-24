import { describe, expect, it } from "vitest";

import { buildRoutes } from "./vercel-routes.mjs";

const routes = () =>
  buildRoutes({
    apiOrigin: "https://api.example",
    security: {
      headers: { "X-A": "b" },
      csp: {
        fallback: "shell",
        pages: {
          "/": "home",
          "/play": "hub",
          "/play/library": "zone",
          "/play/library/l1": "level",
        },
      },
    },
  });
/**
 * By the route's literal `src`, not by running it as a pattern: building a RegExp from a
 * variable is what semgrep's detect-non-literal-regexp blocks, and the point here is that the
 * table contains a rule covering the path, which the literal says exactly.
 */
const cacheRuleCovering = (group) =>
  routes().find((r) => r.headers?.["Cache-Control"] && r.src.includes(group));

describe("Vercel cache rules", () => {
  it("caches the baked model data, which is 200 kB that changes only when the bake script runs", () => {
    // /models/cast.json is 119 kB and /models/props.json 84 kB; served with max-age=0 they cost
    // a revalidation round trip before the campus scene can build, on every single visit.
    expect(cacheRuleCovering("models")?.headers["Cache-Control"]).toMatch(/max-age=[1-9]/);
  });

  it("caches the recorded static runs the workbench plays while the API sleeps", () => {
    expect(cacheRuleCovering("runs")?.headers["Cache-Control"]).toMatch(/max-age=[1-9]/);
  });

  it("keeps hashed assets immutable and everything else revalidating", () => {
    expect(cacheRuleCovering("assets")?.headers["Cache-Control"]).toContain("immutable");
    // The HTML itself must not be cached hard: a deploy has to be able to change it, so no
    // cache rule may name the catch-all.
    const catchAll = routes().find((r) => r.src === "^/(.*)$" && r.headers);
    expect(catchAll?.headers["Cache-Control"]).toBeUndefined();
  });

  it("proxies the API to the configured origin and nowhere else", () => {
    const api = routes().find((r) => r.dest?.includes("/api/"));
    expect(api?.dest).toBe("https://api.example/api/$1");
  });

  it("answers 404 for a zone or level file this build does not have, never the page's HTML", () => {
    // The app takes that 404 as final (getContent), so it never waits for a sleeping API.
    const table = routes();
    const missing = table.find((r) => r.status === 404);
    expect(missing?.src).toContain("|content)");
    expect(table.indexOf(missing)).toBeGreaterThan(
      table.findIndex((r) => r.handle === "filesystem"),
    );
  });

  it("revalidates the content files, so a deploy's new level shows at once", () => {
    expect(cacheRuleCovering("content")).toBeUndefined();
  });
});

describe("Vercel's rules for the pages the build wrote", () => {
  const CSP = "Content-Security-Policy";
  /** Each path, the policy it must carry and the file it must be answered with. */
  const PATHS = [
    ["/", "home", "/index.html"],
    ["/play", "hub", "/play/index.html"],
    ["/play/", "hub", "/play/index.html"],
    ["/play/library", "zone", "/play/library/index.html"],
    ["/play/library/", "zone", "/play/library/index.html"],
    ["/play/library/l1", "level", "/play/library/l1/index.html"],
    ["/play/library/l10", "shell", "/__spa-fallback.html"],
    ["/play/library2", "shell", "/__spa-fallback.html"],
    ["/play/library/l1/x", "shell", "/__spa-fallback.html"],
    ["/khong-co", "shell", "/__spa-fallback.html"],
  ];
  const matching = (pathname) => routes().filter((r) => r.src && pathname.match(r.src));

  // Exactly one: what Vercel sends when two rules set the same header is not documented, and two
  // policies in one response would both be enforced.
  it.each(PATHS)("gives %s one policy, its own: %s", (pathname, policy) => {
    const policies = matching(pathname).flatMap((r) => r.headers?.[CSP] ?? []);
    expect(policies).toEqual([policy]);
  });

  it.each(PATHS)("answers %s (policy %s) with %s", (pathname, _policy, file) => {
    const table = routes();
    const after = table.slice(table.findIndex((r) => r.handle === "filesystem"));
    const route = after.find((r) => r.src && pathname.match(r.src));
    expect(route?.dest).toBe(file);
  });

  it("puts the other security headers on every response, and a policy on files too", () => {
    for (const pathname of ["/", "/play/library", "/khong-co", "/assets/a.js", "/api/health"]) {
      const headers = Object.assign({}, ...matching(pathname).map((r) => r.headers));
      expect(headers, pathname).toMatchObject({ "X-A": "b" });
      expect(headers["Strict-Transport-Security"], pathname).toContain("max-age=63072000");
      expect(headers[CSP], pathname).toBeDefined();
    }
  });

  it("caches none of them: a deploy has to be able to change a page", () => {
    for (const [pathname] of PATHS) {
      expect(matching(pathname).some((r) => r.headers?.["Cache-Control"])).toBe(false);
    }
  });
});
