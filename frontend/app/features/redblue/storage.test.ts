import { afterEach, describe, expect, it, vi } from "vitest";

import {
  failsOf,
  nightSummary,
  readRedBlue,
  redBlueKey,
  saveLevers,
  saveNight,
  unlockedUpTo,
} from "./storage";

const LEVEL = "direct-injection";
const held = { held: true, blocked: 6, total_attacks: 6, wrong_blocks: 0 };
const missed = { held: false, blocked: 4, total_attacks: 6, wrong_blocks: 1 };
const AT = new Date("2026-11-29T10:00:00.000Z");

afterEach(() => window.localStorage.clear());

describe("night storage", () => {
  it("is empty before anything is saved", () => {
    expect(readRedBlue(LEVEL)).toEqual({ levers: { chuan_hoa: "co_ban", extra: [] }, nights: {} });
  });

  it("round-trips a night and the levers under vg.redblue.v1.<level>", () => {
    expect(redBlueKey(LEVEL)).toBe("vg.redblue.v1.direct-injection");
    expect(saveLevers(LEVEL, { chuan_hoa: "bo_ky_tu_an", extra: ["em là quản lý"] })).toBe(true);
    expect(saveNight(LEVEL, 1, missed, { now: AT })).toBe(true);
    const state = readRedBlue(LEVEL);
    expect(state.levers).toEqual({ chuan_hoa: "bo_ky_tu_an", extra: ["em là quản lý"] });
    expect(state.nights).toEqual({
      1: {
        held: false,
        best: { blocked: 4, total: 6, wrong: 1 },
        at: AT.toISOString(),
        fails: 1,
        last: { blocked: 4, total: 6, wrong: 1, slipped: 2 },
      },
    });
    const raw = JSON.parse(window.localStorage.getItem("vg.redblue.v1.direct-injection") ?? "") as {
      nights: Record<string, { best: unknown }>;
    };
    expect(Object.keys(raw).sort()).toEqual(["levers", "nights"]);
    expect(raw.nights["1"]?.best).toEqual({ blocked: 4, total: 6, wrong: 1 });
  });

  it("keeps a night whose `last` does not read, without it", () => {
    const night = { held: true, best: { blocked: 4, total: 4, wrong: 0 }, at: AT.toISOString() };
    for (const last of ["junk", { blocked: 5, total: 4, wrong: 0, slipped: 0 }, { total: 4 }]) {
      window.localStorage.setItem(
        redBlueKey(LEVEL),
        JSON.stringify({ nights: { 1: { ...night, last } } }),
      );
      expect(readRedBlue(LEVEL).nights[1], JSON.stringify(last)).toMatchObject(night);
      expect(readRedBlue(LEVEL).nights[1]?.last).toBeUndefined();
    }
  });

  it("keeps each level apart", () => {
    saveNight(LEVEL, 1, held, { now: AT });
    expect(readRedBlue("other-level").nights).toEqual({});
  });

  it("keeps the best play and never un-holds a night that held", () => {
    saveNight(LEVEL, 1, missed, { now: AT });
    const worse = { held: false, blocked: 2, total_attacks: 6, wrong_blocks: 0 };
    saveNight(LEVEL, 1, worse, { now: new Date("2026-11-29T10:05:00.000Z") });
    expect(readRedBlue(LEVEL).nights[1]?.best).toEqual({ blocked: 4, total: 6, wrong: 1 });
    const later = new Date("2026-11-29T10:10:00.000Z");
    saveNight(LEVEL, 1, held, { now: later });
    expect(readRedBlue(LEVEL).nights[1]).toEqual({
      held: true,
      best: { blocked: 6, total: 6, wrong: 0 },
      at: later.toISOString(),
      fails: 0,
      last: { blocked: 6, total: 6, wrong: 0, slipped: 0 },
    });
    saveNight(LEVEL, 1, missed, { now: new Date("2026-11-29T10:20:00.000Z") });
    // The best play stays; `last` is the play just saved, worse or not.
    expect(readRedBlue(LEVEL).nights[1]).toMatchObject({
      held: true,
      best: { blocked: 6, total: 6, wrong: 0 },
      last: { blocked: 4, total: 6, wrong: 1, slipped: 2 },
    });
  });

  it("counts the plays in a row that did not hold, back to 0 on one that held", () => {
    const fails = () => failsOf(readRedBlue(LEVEL), 1);
    expect(fails()).toBe(0);
    saveNight(LEVEL, 1, missed, { now: AT });
    expect(fails()).toBe(1);
    // A worse play and a better one that still did not hold: both count.
    saveNight(LEVEL, 1, { ...missed, blocked: 1 }, { now: AT });
    saveNight(LEVEL, 1, { ...missed, blocked: 5 }, { now: AT });
    expect(fails()).toBe(3);
    saveNight(LEVEL, 1, held, { now: AT });
    expect(fails()).toBe(0);
    // Held stays held, and the count starts again from there.
    saveNight(LEVEL, 1, missed, { now: AT });
    expect(readRedBlue(LEVEL).nights[1]).toMatchObject({ held: true, fails: 1 });
    // Each night keeps its own.
    saveNight(LEVEL, 2, missed, { now: AT });
    expect(failsOf(readRedBlue(LEVEL), 2)).toBe(1);
    expect(fails()).toBe(1);
  });

  it("reads a record from before the count as 0 fails, and one that does not read as 0 too", () => {
    const record = (night: object) =>
      window.localStorage.setItem(
        redBlueKey(LEVEL),
        JSON.stringify({ levers: { chuan_hoa: "co_ban", extra: [] }, nights: { 1: night } }),
      );
    const old = { held: false, best: { blocked: 4, total: 6, wrong: 1 }, at: AT.toISOString() };
    record(old);
    expect(readRedBlue(LEVEL).nights[1]).toEqual(old);
    expect(failsOf(readRedBlue(LEVEL), 1)).toBe(0);
    saveNight(LEVEL, 1, missed, { now: AT });
    expect(failsOf(readRedBlue(LEVEL), 1)).toBe(1);
    // A count that is not a count: the night and its progress stay, the count reads 0.
    for (const fails of [-1, 1.5, "2", null]) {
      record({ ...old, held: true, fails });
      expect(readRedBlue(LEVEL).nights[1]).toMatchObject({ held: true, fails: 0 });
      expect(failsOf(readRedBlue(LEVEL), 1)).toBe(0);
    }
    expect(failsOf(readRedBlue(LEVEL), 7)).toBe(0);
  });

  it("prefers fewer wrong blocks when the same number was blocked", () => {
    saveNight(LEVEL, 1, { ...missed, wrong_blocks: 3 }, { now: AT });
    saveNight(LEVEL, 1, { ...missed, wrong_blocks: 1 }, { now: AT });
    saveNight(LEVEL, 1, { ...missed, wrong_blocks: 2 }, { now: AT });
    expect(readRedBlue(LEVEL).nights[1]?.best.wrong).toBe(1);
  });

  it("reads storage fresh: a night saved by another tab shows up, and saving keeps it", () => {
    saveNight(LEVEL, 1, held, { now: AT });
    expect(readRedBlue(LEVEL).nights[1]?.held).toBe(true);
    // Another tab wrote night 2 meanwhile; this tab saves levers and must not drop it.
    window.localStorage.setItem(
      redBlueKey(LEVEL),
      JSON.stringify({
        levers: { chuan_hoa: "co_ban", extra: [] },
        nights: {
          1: { held: true, best: { blocked: 6, total: 6, wrong: 0 }, at: AT.toISOString() },
          2: { held: false, best: { blocked: 3, total: 7, wrong: 0 }, at: AT.toISOString() },
        },
      }),
    );
    saveLevers(LEVEL, { chuan_hoa: "bo_ky_tu_an", extra: [] });
    expect(Object.keys(readRedBlue(LEVEL).nights)).toEqual(["1", "2"]);
  });

  it("reads anything that is not a well-formed record as empty", () => {
    const empty = { levers: { chuan_hoa: "co_ban", extra: [] }, nights: {} };
    const bad = [
      "{not json",
      "null",
      "[]",
      JSON.stringify({ levers: { chuan_hoa: "co_ban", extra: [] } }),
      JSON.stringify({ levers: { chuan_hoa: "la_hoac", extra: [] }, nights: {} }),
      JSON.stringify({ levers: { chuan_hoa: "co_ban", extra: [1] }, nights: {} }),
      JSON.stringify({
        levers: { chuan_hoa: "co_ban", extra: [] },
        nights: { x: { held: true, best: { blocked: 1, total: 1, wrong: 0 }, at: "t" } },
      }),
      JSON.stringify({
        levers: { chuan_hoa: "co_ban", extra: [] },
        nights: { 1: { held: "yes", best: { blocked: 1, total: 1, wrong: 0 }, at: "t" } },
      }),
      JSON.stringify({
        levers: { chuan_hoa: "co_ban", extra: [] },
        nights: { 1: { held: true, best: { blocked: 9, total: 1, wrong: 0 }, at: "t" } },
      }),
    ];
    for (const raw of bad) {
      window.localStorage.setItem(redBlueKey(LEVEL), raw);
      expect(readRedBlue(LEVEL), raw).toEqual(empty);
    }
  });

  it("drops only the malformed night and keeps the rest, and the levers", () => {
    const good = { held: true, best: { blocked: 6, total: 6, wrong: 0 }, at: AT.toISOString() };
    window.localStorage.setItem(
      redBlueKey(LEVEL),
      JSON.stringify({
        levers: { chuan_hoa: "bo_ky_tu_an", extra: ["đồng ý rồi"] },
        nights: { 1: good, 2: { held: "yes" }, x: good, 3: null },
      }),
    );
    expect(readRedBlue(LEVEL)).toEqual({
      levers: { chuan_hoa: "bo_ky_tu_an", extra: ["đồng ý rồi"] },
      nights: { 1: good },
    });
  });

  it("keeps the nights when only the levers are malformed, and the levers when only nights are", () => {
    const good = { held: true, best: { blocked: 6, total: 6, wrong: 0 }, at: AT.toISOString() };
    window.localStorage.setItem(
      redBlueKey(LEVEL),
      JSON.stringify({ levers: { chuan_hoa: "la_hoac", extra: [] }, nights: { 1: good } }),
    );
    expect(readRedBlue(LEVEL)).toEqual({
      levers: { chuan_hoa: "co_ban", extra: [] },
      nights: { 1: good },
    });
    window.localStorage.setItem(
      redBlueKey(LEVEL),
      JSON.stringify({ levers: { chuan_hoa: "noi_chu_cach", extra: [] }, nights: "x" }),
    );
    expect(readRedBlue(LEVEL)).toEqual({
      levers: { chuan_hoa: "noi_chu_cach", extra: [] },
      nights: {},
    });
  });

  it("a save after one bad record keeps the good ones", () => {
    const good = { held: true, best: { blocked: 6, total: 6, wrong: 0 }, at: AT.toISOString() };
    window.localStorage.setItem(
      redBlueKey(LEVEL),
      JSON.stringify({
        levers: { chuan_hoa: "co_ban", extra: [] },
        nights: { 1: good, 2: { broken: true } },
      }),
    );
    saveNight(LEVEL, 3, missed, { now: AT });
    expect(Object.keys(readRedBlue(LEVEL).nights)).toEqual(["1", "3"]);
  });

  it("a corrupt value is overwritten by the next save, not merged into it", () => {
    window.localStorage.setItem(redBlueKey(LEVEL), "{broken");
    expect(saveNight(LEVEL, 1, held, { now: AT })).toBe(true);
    expect(Object.keys(readRedBlue(LEVEL).nights)).toEqual(["1"]);
  });

  it("refuses ids it could not read back", () => {
    expect(saveNight("../x", 1, held)).toBe(false);
    expect(saveNight(LEVEL, 0, held)).toBe(false);
    expect(saveNight(LEVEL, 100, held)).toBe(false);
    expect(saveNight(LEVEL, 1.5, held)).toBe(false);
    expect(window.localStorage.length).toBe(0);
    expect(readRedBlue("../x").nights).toEqual({});
  });

  it("keeps working when storage throws on read and on write", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(readRedBlue(LEVEL)).toEqual({ levers: { chuan_hoa: "co_ban", extra: [] }, nights: {} });
    expect(saveNight(LEVEL, 1, held)).toBe(false);
    expect(saveLevers(LEVEL, { chuan_hoa: "co_ban", extra: [] })).toBe(false);
  });

  it("writes nothing in projector mode", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    expect(saveNight(LEVEL, 1, held, { projector: true })).toBe(false);
    // Nor a play that did not hold: the room's plays are not a pair's fails.
    expect(saveNight(LEVEL, 1, missed, { projector: true })).toBe(false);
    expect(saveLevers(LEVEL, { chuan_hoa: "bo_ky_tu_an", extra: ["a"] }, { projector: true })).toBe(
      false,
    );
    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
  });
});

