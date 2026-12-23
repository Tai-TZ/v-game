import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "./api";
import { untilAwake, useWakeRetry, WAKE_DELAYS_MS, wakeApi } from "./wake";

const ORIGIN = "https://api.example";
const asleep = () => new ApiError("ngủ", 429);
const reply = (status: number) => new Response("{}", { status });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("VITE_API_WAKE_ORIGIN", ORIGIN);
});
afterEach(() => {
  cleanup();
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
        : Promise.resolve(reply(status));
    }),
  );
  return urls;
}

describe("wakeApi", () => {
  it("goes through the site's own /api, and nowhere else while that works", async () => {
    const urls = stubFetch(200);
    await wakeApi();
    expect(urls).toEqual(["/api/health"]);
  });

  it("calls the API's own origin once the proxied call is refused with a 429", async () => {
    const urls = stubFetch(429);
    await wakeApi();
    expect(urls).toEqual(["/api/health", `${ORIGIN}/api/health`]);
  });

  it("stays on the site when the build names no wake origin", async () => {
    vi.stubEnv("VITE_API_WAKE_ORIGIN", "");
    const urls = stubFetch(429);
    await wakeApi();
    expect(urls).toEqual(["/api/health"]);
  });
});

describe("untilAwake", () => {
  it("wakes the API directly and tries again until it answers", async () => {
    const urls = stubFetch(200);
    const load = vi.fn().mockRejectedValueOnce(asleep()).mockRejectedValueOnce(asleep());
    load.mockResolvedValue("zones");
    const result = untilAwake(load);
    await vi.advanceTimersByTimeAsync(WAKE_DELAYS_MS[0] - 1);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1 + WAKE_DELAYS_MS[1]);
    expect(await result).toBe("zones");
    expect(urls).toEqual([`${ORIGIN}/api/health`, `${ORIGIN}/api/health`]);
  });

  it("does not retry any other failure", async () => {
    stubFetch(200);
    const load = vi.fn().mockRejectedValue(new ApiError("hỏng", 500));
    await expect(untilAwake(load)).rejects.toMatchObject({ status: 500 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("gives up with the 429 when the schedule runs out", async () => {
    stubFetch(200);
    const load = vi.fn().mockRejectedValue(asleep());
    const result = untilAwake(load).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(WAKE_DELAYS_MS.reduce((sum, ms) => sum + ms, 0));
    expect(await result).toMatchObject({ status: 429 });
    expect(load).toHaveBeenCalledTimes(WAKE_DELAYS_MS.length + 1);
  });
});

describe("useWakeRetry", () => {
  function Probe({ data, onRetry }: { data: { asleep?: boolean }; onRetry: () => void }) {
    return <p>{useWakeRetry(data, onRetry) ? "waking" : "stopped"}</p>;
  }

  it("retries once per answer, on a growing schedule, then stops", async () => {
    stubFetch(200);
    const onRetry = vi.fn();
    const view = render(<Probe data={{ asleep: true }} onRetry={onRetry} />);
    for (const [index, ms] of WAKE_DELAYS_MS.entries()) {
      expect(view.container.textContent).toBe("waking");
      await act(() => vi.advanceTimersByTimeAsync(ms));
      expect(onRetry).toHaveBeenCalledTimes(index + 1);
      // No answer yet: the retry still out is not joined by a second one.
      await act(() => vi.advanceTimersByTimeAsync(120_000));
      expect(onRetry).toHaveBeenCalledTimes(index + 1);
      view.rerender(<Probe data={{ asleep: true }} onRetry={onRetry} />);
    }
    expect(view.container.textContent).toBe("stopped");
  });

  it("leaves an ordinary error alone", async () => {
    const urls = stubFetch(200);
    const onRetry = vi.fn();
    const view = render(<Probe data={{}} onRetry={onRetry} />);
    await act(() => vi.advanceTimersByTimeAsync(300_000));
    expect([view.container.textContent, onRetry.mock.calls.length, urls.length]).toEqual([
      "stopped",
      0,
      0,
    ]);
  });
});
