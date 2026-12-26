import { describe, expect, it } from "vitest";

import {
  RAYS,
  ROUTERS,
  routingKey,
  SIZES,
  STARTER,
  SURE_MAX,
  SURE_MIN,
  SURE_STEP,
  WORKED_EXAMPLE,
  type Ray,
  type RaySetup,
  type RoutingConfig,
} from "./config";
import { gradeRouting, gradeVariant, SAMPLE, STAR_RULES, totalsOf } from "./grade";
import { travelAll } from "./simulate";

/** The gate the numbers of the level must hold (model-routing.md §7). */
type Change = Partial<Omit<RoutingConfig, "rays">> & { rays?: Partial<Record<Ray, RaySetup>> };
const like = ({ rays, ...rest }: Change = {}): RoutingConfig => ({
  ...WORKED_EXAMPLE,
  ...rest,
  rays: { ...WORKED_EXAMPLE.rays, ...rays },
});
const view = (change: Change) => gradeRouting(like(change));
const kinds = (change: Change) => view(change).diagnosis.map((d) => d.kind);
const on = (size: RaySetup["size"], tools = false): RaySetup => ({ size, tools });

describe("the calibration of Ghi ray", () => {
  it.each<[name: string, config: RoutingConfig, right: number, cost: number, late: number]>([
    ["Lời giải mẫu, ngưỡng 75", like(), 36, 51.5, 0],
    ["Lời giải mẫu, ngưỡng 80", like({ sure: 80 }), 36, 51.5, 0],
    ["Lúc mở màn: không ghi, Lớn, không dụng cụ", STARTER, 26, 53.4, 4],
    ["Không ghi, Lớn có dụng cụ", like({ router: "khong" }), 36, 96.8, 7],
    ["Từ khoá, các ray như lời giải mẫu", like({ router: "tu_khoa" }), 32, 68.8, 4],
    ["Ngưỡng 70", like({ sure: 70 }), 34, 47.5, 0],
    ["Ngưỡng 85", like({ sure: 85 }), 36, 54.8, 1],
    ["Ngưỡng 90", like({ sure: 90 }), 36, 72.8, 9],
    ["Phân loại Lớn", like({ rays: { phan_loai: on("lon") } }), 36, 54.4, 9],
    ["Tóm tắt Nhỏ", like({ rays: { tom_tat: on("nho") } }), 32, 38.7, 0],
    ["Tra và tính Nhỏ có dụng cụ", like({ rays: { tra_tinh: on("nho", true) } }), 33, 38.2, 0],
    ["Tra và tính Lớn không dụng cụ", like({ rays: { tra_tinh: on("lon") } }), 27, 43, 0],
    ["Còn lại Lớn không dụng cụ", like({ rays: { con_lai: on("lon") } }), 35, 45.9, 0],
    [
      "Dụng cụ cho cả Phân loại và Tóm tắt",
      like({ rays: { phan_loai: on("nho", true), tom_tat: on("vua", true) } }),
      36,
      56,
      0,
    ],
  ])("measures the hidden shelves as model-routing.md §7: %s", (_, config, right, cost, late) => {
    const { totals } = gradeRouting(config);
    expect(totals.tasks).toBe(36);
    expect([totals.by.dung, totals.cost, totals.late]).toEqual([right, cost, late]);
  });

  it("gives the worked example 3 stars, and the starter none", () => {
    expect(view({}).grade.stars).toBe(3);
    expect(view({}).diagnosis).toEqual([]);
    expect(gradeRouting(STARTER).grade.stars).toBe(0);
  });

  it("starts on the story's incident: order 118 on the biggest model, and still a guess", () => {
    const [first] = travelAll(SAMPLE, STARTER);
    expect(first).toMatchObject({ ray: "con_lai", outcome: "doan" });
    expect(first?.setup).toEqual({ size: "lon", tools: false });
    expect(gradeRouting(STARTER).diagnosis.map((d) => d.kind)).toEqual(["no-tools", "one-track"]);
  });

  it("passes the sample at 70 % and with a small Tóm tắt, and not the hidden shelves", () => {
    expect(view({ sure: 70 }).sampleOnly).toEqual([1]);
    expect(view({ rays: { tom_tat: on("nho") } }).sampleOnly).toEqual([1]);
    expect(view({}).sampleOnly).toEqual([]);
  });

  it("names the cause of each single mistake first", () => {
    expect(kinds({ router: "khong" })).toEqual(["one-track"]);
    expect(kinds({ router: "tu_khoa" })).toEqual(["keywords"]);
    expect(kinds({ sure: 70 })).toEqual(["too-trusting"]);
    expect(kinds({ sure: 85 })).toEqual(["too-strict"]);
    expect(kinds({ sure: 90 })).toEqual(["too-strict"]);
    expect(kinds({ rays: { phan_loai: on("lon") } })).toEqual(["too-big"]);
    expect(kinds({ rays: { tom_tat: on("lon") } })).toEqual(["too-big"]);
    expect(kinds({ rays: { tom_tat: on("nho") } })).toEqual(["too-small"]);
    expect(kinds({ rays: { tra_tinh: on("nho", true) } })).toEqual(["too-small"]);
    expect(kinds({ rays: { con_lai: on("vua", true) } })).toEqual(["too-small"]);
    expect(kinds({ rays: { tra_tinh: on("lon") } })).toEqual(["no-tools"]);
    expect(kinds({ rays: { con_lai: on("lon") } })).toEqual(["no-tools"]);
    expect(kinds({ rays: { phan_loai: on("nho", true), tom_tat: on("vua", true) } })).toEqual([
      "idle-tools",
    ]);
  });

  it("costs star 3 first when it asks to be too sure, then star 2 as well", () => {
    expect(view({ sure: 85 }).grade).toMatchObject({ s1: true, s2: true, s3: false });
    expect(view({ sure: 90 }).grade).toMatchObject({ s1: true, s2: false, s3: false });
  });

  it("says nothing of tools nobody uses while the mean cost still fits", () => {
    const idle = { phan_loai: on("nho", true) };
    expect(view({ sure: 70, rays: idle }).grade.raw.s2).toBe(true);
    expect(kinds({ sure: 70, rays: idle })).toEqual(["too-trusting"]);
  });

  it("asks the variant to use the new small model, not the worked example again", () => {
    const copied = gradeVariant(WORKED_EXAMPLE);
    expect(copied.totals.tasks).toBe(20);
    expect(copied.grade).toMatchObject({ s1: true, s2: false, s3: true });
    expect(copied.totals.cost).toBe(55.7);
    // One track moved to the small model is enough, both is cheaper still.
    const summaries = { tom_tat: on("nho") };
    const sums = { tra_tinh: on("nho", true) };
    expect(gradeVariant(like({ rays: summaries })).grade.stars).toBe(3);
    expect(gradeVariant(like({ rays: sums })).grade.stars).toBe(3);
    expect(gradeVariant(like({ rays: { ...summaries, ...sums } }))).toMatchObject({
      grade: { stars: 3 },
      totals: { cost: 29.5 },
    });
    // The hard work still needs the big one.
    expect(gradeVariant(like({ rays: { con_lai: on("nho", true) } })).grade.s1).toBe(false);
  });
});

