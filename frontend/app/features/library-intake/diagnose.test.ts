import { describe, expect, it } from "vitest";

import { NAIVE, REFERENCE, withStation, type Pipeline } from "./config";
import { RECORDS } from "./content";
import { DIAGNOSIS_VI } from "./copy";
import { diagnose } from "./diagnose";
import { gradeCases } from "./grade";
import { runTwice } from "./pipeline";

const lines = (p: Pipeline) => {
  const run = runTwice(p, RECORDS);
  return diagnose(p, run, gradeCases(run.second.store, run.second.added));
};

/** Sentences: runs ending in . ? ! (npcs.test.ts's rule). */
const sentences = (line: string) => line.split(/(?<=[.?!])['"”]?\s+/u).filter(Boolean);

describe("the librarian's diagnosis", () => {
  it("says nothing on the reference", () => {
    expect(lines(REFERENCE)).toEqual([]);
  });

  it("names the expired notice, the doubling and the missing dedupe on the starter", () => {
    expect(lines(NAIVE["I-N1"])).toEqual([
      {
        kind: "expired_in_top",
        n: 1,
        id: "tb-04",
        until: "2026-01-10",
        text: "Câu #1 nhận tb-04, hết hiệu lực từ 10/01/2026. Trợ lý đọc đúng tờ mình đưa, chỉ là tờ đó cũ.",
      },
      {
        kind: "doubled",
        added: 30,
        count: 60,
        text: "Lần chạy thứ hai thêm 30 bản ghi, kho lên 60 bản. Mọi thông báo giờ nằm trong kho hai lần.",
      },
      {
        // tb-07b (same text as tb-07 after NFC) and tb-12's second copy.
        kind: "dedupe_off",
        extra: 2,
        a: "tb-07",
        b: "tb-07b",
        text: "Máy soi trùng đang tắt, nên lần chạy đầu cất 2 bản trùng nội dung, như tb-07 và tb-07b. Kho giữ cùng một tờ dưới hai mã, nên cả hai có thể cùng vào thùng của một câu.",
      },
    ]);
  });

  it("takes its numbers from the run, not from the template", () => {
    expect(lines(NAIVE["I-N4"])).toEqual([
      { kind: "doubled", added: 22, count: 44, text: DIAGNOSIS_VI.doubled(22, 44) },
    ]);
    expect(lines(NAIVE["I-N2"])).toEqual([
      {
        kind: "short_dropped",
        id: "tb-09",
        words: 17,
        text: DIAGNOSIS_VI.shortDropped("tb-09", 17),
      },
    ]);
    // Without Tem hạn but with the rest, v01 (case #1) meets last year's exam schedule first.
    const noStamp = lines(withStation(REFERENCE, "drop_expired", { on: false }));
    expect(noStamp[0]).toMatchObject({ kind: "expired_in_top", n: 1, id: "tb-04" });
    expect(noStamp.map((l) => l.kind)).toEqual(["expired_in_top"]);
  });

  it("names the NFD pair when Máy soi trùng let it through, not when it was off", () => {
    for (const p of [NAIVE["I-N3"], NAIVE["I-N5"]]) {
      expect(lines(p)).toEqual([
        {
          kind: "nfd_twin",
          a: "tb-07",
          b: "tb-07b",
          text: DIAGNOSIS_VI.nfdTwin("tb-07", "tb-07b"),
        },
      ]);
    }
    const off = lines(withStation(REFERENCE, "dedupe", { on: false }));
    expect(off.map((l) => l.kind)).not.toContain("nfd_twin");
  });

  it("says how many duplicates got in when Máy soi trùng is off, and nothing when none did", () => {
    // Overwrite by id keeps tb-12 once; the normalised twin is the one duplicate left.
    expect(lines(withStation(REFERENCE, "dedupe", { on: false }))).toEqual([
      {
        kind: "dedupe_off",
        extra: 1,
        a: "tb-07",
        b: "tb-07b",
        text: DIAGNOSIS_VI.dedupeOff(1, "tb-07", "tb-07b"),
      },
    ]);
    // Appending keeps tb-12's two copies as well.
    const appended = lines({
      ...withStation(REFERENCE, "dedupe", { on: false }),
      upsert: "noi_them",
    });
    expect(appended.find((l) => l.kind === "dedupe_off")).toMatchObject({ extra: 2 });
    // Retrieval collapses same-id copies, so the line about tb-12 speaks of the store only.
    const sameId = DIAGNOSIS_VI.dedupeOff(1, "tb-12", "tb-12");
    expect(sameId).toContain("như hai bản tb-12.");
    expect(sameId).toContain("Kho giữ cùng một tờ nhiều lần");
    expect(sameId).not.toMatch(/thùng|Trợ lý/u);
    expect(sentences(sameId).length).toBeLessThanOrEqual(2);
    // Requiring hieu_luc_den drops tb-07, its twin and tb-12: no duplicate left, no line.
    const noTwin = withStation(withStation(REFERENCE, "dedupe", { on: false }), "required_fields", {
      fields: ["noi_dung", "ngay_ban_hanh", "hieu_luc_den"],
    });
    expect(lines(noTwin).map((l) => l.kind)).not.toContain("dedupe_off");
  });

  it("keeps every line to two finished sentences, without an em dash", () => {
    const all = [
      DIAGNOSIS_VI.expiredInTop(3, "tb-04", "2026-01-10"),
      DIAGNOSIS_VI.shortDropped("tb-09", 17),
      DIAGNOSIS_VI.doubled(22, 44),
      DIAGNOSIS_VI.dedupeOff(2, "tb-07", "tb-07b"),
      DIAGNOSIS_VI.nfdTwin("tb-07", "tb-07b"),
    ];
    for (const line of all) {
      expect(sentences(line).length, line).toBeLessThanOrEqual(2);
      expect(line).toMatch(/[.?!]$/u);
      expect(line).not.toContain("\u2014");
      expect(line).not.toMatch(/bạn đã thua/iu);
    }
  });
});
