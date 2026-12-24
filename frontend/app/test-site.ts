// Test-only helper (vitest): the site as deployed. Never imported by app code.
import { readFileSync } from "node:fs";
import path from "node:path";

import { vi } from "vitest";

/**
 * Answers `fetch` with the site's committed files, and never answers the API, which sleeps.
 * Returns every path asked, in order. Undo with `vi.unstubAllGlobals()`.
 */
export function siteWithSleepingApi(): string[] {
  const asked: string[] = [];
  vi.stubGlobal("fetch", (url: string) => {
    asked.push(url);
    if (!url.startsWith("/content/")) return new Promise<Response>(() => undefined);
    try {
      const file = readFileSync(path.resolve(process.cwd(), "public", ...url.split("/")), "utf8");
      return Promise.resolve(new Response(file));
    } catch {
      return Promise.resolve(new Response("", { status: 404 }));
    }
  });
  return asked;
}
