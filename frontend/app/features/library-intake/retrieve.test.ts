import { describe, expect, it } from "vitest";

import { NAIVE, REFERENCE } from "./config";
import { CASES, COSINES, RECORDS } from "./content";
import { runTwice, type StoredRecord } from "./pipeline";
import { rank, top3 } from "./retrieve";

const refStore = runTwice(REFERENCE, RECORDS).second.store;
const stored = (id: string, nfc: boolean, masked: boolean): StoredRecord => {
  const r = RECORDS.find((x) => x.id === id);
  if (!r) throw new Error(id);
  return { ...r, nfc, masked };
};

describe("Vòm Sao's top 3", () => {
  it("reads the precomputed table: every answer first in the reference store", () => {
    for (const c of CASES) {
      const top = top3(c.id, refStore);
      expect(top).toHaveLength(3);
      expect(top[0]?.id, c.id).toBe(c.answer_id);
      for (const hit of top) expect(hit.cos).toBe(COSINES[c.id]?.[hit.id]?.[hit.variant]);
    }
  });

  it("pins the reference's top 3 for t02 and v01 to the table", () => {
    expect(top3("lib-n1-t02", refStore).map((h) => [h.id, h.cos])).toEqual([
      ["tb-02", 0.88],
      ["tb-14", 0.8476],
      ["tb-09", 0.8335],
    ]);
    expect(top3("lib-n1-v01", refStore).map((h) => h.id)).toEqual(["tb-05", "tb-19", "tb-09"]);
  });

  it("puts last year's fees first for t02 when nothing filters", () => {
    const raw = runTwice({ ...NAIVE["I-N1"], upsert: "ghi_de_theo_ma" }, RECORDS).second.store;
    expect(top3("lib-n1-t02", raw).map((h) => h.id)).toEqual(["tb-03", "tb-02", "tb-14"]);
  });

  it("reads each record in the form it was stored in", () => {
    const masked = top3("lib-n1-h02", refStore)[0];
    expect(masked).toMatchObject({ id: "tb-24", variant: "nfc_masked", cos: 0.8694 });
    const plain = top3("lib-n1-h02", [stored("tb-24", false, false)])[0];
    expect(plain).toMatchObject({ variant: "raw", cos: 0.8719 });
    expect(top3("lib-n1-h02", [stored("tb-24", false, true)])[0]?.variant).toBe("masked");
    expect(top3("lib-n1-v03", [stored("tb-07b", false, false)])[0]?.cos).toBe(0.8919);
    expect(top3("lib-n1-v03", [stored("tb-07b", true, false)])[0]?.cos).toBe(0.9021);
  });

  it("breaks a tie by id, whatever the store's order", () => {
    // tb-07b normalised embeds as tb-07's text: the same cosine.
    const store = [stored("tb-07b", true, false), stored("tb-07", true, false)];
    expect(rank("lib-n1-v03", store).map((h) => h.id)).toEqual(["tb-07", "tb-07b"]);
    expect(rank("lib-n1-v03", [...store].reverse()).map((h) => h.id)).toEqual(["tb-07", "tb-07b"]);
  });

  it("shows a record appended twice once, by its first copy, but two ids with one text twice", () => {
    const doubled = runTwice(NAIVE["I-N4"], RECORDS).second.store;
    expect(doubled).toHaveLength(44);
    const top = top3("lib-n1-v03", doubled);
    expect(top.map((h) => h.id)).toEqual(["tb-07", "tb-05", "tb-20"]);
    expect(top[0]?.index).toBe(doubled.findIndex((r) => r.id === "tb-07"));
    expect(rank("lib-n1-v03", doubled)).toHaveLength(22);
    // The NFD twin is another id: still its own candidate.
    const twins = [stored("tb-07", true, false), stored("tb-07b", false, false)];
    expect(rank("lib-n1-v03", [...twins, ...twins]).map((h) => h.id)).toEqual(["tb-07", "tb-07b"]);
  });

  it("refuses a case or a record the table does not hold", () => {
    expect(() => top3("lib-n1-zz", refStore)).toThrow();
    expect(() => top3("lib-n1-v01", [{ ...stored("tb-01", false, false), id: "tb-99" }])).toThrow();
  });
});