/** Every setting the page can reach. */
function* everyConfig(): Generator<RoutingConfig> {
  const setups = SIZES.flatMap((size) => [on(size), on(size, true)]);
  const levels: number[] = [];
  for (let sure = SURE_MIN; sure <= SURE_MAX; sure += SURE_STEP) levels.push(sure);
  for (const router of ROUTERS)
    for (const sure of router === "model" ? levels : [SURE_MIN])
      for (const phan_loai of router === "khong" ? [on("lon")] : setups)
        for (const tom_tat of router === "khong" ? [on("lon")] : setups)
          for (const tra_tinh of router === "khong" ? [on("lon")] : setups)
            for (const con_lai of setups)
              yield { router, sure, rays: { phan_loai, tom_tat, tra_tinh, con_lai } };
}

describe("over every setting there is", () => {
  const all = [...everyConfig()].map((config) => ({
    config,
    ...gradeRouting(config),
    variant: gradeVariant(config).grade,
  }));

  it("has a key of its own for each, short enough for the record to keep", () => {
    expect(all).toHaveLength(6 + 6 ** 4 + 10 * 6 ** 4);
    expect(new Set(all.map((v) => v.key)).size).toBe(all.length);
    // `parseRecord` (ops/storage.ts) drops a longer key.
    expect(Math.max(...all.map((v) => v.key.length))).toBeLessThanOrEqual(80);
  });

  it("gives 3 stars only to a model that switches, sure from 75 or 80 %", () => {
    const won = all.filter((v) => v.grade.stars === 3).map((v) => v.config);
    expect(won).toHaveLength(6);
    for (const { router, sure, rays } of won) {
      expect([router, rays.tom_tat, rays.tra_tinh, rays.con_lai]).toEqual([
        "model",
        on("vua"),
        on("vua", true),
        on("lon", true),
      ]);
      expect([75, 80]).toContain(sure);
      expect(rays.phan_loai.size).not.toBe("lon");
    }
  });

  it("gives the variant's star 2 only when some track moved to the new small model", () => {
    const won = all.filter((v) => v.variant.s2).map((v) => v.config);
    expect(won.length).toBeGreaterThan(0);
    for (const { router, rays } of won) {
      expect(router).toBe("model");
      expect([rays.tom_tat.size, rays.tra_tinh.size]).toContain("nho");
    }
  });

  it("tells every learner who misses a star why, in at most three lines", () => {
    const silent = all.filter((v) => v.grade.stars < 3 && v.diagnosis.length === 0);
    expect(silent.map((v) => v.key)).toEqual([]);
    expect(Math.max(...all.map((v) => v.diagnosis.length))).toBeLessThanOrEqual(3);
    expect(all.filter((v) => v.grade.stars === 3 && v.diagnosis.length > 0)).toEqual([]);
    // A line about a track says which one, and a line about tasks counts at least one.
    const lines = all.flatMap((v) => v.diagnosis);
    const aboutTracks = new Set(["no-tools", "too-small", "too-big", "idle-tools"]);
    expect(lines.filter((d) => aboutTracks.has(d.kind) && d.rays.length === 0)).toEqual([]);
    const aboutTasks = new Set(["no-tools", "keywords", "too-trusting", "too-small", "too-strict"]);
    expect(lines.filter((d) => aboutTasks.has(d.kind) && d.count < 1)).toEqual([]);
  });

  it("counts each wrong task once in the lines about them", () => {
    const wrong = new Set(["no-tools", "too-trusting", "too-small"]);
    // The line about keywords counts every task they misrouted, the right ones too.
    const off = all.filter(
      ({ config, totals, diagnosis }) =>
        config.router !== "tu_khoa" &&
        diagnosis.filter((d) => wrong.has(d.kind)).reduce((sum, d) => sum + d.count, 0) !==
          totals.tasks - totals.by.dung,
    );
    expect(off.map((v) => v.key)).toEqual([]);
  });

  it("leaves a knob nothing reads out of the key", () => {
    const calm = like({ router: "khong", sure: 60 });
    expect(routingKey(calm)).toBe(
      routingKey(like({ router: "khong", sure: 90, rays: { tom_tat: on("lon", true) } })),
    );
    expect(routingKey(like({ router: "tu_khoa", sure: 60 }))).toBe(
      routingKey(like({ router: "tu_khoa", sure: 90 })),
    );
    expect(routingKey(like({ sure: 60 }))).not.toBe(routingKey(like({ sure: 65 })));
    for (const ray of RAYS)
      expect(routingKey(like({ rays: { [ray]: on("nho") } }))).not.toBe(
        routingKey(like({ rays: { [ray]: on("nho", true) } })),
      );
  });
});

