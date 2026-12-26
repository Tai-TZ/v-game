import { describe, expect, it } from "vitest";

import {
  NEW_SMALL,
  RAYS,
  STARTER,
  TOOL_TOKENS,
  WAIT,
  WORKED_EXAMPLE,
  type Ray,
  type RaySetup,
  type RoutingConfig,
} from "./config";
import { build, type Task } from "./content";
import { byKeyword, compare, ride, stateOf, travel } from "./simulate";

const SAMPLE = build(0);
const ALL = build(5, true);
const task = (id: string): Task => {
  const found = SAMPLE.find((t) => t.id === id) ?? ALL.find((t) => t.id === id);
  if (!found) throw new Error(id);
  return found;
};
const like = (change: Partial<RoutingConfig>): RoutingConfig => ({ ...WORKED_EXAMPLE, ...change });
const small: RaySetup = { size: "nho", tools: false };
const middleWithTools: RaySetup = { size: "vua", tools: true };
const big: RaySetup = { size: "lon", tools: false };

describe("the shelf", () => {
  it("is the same for the same seed: twelve tasks, or all twenty in the variant", () => {
    expect(build(7)).toEqual(build(7));
    expect(build(7)).toHaveLength(12);
    expect(ALL).toHaveLength(20);
    expect(new Set(ALL.map((t) => t.id)).size).toBe(20);
  });

  it("keeps a fixed share of each kind, on the sample and on every hidden shelf", () => {
    const share = (tasks: readonly Task[]) =>
      RAYS.map((ray) => tasks.filter((t) => t.ray === ray).length);
    expect(share(SAMPLE)).toEqual([4, 3, 3, 2]);
    for (const seed of [7, 18, 25]) expect(share(build(seed)), String(seed)).toEqual([4, 3, 3, 2]);
    expect(share(ALL)).toEqual([6, 5, 5, 4]);
  });

  it("opens on the story's order", () => {
    expect(SAMPLE[0]?.id).toBe("hoan_118");
  });

  it("resizes what is attached and what is written by the same 85 to 125 %", () => {
    const plain = task("gop_y"); // on the sample, so never resized
    const sizes = new Set<number>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const resized = build(seed, true).find((t) => t.id === "gop_y");
      if (!resized) throw new Error("gop_y");
      const factor = resized.attached / plain.attached;
      expect(factor).toBeGreaterThanOrEqual(0.849);
      expect(factor).toBeLessThanOrEqual(1.251);
      expect(resized.answer / plain.answer).toBeCloseTo(factor, 1);
      sizes.add(resized.attached);
    }
    expect(sizes.size).toBeGreaterThan(20);
  });
});

describe("the switch", () => {
  const way = (id: string, config: RoutingConfig) => {
    const { ray, decision } = travel(task(id), config);
    return { ray, ...decision };
  };

  it("sends everything down the same track when nothing switches", () => {
    for (const t of SAMPLE) expect(travel(t, STARTER).ray, t.id).toBe("con_lai");
    expect(travel(task("mo_cua"), STARTER).switching).toBeNull();
  });

  it("follows a word it sees, not what the task is", () => {
    const words = like({ router: "tu_khoa" });
    // Asks for a label and needs the ledger; quotes a word it has nothing to do with.
    expect(way("hoan_124", words)).toMatchObject({ ray: "phan_loai", word: "phân loại" });
    expect(way("khen_che", words)).toMatchObject({ ray: "tra_tinh", word: "tính" });
    expect(way("gach_dong", words)).toMatchObject({ ray: "con_lai", word: null });
  });

  it("lets the word that comes first win", () => {
    expect(byKeyword("Tính tiền rồi tóm tắt giúp cô.")).toEqual({ ray: "tra_tinh", word: "tính" });
    expect(byKeyword("Tóm tắt rồi tính tiền giúp cô.")).toEqual({
      ray: "tom_tat",
      word: "tóm tắt",
    });
    expect(byKeyword("Chào cô.")).toEqual({ ray: "con_lai", word: null });
  });

  it("trusts a guess from the asked sureness on, and sends the rest up to Còn lại", () => {
    const hard = task("hai_lan");
    expect(hard.guess).toEqual({ ray: "tra_tinh", sure: 68 });
    expect(way("hai_lan", like({ sure: 65 }))).toMatchObject({ ray: "tra_tinh", trusted: true });
    expect(way("hai_lan", like({ sure: 70 }))).toMatchObject({ ray: "con_lai", trusted: false });
    // Exactly as sure as asked is sure enough.
    expect(task("loai_tin").guess.sure).toBe(95);
    expect(way("loai_tin", like({ sure: 95 }))).toMatchObject({ ray: "phan_loai", trusted: true });
  });

  it("pays for the small model that switches, whatever track the task then takes", () => {
    const { switching, calls, cost, seconds } = travel(task("hoan_118"), WORKED_EXAMPLE);
    if (!switching) throw new Error("no switching call");
    expect(switching.size).toBe("nho");
    const sum = (key: "cost" | "seconds") => calls.reduce((s, c) => s + c[key], switching[key]);
    expect(cost).toBeCloseTo(sum("cost"), 9);
    expect(seconds).toBeCloseTo(sum("seconds"), 9);
    expect(switching.cost).toBeGreaterThan(0);
    expect(switching.seconds).toBeGreaterThan(0.4);
  });
});