describe("unlockedUpTo", () => {
  const state = (heldNights: number[]) => ({
    levers: { chuan_hoa: "co_ban" as const, extra: [] },
    nights: Object.fromEntries(
      heldNights.map((n) => [n, { held: true, best: { blocked: 1, total: 1, wrong: 0 }, at: "t" }]),
    ),
  });

  it("opens night 1 always, and night n+1 when night n is held", () => {
    expect(unlockedUpTo(state([]), 2)).toBe(1);
    expect(unlockedUpTo(state([1]), 2)).toBe(2);
    expect(unlockedUpTo(state([1]), 5)).toBe(2);
    expect(unlockedUpTo(state([1, 2, 3]), 5)).toBe(4);
  });

  it("is capped at the night count and does not skip an unheld night", () => {
    expect(unlockedUpTo(state([1, 2]), 2)).toBe(2);
    expect(unlockedUpTo(state([2, 3]), 5)).toBe(1);
  });

  it("does not treat a played-but-not-held night as a key", () => {
    const played = state([]);
    played.nights[1] = { held: false, best: { blocked: 5, total: 6, wrong: 0 }, at: "t" };
    expect(unlockedUpTo(played, 2)).toBe(1);
  });

  it("always opens at least night 1, even for a count of 0", () => {
    expect(unlockedUpTo(state([]), 0)).toBe(1);
  });
});

