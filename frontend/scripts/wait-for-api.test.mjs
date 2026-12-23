import { describe, expect, it } from "vitest";

import { waitForApi } from "./wait-for-api.mjs";

const answer = (status, routing) => ({
  status,
  headers: new Headers(routing ? { "x-render-routing": routing } : {}),
});

/** A fake clock and an API that answers `replies` in turn (the last one for good). */
function world(replies) {
  let now = 0;
  const log = [];
  const waits = [];
  let wakes = 0;
  return {
    log,
    waits,
    wakes: () => wakes,
    options: {
      probe: () => Promise.resolve(replies.length > 1 ? replies.shift() : replies[0]),
      wake: () => {
        wakes += 1;
        return Promise.resolve("direct 200");
      },
      sleep: (ms) => {
        waits.push(ms);
        now += ms;
        return Promise.resolve();
      },
      now: () => now,
      log: (line) => log.push(line),
      deadlineMs: 360_000,
    },
  };
}

describe("waitForApi", () => {
  it("does not wake an API that answers", async () => {
    const w = world([answer(200)]);
    expect((await waitForApi(w.options)).status).toBe(200);
    expect([w.wakes(), w.waits.length]).toEqual([0, 0]);
  });

  it("wakes a sleeping API directly, waits longer each time, and logs who refused", async () => {
    const w = world([
      answer(429, "hibernate-rate-limited"),
      answer(429, "hibernate-rate-limited"),
      answer(200),
    ]);
    expect((await waitForApi(w.options)).status).toBe(200);
    expect(w.wakes()).toBe(2);
    expect(w.waits[1]).toBeGreaterThan(w.waits[0]);
    // Retrying a refused wake sooner than this kept other sites' 429 alive.
    expect(w.waits[0]).toBeGreaterThanOrEqual(20_000);
    expect(w.log[0]).toContain("429");
    expect(w.log[0]).toContain("hibernate-rate-limited");
    expect(w.log[0]).toContain("direct 200");
  });

  it("stops at the deadline with the last answer", async () => {
    const w = world([answer(429)]);
    expect((await waitForApi(w.options)).status).toBe(429);
    const total = w.waits.reduce((sum, ms) => sum + ms, 0);
    expect(total).toBeLessThanOrEqual(360_000);
    expect(w.waits.length).toBeLessThan(12);
  });
});
