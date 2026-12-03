import { describe, expect, it } from "vitest";

import { NAIVE, REFERENCE, VALID_IDS, moveStation, withStation } from "./config";
import { RECORDS } from "./content";
import { runOnce, runTwice, variantOf } from "./pipeline";

const ids = (store: { id: string }[]) => store.map((r) => r.id);

describe("the conveyor", () => {
  it("is deterministic and leaves its input alone", () => {
    const before = JSON.stringify(RECORDS);
    const a = runTwice(REFERENCE, RECORDS);
    const b = runTwice(REFERENCE, RECORDS);
    expect(a).toEqual(b);
    expect(JSON.stringify(RECORDS)).toBe(before);
  });

  it("stores the reference's 22 valid notices once, in arrival order, and quarantines 8", () => {
    const { first, second } = runTwice(REFERENCE, RECORDS);
    expect([...ids(first.store)].sort()).toEqual([...VALID_IDS]);
    expect(ids(first.store)).toEqual(
      RECORDS.map((r) => r.id).filter(
        (id, i, all) => VALID_IDS.includes(id) && all.indexOf(id) === i,
      ),
    );
    expect(first.added).toBe(22);
    expect(first.quarantine.map((q) => `${q.id}:${q.reason}`)).toEqual([
      "tb-03:expired",
      "tb-04:expired",
      "tb-07b:duplicate",
      "tb-12:duplicate",
      "tb-25:invalid",
      "tb-26:invalid",
      "tb-27:missing",
      "tb-28:missing",
    ]);
    expect(second.store).toEqual(first.store);
    expect(second.added).toBe(0);
  });

  it("doubles the store when it appends twice, and does not when it overwrites by id", () => {
    const append = runTwice(NAIVE["I-N4"], RECORDS);
    expect(append.first.store).toHaveLength(22);
    expect(append.second.store).toHaveLength(44);
    expect(append.second.added).toBe(22);
    const overwrite = runTwice(REFERENCE, RECORDS);
    expect(overwrite.second.store).toHaveLength(22);
    expect(overwrite.second.added).toBe(0);
  });

  it("lets tb-12's second copy overwrite the first by id when nothing dedupes", () => {
    const noDedupe = withStation(REFERENCE, "dedupe", { on: false });
    const { first } = runTwice(noDedupe, RECORDS);
    expect(ids(first.store).filter((id) => id === "tb-12")).toHaveLength(1);
    expect(first.added).toBe(23); // tb-07b, normalised, is a second id with tb-07's text
    const appended = runTwice({ ...noDedupe, upsert: "noi_them" }, RECORDS);
    expect(ids(appended.first.store).filter((id) => id === "tb-12")).toHaveLength(2);
  });

  it("lets the order decide: Máy soi trùng before Máy là chữ lets the NFD twin through", () => {
    const nfcFirst = runTwice(REFERENCE, RECORDS).first;
    const dedupeFirst = runTwice(moveStation(REFERENCE, "dedupe", 0), RECORDS).first;
    expect(nfcFirst.quarantine.some((q) => q.id === "tb-07b")).toBe(true);
    expect(dedupeFirst.quarantine.some((q) => q.id === "tb-07b")).toBe(false);
    const twin = dedupeFirst.store.find((r) => r.id === "tb-07b");
    const one = dedupeFirst.store.find((r) => r.id === "tb-07");
    // Normalised after the dedupe: the store now holds tb-07's bytes twice.
    expect(twin?.noi_dung).toBe(one?.noi_dung);
  });

  it("names the first station that drops a record", () => {
    // tb-27 is both empty and short: Ô kiểm trường names it in the reference, Cân when first.
    const { quarantine } = runOnce(
      REFERENCE,
      RECORDS.filter((r) => r.id === "tb-03"),
    );
    expect(quarantine).toEqual([
      { id: "tb-03", reason: "expired", detail: { reason: "expired", until: "2026-06-30" } },
    ]);
    const short = runOnce(
      moveStation(withStation(REFERENCE, "min_words", { min: 40 }), "min_words", 0),
      RECORDS.filter((r) => r.id === "tb-27"),
    );
    expect(short.quarantine[0]?.reason).toBe("short");
  });

  it("reads each stored record's variant off what the stations did to it", () => {
    expect(variantOf({ nfc: false, masked: false })).toBe("raw");
    expect(variantOf({ nfc: true, masked: false })).toBe("nfc");
    expect(variantOf({ nfc: false, masked: true })).toBe("masked");
    expect(variantOf({ nfc: true, masked: true })).toBe("nfc_masked");
    const tb24 = (p: typeof REFERENCE) =>
      runOnce(
        p,
        RECORDS.filter((r) => r.id === "tb-24"),
      ).store[0];
    expect(tb24(REFERENCE)).toMatchObject({ nfc: true, masked: true });
    expect(tb24(withStation(REFERENCE, "pii", { on: false }))).toMatchObject({ masked: false });
    expect(tb24(withStation(REFERENCE, "normalize", { on: false }))).toMatchObject({ nfc: false });
  });
});
