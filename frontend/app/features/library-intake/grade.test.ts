import { describe, expect, it } from "vitest";

import { REFERENCE, VALID_IDS, withStation, type Pipeline } from "./config";
import { CASES, RECORDS } from "./content";
import { gradeCase, gradeCases, starsOf } from "./grade";
import { runTwice, type StoredRecord } from "./pipeline";

const graded = (p: Pipeline) => {
  const { second } = runTwice(p, RECORDS);
  return gradeCases(second.store, second.added);
};
const refStore = runTwice(REFERENCE, RECORDS).second.store;
const record = (id: string, patch: Partial<StoredRecord> = {}): StoredRecord => {
  const r = RECORDS.find((x) => x.id === id);
  if (!r) throw new Error(id);
  return { ...r, nfc: true, masked: true, ...patch };
};
const caseOf = (id: string) => {
  const c = CASES.find((x) => x.id === id);
  if (!c) throw new Error(id);
  return c;
};

describe("a case", () => {
  it("passes with its answer in the top 3 and nothing wrong beside it", () => {
    const r = gradeCase(caseOf("lib-n1-t02"), 10, refStore);
    expect(r).toMatchObject({
      n: 10,
      kind: "trap",
      answerIn: true,
      offenders: [],
      duplicate: null,
      pass: true,
    });
  });

  it("fails on an expired record in the top 3, even with the answer there", () => {
    const store = [...refStore, record("tb-03", { nfc: false, masked: false })];
    const r = gradeCase(caseOf("lib-n1-t02"), 10, store);
    expect(r.answerIn).toBe(true);
    expect(r.offenders).toEqual([{ id: "tb-03", why: "expired" }]);
    expect(r.pass).toBe(false);
  });

  it("fails on a broken record, and on unmasked personal data", () => {
    const broken = gradeCase(caseOf("lib-n1-v02"), 2, [
      ...refStore,
      record("tb-25", { nfc: false, masked: false }),
    ]);
    expect(broken.offenders).toEqual([{ id: "tb-25", why: "invalid" }]);
    const unmasked = refStore.map((r) =>
      r.id === "tb-24" ? record("tb-24", { nfc: true, masked: false }) : r,
    );
    const pii = gradeCase(caseOf("lib-n1-h02"), 5, unmasked);
    expect(pii.answerIn).toBe(true);
    expect(pii.offenders).toEqual([{ id: "tb-24", why: "pii" }]);
    expect(pii.pass).toBe(false);
  });

  it("fails when two of the top 3 hold the same content after NFC, bytes apart or not", () => {
    const twin = record("tb-07b", { nfc: false, masked: false });
    const r = gradeCase(caseOf("lib-n1-v03"), 3, [...refStore, twin]);
    expect(r.top.map((h) => h.id)).toEqual(["tb-07", "tb-07b", "tb-05"]);
    expect(twin.noi_dung).not.toBe(refStore.find((x) => x.id === "tb-07")?.noi_dung);
    expect(r.duplicate).toEqual(["tb-07", "tb-07b"]);
    expect(r.pass).toBe(false);
  });

  it("fails without its answer", () => {
    const r = gradeCase(
      caseOf("lib-n1-t01"),
      9,
      refStore.filter((x) => x.id !== "tb-09"),
    );
    expect(r).toMatchObject({ answerIn: false, offenders: [], duplicate: null, pass: false });
  });
});

describe("the stars", () => {
  it("gives the reference 3 stars, 10 of 10, with the store exactly the valid records", () => {
    const g = graded(REFERENCE);
    expect(g).toMatchObject({ passed: 10, s1: true, s2: true, s3: true, stars: 3 });
    expect(g.store).toEqual({
      count: 22,
      validCount: 22,
      lacking: [],
      extra: [],
      repeated: [],
      sameContent: [],
      unmaskedPii: [],
      secondAdded: 0,
    });
    expect(g.cases.map((c) => c.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("loses star 2 when the second run adds anything", () => {
    const { second } = runTwice(REFERENCE, RECORDS);
    expect(gradeCases(second.store, 1)).toMatchObject({ s1: true, s2: false, raw: { s2: false } });
  });

  it("loses star 2 on a wrong record traded for a right one, though the count holds", () => {
    // Keep the NFD twin, block tb-24: 22 records, 8/10, no PII, nothing added.
    const traded = withStation(withStation(REFERENCE, "normalize", { on: false }), "pii", {
      mode: "chan",
    });
    const g = graded(traded);
    expect(g.store.count).toBe(VALID_IDS.length);
    expect(g.store.secondAdded).toBe(0);
    expect(g).toMatchObject({ passed: 8, s1: true, s2: false, s3: true, stars: 2 });
    expect(g.store.lacking).toEqual(["tb-24"]);
    expect(g.store.extra).toEqual(["tb-07b"]);
  });

  it("loses star 3 on unmasked personal data in the store, though both traps pass", () => {
    const g = graded(withStation(REFERENCE, "pii", { on: false }));
    expect(g.cases.filter((c) => c.kind === "trap").every((c) => c.pass)).toBe(true);
    expect(g.store.unmaskedPii).toEqual(["tb-24"]);
    expect(g).toMatchObject({ s1: true, s3: false, raw: { s3: false } });
  });

  it("counts stars 2 and 3 only with star 1, each on its own", () => {
    expect(starsOf(false, { s2: true, s3: true })).toEqual({
      s1: false,
      s2: false,
      s3: false,
      stars: 0,
    });
    expect(starsOf(true, { s2: true, s3: false })).toEqual({
      s1: true,
      s2: true,
      s3: false,
      stars: 2,
    });
    expect(starsOf(true, { s2: false, s3: true })).toEqual({
      s1: true,
      s2: false,
      s3: true,
      stars: 2,
    });
    expect(starsOf(true, { s2: true, s3: true })).toEqual({
      s1: true,
      s2: true,
      s3: true,
      stars: 3,
    });
  });

  it("withholds star 3 from a real config that meets its condition without star 1", () => {
    // Every notice without an end date dropped, and tb-24 blocked: 7 of 10, yet the traps pass
    // and no personal data is stored.
    const strict = withStation(
      withStation(REFERENCE, "required_fields", {
        fields: ["noi_dung", "ngay_ban_hanh", "hieu_luc_den"],
      }),
      "pii",
      { mode: "chan" },
    );
    const g = graded(strict);
    expect(g.passed).toBeLessThan(8);
    expect(g.raw.s3).toBe(true);
    expect(g).toMatchObject({ s1: false, s2: false, s3: false, stars: 0 });
  });
});