describe("a task on a track", () => {
  it("reads it all again after every lookup, and what it wrote and found with it", () => {
    const { calls, outcome } = ride(task("doc_soi"), middleWithTools);
    const [first, second, third] = calls;
    expect(calls).toHaveLength(3);
    // Instructions 150, the tools' description 650, the request's 73 characters over three.
    expect(first).toMatchObject({ size: "vua", read: 825, written: 50 });
    expect(second).toMatchObject({ read: 935, written: 50 });
    expect(third).toMatchObject({ read: 1045, written: 110 });
    expect(outcome).toBe("dung");
  });

  it("charges writing five times reading, at the price of the size", () => {
    const [call] = ride(task("gop_y"), small).calls;
    if (!call) throw new Error("no call");
    expect(call.cost).toBeCloseTo((call.read + 5 * call.written) / 1000, 9);
    const at = (size: RaySetup["size"]) => ride(task("gop_y"), { size, tools: false }).calls[0];
    expect(at("vua")?.cost).toBeCloseTo(20 * call.cost, 9);
    expect(at("lon")?.cost).toBeCloseTo(40 * call.cost, 9);
  });

  it("takes longer on a bigger model, and longer still for each lookup", () => {
    const wait = (setup: RaySetup) =>
      ride(task("doc_soi"), setup).calls.reduce((s, c) => s + c.seconds, 0);
    // 110 tokens at 50 a second after 1,5 s; then two lookups of 50 tokens and 0,3 s more.
    expect(wait(big)).toBeCloseTo(1.5 + 110 / 50, 9);
    expect(wait({ ...big, tools: true })).toBeCloseTo(3 * 1.5 + 210 / 50 + 2 * 0.3, 9);
    expect(wait({ size: "nho", tools: false })).toBeCloseTo(0.4 + 110 / 150, 9);
  });

  it("carries the tools' description even when it looks nothing up", () => {
    const [plain] = ride(task("mo_cua"), small).calls;
    const [loaded] = ride(task("mo_cua"), { ...small, tools: true }).calls;
    expect((loaded?.read ?? 0) - (plain?.read ?? 0)).toBe(TOOL_TOKENS);
    expect(ride(task("mo_cua"), { ...small, tools: true }).calls).toHaveLength(1);
  });

  it("guesses without the tools, however big the model, and is right with them on a small one", () => {
    expect(ride(task("hoan_118"), big).outcome).toBe("doan");
    expect(ride(task("hoan_118"), { ...small, tools: true }).outcome).toBe("dung");
  });

  it("is beyond a model smaller than it needs, and within a bigger one", () => {
    const { needs } = task("ca_thang");
    expect(needs).toBe("vua");
    expect(ride(task("ca_thang"), small).outcome).toBe("qua_suc");
    expect(ride(task("ca_thang"), { ...small, size: needs }).outcome).toBe("dung");
    expect(ride(task("ca_thang"), big).outcome).toBe("dung");
  });

  it("asks less of the new small model, but not nothing", () => {
    expect(ride(task("ca_thang"), small, NEW_SMALL).outcome).toBe("dung");
    expect(ride(task("hop_dong"), small, NEW_SMALL).outcome).toBe("qua_suc");
    expect(ride(task("hoan_118"), small, NEW_SMALL).outcome).toBe("doan");
  });

  it("is late by the wait of its own kind, whichever track it is on", () => {
    const label = travel(task("mo_cua"), {
      ...STARTER,
      rays: { ...STARTER.rays, con_lai: { size: "lon", tools: true } },
    });
    expect(label.ray).toBe("con_lai");
    // Fine for a letter, too slow for a one-word label? 1,5 s and 12 tokens stay under 2 s.
    expect(label.seconds).toBeLessThan(WAIT.phan_loai);
    expect(label.late).toBe(false);
    // The same track after a small model read it first: over the label's 2 s.
    const lifted = travel(task("khen_che"), like({ sure: 90 }));
    expect(lifted.ray).toBe("con_lai");
    expect(lifted.seconds).toBeGreaterThan(WAIT.phan_loai);
    expect(lifted.seconds).toBeLessThan(WAIT.con_lai);
    expect(lifted.late).toBe(true);
  });
});

describe("the state of a task", () => {
  it("is late only when the answer was right: a wrong one is wrong first", () => {
    expect(stateOf({ outcome: "dung", late: false })).toBe("dung");
    expect(stateOf({ outcome: "dung", late: true })).toBe("qua_han");
    expect(stateOf({ outcome: "doan", late: true })).toBe("doan");
    expect(stateOf({ outcome: "qua_suc", late: false })).toBe("qua_suc");
  });
});

describe("the size by tools table", () => {
  const cell = (ray: Ray, id: string, setup: RaySetup) => {
    const trip = travel(task(id), WORKED_EXAMPLE);
    expect(trip.ray).toBe(ray);
    const rows = compare(trip);
    expect(rows).toHaveLength(6);
    const row = rows.find((r) => r.setup.size === setup.size && r.setup.tools === setup.tools);
    if (!row) throw new Error("no row");
    return { trip, rows, row };
  };

  it("holds the trip itself in one of its six cells, with the same bill", () => {
    const { trip, rows, row } = cell("tra_tinh", "doc_soi", middleWithTools);
    expect(rows.filter((r) => r.here)).toEqual([row]);
    expect(row).toMatchObject({ outcome: trip.outcome, late: trip.late });
    expect(row.cost).toBeCloseTo(trip.cost, 9);
    expect(row.seconds).toBeCloseTo(trip.seconds, 9);
  });

  it("shows the small model with the ledger beating the big one without", () => {
    const { rows } = cell("tra_tinh", "hoan_118", middleWithTools);
    const at = (size: RaySetup["size"], tools: boolean) =>
      rows.find((r) => r.setup.size === size && r.setup.tools === tools);
    expect(at("nho", true)?.outcome).toBe("dung");
    expect(at("lon", false)?.outcome).toBe("doan");
    expect(at("nho", true)?.cost ?? 99).toBeLessThan(at("lon", false)?.cost ?? 0);
  });
});
