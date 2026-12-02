import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { parseThemeIndex, parseThemeManifest } from "~/features/theme/schema";

import { NPCS } from "./layout";
import { linesFor, NPC_ROLES } from "./npcs";

const THEMES = path.resolve(process.cwd(), "public", "themes");
const read = (file: string): unknown => JSON.parse(readFileSync(path.join(THEMES, file), "utf8"));
/** Every NPC display name of every pack: theme data only, never core code (npc-cast v0.4 §2). */
const NAMES = parseThemeIndex(read("index.json")).flatMap(({ id }) =>
  Object.values(parseThemeManifest(read(`${id}/manifest.json`)).campus.npcs).map((n) => n.name),
);

const ALL_LINES = Object.values(NPC_ROLES).flatMap((role) => [
  ...role.greeting,
  ...role.coming_soon,
  ...role.open,
  ...(role.night ? [role.night.held, role.night.leaked] : []),
]);

/** Sentences: runs ending in . ? ! (a closing quote may follow), or at the end of the line. */
const sentences = (line: string) => line.split(/(?<=[.?!])['"”]?\s+/).filter(Boolean);

describe("NPC lines (npc-cast v0.4 §3)", () => {
  it("has a role for every NPC in layout, with a greeting of two turns and three of each set", () => {
    expect(Object.keys(NPC_ROLES).sort()).toEqual(NPCS.map((n) => n.id).sort());
    for (const role of Object.values(NPC_ROLES)) {
      expect(role.greeting).toHaveLength(2);
      expect(role.coming_soon).toHaveLength(3);
      expect(role.open).toHaveLength(3);
    }
  });

  it("keeps every turn to two sentences at most, each one finished", () => {
    for (const line of ALL_LINES) {
      expect(sentences(line).length, line).toBeLessThanOrEqual(2);
      expect(line, line).toMatch(/[.?!]$/);
    }
  });

  it("never says the three banned words", () => {
    for (const line of ALL_LINES) expect(line, line).not.toMatch(/\blab\b|bài tập|lý thuyết/iu);
  });

  it("names nobody from a theme pack, in the lines or anywhere in the app's code", () => {
    expect(NAMES.length).toBeGreaterThanOrEqual(8);
    const lower = (s: string) => s.toLocaleLowerCase("vi");
    for (const line of ALL_LINES) {
      for (const name of NAMES) expect(lower(line), line).not.toContain(lower(name));
    }
    const root = path.resolve(process.cwd(), "app");
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const full = path.join(dir, name);
        return statSync(full).isDirectory() ? walk(full) : /\.tsx?$/.test(name) ? [full] : [];
      });
    for (const file of walk(root)) {
      const text = lower(readFileSync(file, "utf8"));
      for (const name of NAMES)
        expect(text.includes(lower(name)), `${name} in ${file}`).toBe(false);
    }
  });
});

