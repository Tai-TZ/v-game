import { describe, expect, it } from "vitest";

import { findMicro } from "~/features/micro/registry";
import { LEDGER_BOOK_VI, TOY, WHY_MENU } from "~/features/workbench/copy";
import {
  LEVEL_IDS,
  testEnv,
  WATCHTOWER_IDS,
  type LevelId,
} from "~/features/workbench/test-fixtures";

import { namesOf, splitTerms } from "./match";
import {
  LEVEL_KEY_TERMS,
  LEVEL_TERMS,
  TALLY_TERMS,
  TOY_TERM,
  TYPE_TERM,
  WHY_TERMS,
} from "./placements";
import { TERMS, termById } from "./terms";

const sentences = (text: string) => text.match(/[.!?](?=\s|$)/g)?.length ?? 0;

describe("the glossary data", () => {
  it("gives every term its own anchor", () => {
    const ids = TERMS.map((term) => term.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id, id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("has a word, a meaning and an example for every term, and no empty other name", () => {
    expect(TERMS.length).toBeGreaterThanOrEqual(30);
    for (const term of TERMS) {
      expect(term.term.trim(), term.id).not.toBe("");
      expect(term.short.trim(), term.id).not.toBe("");
      expect(term.example.trim(), term.id).not.toBe("");
      for (const other of term.aka) {
        expect(other.trim(), `${term.id} aka`).toBe(other);
        expect(other, `${term.id} aka`).not.toBe("");
      }
    }
  });

  it("keeps the meaning to one or two sentences and the example to one", () => {
    for (const term of TERMS) {
      expect(sentences(term.short), `${term.id} short`).toBeGreaterThanOrEqual(1);
      expect(sentences(term.short), `${term.id} short`).toBeLessThanOrEqual(2);
      expect(sentences(term.example), `${term.id} example`).toBe(1);
    }
  });

  it("never gives one name to two terms, so a chip or a search finds one answer", () => {
    const owner = new Map<string, string>();
    for (const term of TERMS) {
      for (const name of namesOf(term)) {
        const key = name.toLowerCase();
        expect(owner.get(key) ?? term.id, `"${name}" of ${term.id}`).toBe(term.id);
        owner.set(key, term.id);
      }
    }
  });

  it("links every warm-up to a lesson of the micro registry", () => {
    const linked = TERMS.filter((term) => term.lesson);
    expect(linked.length).toBeGreaterThan(0);
    for (const term of linked) {
      expect(findMicro(term.lesson?.zone ?? "", term.lesson?.id ?? ""), term.id).not.toBeNull();
    }
  });

  it("keeps the facts the engine has (a review of the texts against blocks.py and the levels)", () => {
    const own = (id: string) => {
      const term = termById(id);
      if (!term) throw new Error(`No term ${id}.`);
      return term;
    };
    // The watchdog blocks at `score >= threshold`: equal blocks too.
    expect(own("cho-gac").short).toContain("bằng hoặc cao hơn Ngưỡng sủa");
    // The three-kinds warm-up is about data kinds, not citations.
    expect(own("trich-dan").lesson).toBeUndefined();
    // A context window is not the bin: the budget is the bin's, the window is the model's.
    expect(own("thung-context").aka).not.toContain("cửa sổ ngữ cảnh");
    // The system prompt steers the brain and is not a lock.
    expect(own("lang-kinh").short).toContain("không phải là khóa");
    // L2's star 3 is the chunker's validity filter; Bập bênh is the fusion's second way to merge.
    expect(own("hieu-luc").short).toContain("sao 3");
    expect(namesOf(own("hieu-luc"))).toContain("Kính lọc hiệu lực");
    expect(namesOf(own("bap-benh"))).toEqual(expect.arrayContaining(["Bập bênh", "Độ nghiêng"]));
  });

  it("carries no brand name: the campus theme's name lives in its pack only", () => {
    const brand = ["vin", "uni"].join("");
    const all = JSON.stringify(TERMS).toLowerCase();
    expect(all).not.toContain(brand);
  });

  it("answers to every toy name of the bench, spelt as the bench spells it", () => {
    const names = (id: string) => {
      const term = termById(id);
      return term ? namesOf(term) : [];
    };
    for (const [type, toy] of Object.entries(TOY)) {
      const id = TOY_TERM[type];
      expect(id, `${type} has a toy term`).toBeDefined();
      expect(names(id ?? ""), `${type}: ${toy.name}`).toContain(toy.name);
    }
    // The knob toys a learner meets by name: each has a term that answers to it.
    for (const knob of [
      "Móc kéo",
      "Băng keo",
      "Lăng kính",
      "Máy đóng tem",
      "Ngưỡng sủa",
      "Bập bênh",
      "Kính lọc hiệu lực",
    ]) {
      const known = TERMS.some((term) =>
        namesOf(term).some((name) => name.toLowerCase() === knob.toLowerCase()),
      );
      expect(known, `knob ${knob}`).toBe(true);
    }
    const book = TERMS.find((term) => namesOf(term).includes(LEDGER_BOOK_VI.label));
    expect(book?.id).toBe("so-ghi");
  });
});

describe("the places that wire the glossary in", () => {
  const ids = [
    ...Object.values(LEVEL_TERMS).flat(),
    ...WHY_TERMS,
    ...Object.values(TOY_TERM),
    ...Object.values(TYPE_TERM),
    ...Object.values(TALLY_TERMS),
  ];

  it("name only terms that exist", () => {
    for (const id of ids) expect(termById(id), id).toBeDefined();
  });

  it("mark every term a level asks for in that level's own brief or goals", () => {
    for (const id of [...LEVEL_IDS, ...WATCHTOWER_IDS] as LevelId[]) {
      const { level } = testEnv(id);
      const asked = LEVEL_TERMS[id] ?? [];
      expect(asked.length, id).toBeGreaterThan(0);
      const marked = splitTerms([level.brief, ...level.stars_vi], asked)
        .flat()
        .flatMap((part) => (typeof part === "string" ? [] : [part.id]));
      expect([...marked].sort(), id).toEqual([...asked].sort());
    }
  });

  it("keep the notebook's key terms to a level's own words, never the ones every level uses", () => {
    expect(Object.keys(LEVEL_KEY_TERMS).sort()).toEqual(Object.keys(LEVEL_TERMS).sort());
    for (const [level, keys] of Object.entries(LEVEL_KEY_TERMS)) {
      expect(keys.length, level).toBeGreaterThan(0);
      for (const id of keys) {
        expect(LEVEL_TERMS[level], `${level}: ${id}`).toContain(id);
        expect(termById(id), id).toBeDefined();
        expect(
          ["agent", "token", "cau-thuong", "cau-mau", "cau-an", "cau-bay"],
          `${level}: ${id} is generic`,
        ).not.toContain(id);
      }
    }
  });

  it("mark each term of the 'Vì sao' menus in at least one reason", () => {
    const options = Object.values(WHY_MENU).flatMap((menus) =>
      Object.values(menus).flatMap((menu) => [menu.options]),
    );
    const marked = new Set(
      options.flatMap((menu) =>
        splitTerms(menu, WHY_TERMS)
          .flat()
          .flatMap((part) => (typeof part === "string" ? [] : [part.id])),
      ),
    );
    for (const id of WHY_TERMS) expect(marked.has(id), id).toBe(true);
  });
});
