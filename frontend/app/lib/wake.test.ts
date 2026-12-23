import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://api.example";

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules(); // wake.ts remembers when it last called
  vi.stubEnv("VITE_API_WAKE_ORIGIN", ORIGIN);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Every URL fetched, in order; `status` is what the proxied path answers. */
function stubFetch(status: number) {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      urls.push(url);
      return url.startsWith(ORIGIN)
        ? Promise.reject(new TypeError("blocked by CORP"))
        : Promise.resolve(new Response("{}", { status }));
    }),
  );
  return urls;
}

describe("wakeApi", () => {
  it("goes through the site's own /api, and nowhere else while that works", async () => {
    const { wakeApi } = await import("./wake");
    const urls = stubFetch(200);
    await wakeApi();
    expect(urls).toEqual(["/api/health"]);
  });

  it("calls the API's own origin once the proxied call is refused with a 429", async () => {
    const { wakeApi } = await import("./wake");
    const urls = stubFetch(429);
    await wakeApi();
    expect(urls).toEqual(["/api/health", `${ORIGIN}/api/health`]);
  });

  it("stays on the site when the build names no wake origin", async () => {
    vi.stubEnv("VITE_API_WAKE_ORIGIN", "");
    const { wakeApi } = await import("./wake");
    const urls = stubFetch(429);
    await wakeApi();
    expect(urls).toEqual(["/api/health"]);
  });

  it("calls once however many pages open, then again after a while", async () => {
    const { WAKE_EVERY_MS, wakeApi } = await import("./wake");
    const urls = stubFetch(200);
    await wakeApi();
    vi.advanceTimersByTime(WAKE_EVERY_MS - 1);
    await wakeApi();
    expect(urls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    await wakeApi();
    expect(urls).toHaveLength(2);
  });
});