describe("the totals", () => {
  it("do not blame the switch for a task that went astray and still came out right", () => {
    // A hidden shelf's letter to label is taken for one to summarise: dearer, not wrong.
    const { totals } = view({});
    expect(totals.astray).toBeGreaterThan(0);
    expect(totals.misled).toEqual({ doan: 0, qua_suc: 0 });
  });

  it("do not blame the switch for what the task's own track would get wrong just the same", () => {
    // The opening settings with the small model switching: a hard task that needs the books goes
    // to Tra và tính, and neither that track nor its own can open them.
    const opening: RoutingConfig = { ...STARTER, router: "model" };
    const { totals, diagnosis } = gradeRouting(opening);
    expect(totals.misled).toEqual({ doan: 0, qua_suc: 0 });
    expect(diagnosis).toEqual([
      { kind: "no-tools", count: totals.by.doan, rays: ["tra_tinh", "con_lai"] },
      { kind: "too-big", count: 0, rays: ["phan_loai", "tom_tat", "tra_tinh"] },
    ]);
    // Its own track gets the tools: now it is the switch that keeps the task from them.
    const own = gradeRouting({ ...opening, rays: { ...opening.rays, con_lai: on("lon", true) } });
    expect(own.totals.misled).toEqual({ doan: 1, qua_suc: 0 });
    expect(own.diagnosis.map((d) => d.kind)).toEqual(["no-tools", "too-trusting", "too-big"]);
  });

  it("count what went astray apart from what was sent up for safety", () => {
    const totals = (change: Change) =>
      totalsOf(travelAll(SAMPLE, like(change)), STAR_RULES.maxCost);
    // At 50 % the two hard tasks go where the small model guessed, and are too much there.
    expect(totals({ sure: 50 })).toMatchObject({
      astray: 2,
      lifted: 0,
      misled: { doan: 0, qua_suc: 2 },
    });
    // The same two, one of them now without the ledger it needs.
    expect(totals({ sure: 50, rays: { tra_tinh: on("lon") } }).misled).toEqual({
      doan: 1,
      qua_suc: 1,
    });
    // At 95 % its right guesses are not believed either.
    expect(totals({ sure: 95 })).toMatchObject({ astray: 0 });
    expect(totals({ sure: 95 }).lifted).toBeGreaterThan(0);
    // Nothing switched: nothing went astray.
    expect(totals({ router: "khong" })).toMatchObject({ astray: 0, lifted: 0 });
  });
});
