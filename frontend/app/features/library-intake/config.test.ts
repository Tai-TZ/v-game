import { describe, expect, it } from "vitest";

import {
  MIN_WORDS_VALUES,
  NAIVE,
  REFERENCE,
  SHORT_LIFELINE,
  STARTER,
  STATION_KINDS,
  VALID_IDS,
  WORKED_EXAMPLE,
  moveStation,
  type Pipeline,
} from "./config";
import { CASES, RECORDS } from "./content";
import { HINTS_VI, PII_MODE_VI, STATION_VI, UPSERT_VI, chipVi, dmy, spellPipeline } from "./copy";
import { brokenSample, isExpired } from "./stations";

const kinds = (p: Pipeline) => p.order.map((s) => s.kind);

describe("the catalogue", () => {
  it("offers Cân from 0 to 40 words in steps of 5", () => {
    expect(MIN_WORDS_VALUES).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40]);
  });

  it("lays every station out once in each config", () => {
    for (const p of [REFERENCE, WORKED_EXAMPLE, STARTER, ...Object.values(NAIVE)]) {
      expect([...kinds(p)].sort()).toEqual([...STATION_KINDS].sort());
    }
  });

  it("builds the naive configs as design §4 says", () => {
    expect(NAIVE["I-N1"].order.every((s) => !s.on)).toBe(true);
    expect(NAIVE["I-N1"].upsert).toBe("noi_them");
    expect(NAIVE["I-N2"].order.find((s) => s.kind === "min_words")?.min).toBe(25);
    expect(NAIVE["I-N3"].order.find((s) => s.kind === "normalize")?.on).toBe(false);
    expect(NAIVE["I-N4"].upsert).toBe("noi_them");
    const n5 = kinds(NAIVE["I-N5"]);
    expect(n5.indexOf("dedupe")).toBeLessThan(n5.indexOf("normalize"));
    expect(NAIVE["I-N5"].order.every((s) => s.on)).toBe(true);
    expect(moveStation(REFERENCE, "dedupe", 5)).toEqual(REFERENCE);
  });

  it("derives the valid records from the data: complete, current, clean and first of their text", () => {
    const seen = new Set<string>();
    const valid: string[] = [];
    for (const r of RECORDS) {
      const key = `${r.tieu_de}\n${r.noi_dung}`.normalize("NFC");
      const ok =
        r.noi_dung.trim() !== "" &&
        r.ngay_ban_hanh !== null &&
        !isExpired(r) &&
        brokenSample(`${r.tieu_de}\n${r.noi_dung}`) === null &&
        !seen.has(key);
      seen.add(key);
      if (ok) valid.push(r.id);
    }
    expect(valid.sort()).toEqual([...VALID_IDS]);
  });

  it("names t01's answer as the short lifeline", () => {
    expect(CASES.find((c) => c.id === "lib-n1-t01")?.answer_id).toBe(SHORT_LIFELINE);
  });
});

describe("the copy", () => {
  it("spells out hint 3's worked example: every station it turns on, in order, and the switch", () => {
    const text = HINTS_VI.third;
    expect(text).toBe(
      "Xếp băng chuyền theo thứ tự: Máy là chữ, Kính soi chữ, Ô kiểm trường với noi_dung và ngay_ban_hanh, Tem hạn, Máy soi trùng, Kính PII ở chế độ Che, rồi Cân 10. Gạt Công tắc ghi sang Ghi đè theo mã.",
    );
    // Read back: the stations in the text's order are WORKED_EXAMPLE's, each with its setting.
    const names = STATION_KINDS.map((k) => [k, STATION_VI[k].name] as const);
    const named = names
      .map(([kind, name]) => ({ kind, at: text.indexOf(name) }))
      .filter((n) => n.at >= 0)
      .sort((a, b) => a.at - b.at)
      .map((n) => n.kind);
    expect(named).toEqual(WORKED_EXAMPLE.order.filter((s) => s.on).map((s) => s.kind));
    expect(WORKED_EXAMPLE.order.every((s) => s.on)).toBe(true);
    const station = (kind: string) => WORKED_EXAMPLE.order.find((s) => s.kind === kind);
    const min = station("min_words")?.min ?? -1;
    expect(min).toBeLessThan(20); // scenario §8: "hạ Cân xuống dưới 20"
    expect(text).toContain(`Cân ${min}.`);
    expect(text).toContain(`Kính PII ở chế độ ${PII_MODE_VI[station("pii")?.mode ?? "chan"]}`);
    expect(text).toContain(
      `Ô kiểm trường với ${(station("required_fields")?.fields ?? []).join(" và ")},`,
    );
    expect(text).toContain(UPSERT_VI[WORKED_EXAMPLE.upsert]);
    // And it is the worked example, not the reference it differs from (Cân's place and level).
    expect(text).not.toBe(spellPipeline(REFERENCE));
    expect(text).toBe(spellPipeline(WORKED_EXAMPLE));
  });

  it("says what Máy soi trùng compares: the batch, and other ids already stored", () => {
    expect(STATION_VI.dedupe.does).toContain("trong cùng lô");
    expect(STATION_VI.dedupe.does).toContain("một mã khác đã có trong kho");
  });

  it("writes chips and dates the way the notices do", () => {
    expect(dmy("2026-06-30")).toBe("30/06/2026");
    expect(chipVi({ reason: "expired", until: "2026-06-30" })).toBe("hết hạn 30/06/2026");
    expect(chipVi({ reason: "duplicate", of: "tb-07" })).toBe("trùng tb-07");
    expect(chipVi({ reason: "invalid", sample: "á»" })).toBe("ký tự hỏng");
    expect(chipVi({ reason: "short", words: 17, min: 25 })).toBe("17 chữ, dưới mức 25");
    expect(chipVi({ reason: "missing", fields: ["noi_dung"] })).toBe("thiếu noi_dung");
  });

  it("uses no em dash", () => {
    const all = JSON.stringify([
      STATION_VI,
      UPSERT_VI,
      PII_MODE_VI,
      HINTS_VI.second,
      HINTS_VI.third,
      HINTS_VI.first(3),
    ]);
    expect(all).not.toContain("\u2014");
  });
});
