import { describe, expect, it } from "vitest";

import { CAP, STARTER, SYSTEM_TOKENS, WORKED_EXAMPLE, type PackingConfig } from "./config";
import { ASKED, build, type Question, type Shelf } from "./content";
import { pack, packAll } from "./simulate";

const like = (change: Partial<PackingConfig>): PackingConfig => ({ ...WORKED_EXAMPLE, ...change });
const SAMPLE = build(0);
const question = (id: string, shelf: Shelf = SAMPLE): Question => {
  const found = shelf.questions.find((q) => q.id === id);
  if (!found) throw new Error(id);
  return found;
};
const box = (id: string, config: PackingConfig) => pack(SAMPLE, question(id), config);
const ids = (b: ReturnType<typeof box>) => b.sheets.map(({ sheet }) => sheet.id);

describe("the shelf", () => {
  it("is the same for the same seed, and asks ten questions, or all in the variant", () => {
    expect(build(7)).toEqual(build(7));
    expect(build(7).questions).toHaveLength(ASKED);
    expect(build(5, true).questions).toHaveLength(14);
  });

  it("names only sheets and sections that exist, and answers from sheets that still hold", () => {
    for (const shelf of [SAMPLE, build(5, true)]) {
      for (const q of shelf.questions) {
        for (const { sheet, section } of [...q.needs, ...q.hits])
          expect(shelf.sheets.get(sheet)?.sections[section], `${q.id} ${sheet}`).toBeDefined();
        for (const { sheet } of q.needs) {
          expect(shelf.sheets.get(sheet)?.replacedBy, q.id).toBeNull();
          expect(shelf.sheets.get(sheet)?.copyOf, q.id).toBeNull();
        }
        const hit = new Set(q.hits.map((h) => h.sheet));
        for (const { sheet } of q.needs) expect(hit.has(sheet), `${q.id} ${sheet}`).toBe(true);
        expect(hit.size, q.id).toBe(q.hits.length);
      }
    }
  });

  it("gives a copy the size of what it copies", () => {
    const { sheets } = build(18);
    for (const sheet of sheets.values())
      if (sheet.copyOf) expect(sheet.sections).toEqual(sheets.get(sheet.copyOf)?.sections);
  });
});

describe("packing one box", () => {
  it("filters first, then takes the best scores, so a filtered sheet costs no place", () => {
    const b = box("mua_to", like({ take: 3 }));
    expect(ids(b)).toEqual(["mua", "loa", "phi26"]);
    expect(b.filtered.map(({ sheet, why }) => [sheet.id, why])).toEqual([
      ["mua_mail", "sao"],
      ["mua_nhom", "sao"],
      ["phi24", "cu"],
    ]);
    expect(b.outcome).toBe("du");
    expect(box("mua_to", like({ take: 3, dedupe: false })).outcome).toBe("thieu");
  });

  it("keeps the year out of it unless asked: an old rule nobody replaced still holds", () => {
    expect(box("noi_dien", like({})).outcome).toBe("du");
    const b = box("noi_dien", like({ fresh: "nam_nay" }));
    expect(b.outcome).toBe("thieu");
    expect(b.filtered).toContainEqual({ sheet: SAMPLE.sheets.get("dien"), why: "nam" });
  });

  it("takes the matched section, its neighbours, or the whole sheet", () => {
    const titles = (piece: PackingConfig["piece"]) =>
      box("goc", like({ piece, take: 1 })).sheets[0]?.sections.map((s) => s.title);
    expect(titles("muc_khop")).toEqual(["Giá thuê quầy thường"]);
    expect(titles("muc_ke")).toEqual([
      "Phạm vi áp dụng",
      "Giá thuê quầy thường",
      "Phụ thu quầy góc",
    ]);
    expect(titles("nguyen_to")).toHaveLength(5);
    expect(box("goc", like({ piece: "muc_khop" })).outcome).toBe("thieu");
  });

  it("cuts the first section that does not fit and everything after it, like the engine", () => {
    const b = box("gia", STARTER);
    const inside = b.sheets.flatMap(({ sections }) => sections.map((s) => s.inside));
    const first = inside.indexOf(false);
    expect(first).toBeGreaterThan(0);
    expect(inside.slice(first).every((one) => !one)).toBe(true);
    expect(b.cut).toBe(inside.length - first);
    expect(b.read + STARTER.reserve).toBeLessThanOrEqual(CAP);
  });

  it("adds its parts up to what was read", () => {
    for (const b of packAll(SAMPLE, STARTER).boxes) {
      const { can, cu, sao, khac } = b.byRole;
      expect(b.fixed + can + cu + sao + khac).toBe(b.read);
      expect(b.fixed).toBeGreaterThan(SYSTEM_TOKENS);
    }
  });

  it("tells both versions in one box from the old one alone", () => {
    expect(box("cho_hang", like({ fresh: "khong_loc" })).outcome).toBe("lan");
    expect(box("cho_hang", like({ fresh: "khong_loc", take: 1 })).outcome).toBe("cu");
    expect(box("cho_hang", like({ take: 1 })).outcome).toBe("du");
  });

  it("counts a copy as the sheet it copies, once", () => {
    const b = box("viec_truoc", like({ dedupe: false, take: 2 }));
    expect(ids(b)).toEqual(["viec", "viec_in"]);
    expect(b.outcome).toBe("du");
    expect(b.sheets[1]?.sections.every((s) => s.role === "sao")).toBe(true);
  });

  it("is short when the full answer is longer than the room kept for it", () => {
    expect(box("so_sanh", like({ reserve: 400 })).short).toBe(true);
    expect(box("so_sanh", like({ reserve: 500 })).short).toBe(false);
  });
});