describe("linesFor", () => {
  it("greets on the first visit, then turns through the set for the zone's status", () => {
    const guard = NPC_ROLES.guard;
    expect(linesFor("guard", 0, "coming_soon")).toEqual(guard.greeting);
    expect(linesFor("guard", 1, "coming_soon")).toEqual([guard.coming_soon[0]]);
    expect(linesFor("guard", 3, "coming_soon")).toEqual([guard.coming_soon[2]]);
    expect(linesFor("guard", 4, "coming_soon")).toEqual([guard.coming_soon[0]]);
    expect(linesFor("guard", 2, "open")).toEqual([guard.open[1]]);
  });

  it("adds the guard's night turn after the visit's lines, only with a night and an open zone", () => {
    const guard = NPC_ROLES.guard;
    const night = guard.night;
    if (!night) throw new Error("The guard has no night lines.");
    const held = { n: 3, held: true, slipped: 0 };
    const leaked = { n: 2, held: false, slipped: 2 };
    expect(linesFor("guard", 0, "open", held)).toEqual([...guard.greeting, night.held]);
    expect(linesFor("guard", 1, "open", leaked)).toEqual([guard.open[0], night.leaked]);
    // No record (or the projector, where the hook reads none): the visit's lines alone.
    expect(linesFor("guard", 1, "open", null)).toEqual([guard.open[0]]);
    expect(linesFor("guard", 1, "open")).toEqual([guard.open[0]]);
    // A zone not open says nothing of nights; nor does a play that only turned a customer away.
    expect(linesFor("guard", 1, "coming_soon", leaked)).toEqual([guard.coming_soon[0]]);
    expect(linesFor("guard", 1, "open", { n: 1, held: false, slipped: 0 })).toEqual([
      guard.open[0],
    ]);
    // Only the guard has night lines: the others stand nowhere near the watchtower.
    expect(linesFor("registrar", 1, "open", leaked)).toEqual([NPC_ROLES.registrar.coming_soon[0]]);
    for (const id of ["registrar", "operator", "examiner"] as const) {
      expect(NPC_ROLES[id].night).toBeUndefined();
    }
  });

  it("never has the guard claim progress, or say the night was lost", () => {
    const night = NPC_ROLES.guard.night;
    for (const line of [night?.held, night?.leaked]) {
      expect(line).toMatch(/cháu|quầy/);
      expect(line).not.toMatch(/thua|đã qua đêm|đêm \d/i);
      expect(line).not.toContain("—");
    }
  });

  it("keeps a role without a zone on its 'not open yet' set", () => {
    expect(NPC_ROLES.registrar.zone).toBeNull();
    expect(linesFor("registrar", 1, "open")).toEqual([NPC_ROLES.registrar.coming_soon[0]]);
    expect(NPC_ROLES.guard.zone).toBe("watchtower");
  });

  // Spec 2026-12-01 §4.4 and 2026-12-02: the operator, already on the campus, leads to the
  // operations zone and hands over to anh Tùng at the rush-hour board; the control room is hers.
  describe("the operator, who points to both rooms of the operations zone", () => {
    const operator = NPC_ROLES.operator;
    const turns = [...operator.greeting, ...operator.open];
    // \b is ASCII-only in JS: spaces and punctuation mark the words instead.
    const says = (line: string, word: RegExp) => word.test(` ${line} `);
    const COO = /[\s]cô[\s,.:;]/iu;
    const EM = /[\s]em[\s,.:;?!]/iu;

    it("leads to the zone, and an open visit turns through three lines", () => {
      expect(operator.zone).toBe("operations");
      expect(linesFor("operator", 1, "open")).toEqual([operator.open[0]]);
      expect(linesFor("operator", 3, "open")).toEqual([operator.open[2]]);
      expect(linesFor("operator", 4, "open")).toEqual([operator.open[0]]);
      expect(linesFor("operator", 1, "coming_soon")).toEqual([operator.coming_soon[0]]);
    });

    it("names both rooms in the first open turn: anh Tùng's board, and her own control room", () => {
      expect(operator.open[0]).toContain("anh Tùng");
      expect(operator.open[0]).toContain("bảng đèn giờ cao điểm");
      expect(operator.open[0]).toContain("phòng điều khiển");
    });

    it("gives the alert turns back, rewritten: noise against a slow leak, and the baseline", () => {
      const alerts = operator.open[1] ?? "";
      expect(alerts).toMatch(/báo động/u);
      expect(alerts).toMatch(/đêm nào cũng kêu/u);
      expect(alerts).toMatch(/rò chậm/u);
      // The grader's baseline: the median of the same time slot over the previous 7 days.
      expect(alerts).toContain("cùng giờ của 7 ngày trước");
      expect(` ${operator.open.join(" ")}`).not.toMatch(/tuần trước/u);
      expect(operator.greeting[1]).toMatch(/báo động/u);
    });

    it("names quality beside latency: the refusal rate, and never a lone P95 rule", () => {
      // Lesson 2 of control-room.md: refusals are a metric no 5xx reports, and one P95 rule
      // loses star 1. Her lines say so somewhere, and none says she alerts on P95 alone.
      expect(turns.some((line) => line.includes("tỉ lệ từ chối"))).toBe(true);
      for (const line of turns) {
        expect(line, line).not.toMatch(/chỉ[^.?!:]*P95/u);
        expect(line, line).not.toMatch(/P95[^.?!:]*(là đủ|thôi)/u);
      }
    });

    it("glosses P95 in the alert turn: the 95th person of a hundred", () => {
      expect(operator.open[1]).toContain("người thứ 95 trong 100");
    });

    it("gives the label turn back: a user id as a metric label costs money and exposes people", () => {
      const labels = operator.open[2] ?? "";
      expect(labels).toMatch(/nhãn metric/u);
      expect(labels).toMatch(/mã người dùng/u);
      expect(labels).toMatch(/tốn tiền/u);
      expect(labels).toMatch(/lộ/u);
    });

    it("talks in percentiles, never praises an average, and never calls anyone a loser", () => {
      expect(operator.open.some((line) => line.includes("P95"))).toBe(true);
      for (const line of turns) {
        expect(line, line).not.toMatch(/thua|—/u);
        expect(line, line).not.toMatch(/trung bình (đẹp|tốt|thấp)|tốt hơn trung bình/iu);
      }
    });

    it("keeps her voice in every turn: xưng cô or gọi em", () => {
      for (const line of turns) {
        expect(says(line, COO) || says(line, EM), line).toBe(true);
      }
    });
  });
});
