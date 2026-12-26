import { describe, expect, it } from "vitest";

import type { Level, Zone } from "~/features/zones/schema";

import { levelToGoOnWith, whereToGoOn } from "./goOn";
import type { Progress, Stars } from "./progress";

const level = (id: string, order: number, status: Level["status"] = "open"): Level => ({
  id,
  order,
  title: `Màn ${id}`,
  brief: "",
  concepts: [],
  kind: "standard",
  status,
});
const zone = (id: string, levels: Level[], status: Zone["status"] = "open"): Zone => ({
  id,
  name: `Khu ${id}`,
  summary: "",
  concepts: [],
  location: null,
  status,
  levels,
});
const stars = (zoneId: string, won: Record<string, Stars>): Progress => ({ [zoneId]: won });

describe("the level of a zone to go on with", () => {
  // The list as the API may send it: not in order, one level still coming.
  const khu = zone("khu", [
    level("ba", 3),
    level("mot", 1),
    level("hai", 2),
    level("bon", 4, "coming_soon"),
  ]);

  it("is the first one for a player with no record", () => {
    expect(levelToGoOnWith(khu, {})?.id).toBe("mot");
  });

  it("is the one last opened, for as long as it has a star left to win", () => {
    expect(levelToGoOnWith(khu, {}, "hai")?.id).toBe("hai");
    expect(levelToGoOnWith(khu, stars("khu", { hai: 2 }), "hai")?.id).toBe("hai");
  });

  it("is the next one short of three stars once that level has all of its own", () => {
    expect(levelToGoOnWith(khu, stars("khu", { mot: 3 }), "mot")?.id).toBe("hai");
    expect(levelToGoOnWith(khu, stars("khu", { mot: 3, hai: 3 }), "mot")?.id).toBe("ba");
    // Played elsewhere since: the record of this zone is enough.
    expect(levelToGoOnWith(khu, stars("khu", { mot: 3 }))?.id).toBe("hai");
  });

  it("comes back to a level left behind before it says there is none", () => {
    expect(levelToGoOnWith(khu, stars("khu", { ba: 3 }), "ba")?.id).toBe("mot");
    expect(levelToGoOnWith(khu, stars("khu", { mot: 3, ba: 3 }), "ba")?.id).toBe("hai");
    expect(levelToGoOnWith(khu, stars("khu", { mot: 3, hai: 3, ba: 3 }), "ba")).toBeNull();
  });

  it("starts from the first when the level last opened is coming soon now, or gone", () => {
    expect(levelToGoOnWith(khu, {}, "bon")?.id).toBe("mot");
    expect(levelToGoOnWith(khu, {}, "la")?.id).toBe("mot");
  });
});

describe("where a returning player goes on", () => {
  const zones = [
    zone("a", [level("a-mot", 1), level("a-hai", 2)]),
    zone("b", [level("b-mot", 1)], "coming_soon"),
    zone("c", [level("c-mot", 1), level("c-hai", 2)]),
  ];
  const visit = (zoneId: string, levelId: string) => ({ zone: zoneId, level: levelId, at: 1 });
  const ids = (found: ReturnType<typeof whereToGoOn>) => found && [found.zone.id, found.level.id];

  it("is the level last opened, then the next one of its zone", () => {
    expect(ids(whereToGoOn(zones, visit("a", "a-hai"), {}))).toEqual(["a", "a-hai"]);
    expect(ids(whereToGoOn(zones, visit("a", "a-mot"), stars("a", { "a-mot": 3 })))).toEqual([
      "a",
      "a-hai",
    ]);
  });

  it("is the next open zone with a level left, then one before it", () => {
    const wonA = { a: { "a-mot": 3, "a-hai": 3 } } as const;
    expect(ids(whereToGoOn(zones, visit("a", "a-hai"), wonA))).toEqual(["c", "c-mot"]);
    // Its first level is won already: the one to go on with there is the second.
    const half = { ...wonA, c: { "c-mot": 3 } } as const;
    expect(ids(whereToGoOn(zones, visit("a", "a-hai"), half))).toEqual(["c", "c-hai"]);
    const wonC = { c: { "c-mot": 3, "c-hai": 3 } } as const;
    expect(ids(whereToGoOn(zones, visit("c", "c-hai"), wonC))).toEqual(["a", "a-mot"]);
    expect(whereToGoOn(zones, visit("c", "c-hai"), { ...wonA, ...wonC })).toBeNull();
  });

  it("is none when the content no longer has that level open", () => {
    expect(whereToGoOn(zones, visit("a", "la"), {})).toBeNull();
    expect(whereToGoOn(zones, visit("la", "a-mot"), {})).toBeNull();
    expect(whereToGoOn(zones, visit("b", "b-mot"), {})).toBeNull();
  });
});
