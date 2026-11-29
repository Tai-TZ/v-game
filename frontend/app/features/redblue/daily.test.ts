import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { dailyNight } from "./daily";

const at = (iso: string) => new Date(iso).getTime();
/** Days since the epoch of 2026-11-29 (UTC): 20786, which is 2 mod 3. */
const DAY = 20_786;

// A browser in Hà Nội (UTC+7), whatever the machine running the tests is set to: a day counted on
// the local clock would turn over at 17:00 UTC here.
const zone = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Asia/Ho_Chi_Minh";
});
afterAll(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

describe("today's night", () => {
  it("is the same night all day long", () => {
    const morning = dailyNight(3, at("2026-11-29T00:00:00.000Z"));
    expect(morning).toBe((DAY % 3) + 1);
    expect(dailyNight(3, at("2026-11-29T12:34:56.000Z"))).toBe(morning);
    expect(dailyNight(3, at("2026-11-29T23:59:59.999Z"))).toBe(morning);
  });

  it("moves on to the next night on the next UTC day, and wraps after the last", () => {
    expect(dailyNight(3, at("2026-11-28T12:00:00.000Z"))).toBe(2);
    expect(dailyNight(3, at("2026-11-29T12:00:00.000Z"))).toBe(3);
    expect(dailyNight(3, at("2026-11-30T12:00:00.000Z"))).toBe(1);
    expect(dailyNight(3, at("2026-12-01T12:00:00.000Z"))).toBe(2);
    expect(dailyNight(5, at("2026-11-29T12:00:00.000Z"))).toBe((DAY % 5) + 1);
  });

  it("turns over at midnight UTC: one millisecond either side", () => {
    expect(dailyNight(3, at("2026-11-29T23:59:59.999Z"))).toBe(3);
    expect(dailyNight(3, at("2026-11-30T00:00:00.000Z"))).toBe(1);
  });

  it("goes by UTC, not the clock of a browser east of it", () => {
    // The zone is in force: 17:00 UTC is already the next day on this clock.
    expect(new Date(at("2026-11-29T17:00:00.000Z")).getDate()).toBe(30);
    // 17:00 UTC and later is the next morning in Hà Nội: still the UTC day's night.
    expect(dailyNight(3, at("2026-11-29T17:00:00.000Z"))).toBe(3);
    expect(dailyNight(3, at("2026-11-29T16:59:59.000Z"))).toBe(3);
  });

  it("is always a night that exists", () => {
    for (let day = 0; day < 40; day += 1) {
      const n = dailyNight(4, day * 86_400_000 + 1);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(4);
    }
    expect(dailyNight(1, at("2026-11-29T12:00:00.000Z"))).toBe(1);
    expect(dailyNight(0, at("2026-11-29T12:00:00.000Z"))).toBe(1);
    expect(dailyNight(3, -1)).toBe(3);
  });
});