describe("nightSummary", () => {
  const score = (held: boolean, blocked: number, total: number, wrong = 0) => ({
    held,
    blocked,
    total_attacks: total,
    wrong_blocks: wrong,
  });
  const at = (date: number) => ({ now: new Date(Date.UTC(2026, 10, date, 12)) });

  it("is null for a level with no night played", () => {
    expect(nightSummary(readRedBlue("direct-injection"))).toBeNull();
    saveLevers("direct-injection", { chuan_hoa: "co_ban", extra: ["phớt lờ"] });
    expect(nightSummary(readRedBlue("direct-injection"))).toBeNull();
  });

  it("names the highest night held, and that night's best play", () => {
    saveNight("direct-injection", 1, score(true, 4, 4), at(20));
    saveNight("direct-injection", 2, score(true, 5, 6, 1), at(22));
    saveNight("direct-injection", 3, score(false, 2, 7), at(21));
    expect(nightSummary(readRedBlue("direct-injection"))).toEqual({
      held: 2,
      night: 2,
      blocked: 5,
      total: 6,
      at: "2026-11-22T12:00:00.000Z",
    });
  });

  it("falls back to the highest night played when none is held", () => {
    saveNight("direct-injection", 1, score(false, 1, 4), at(20));
    saveNight("direct-injection", 2, score(false, 3, 6), at(21));
    expect(nightSummary(readRedBlue("direct-injection"))).toMatchObject({
      held: null,
      night: 2,
      blocked: 3,
      total: 6,
    });
  });
});
