import { describe, expect, it } from "vitest";

import { STORY_DATE } from "./config";
import { BUILD_MASK, COSINES, RECORDS, VARIANT_LOT, type Record_ } from "./content";
import {
  CONTROL,
  MASK,
  MASK_PATTERNS,
  MOJIBAKE,
  brokenSample,
  dedupe,
  dropExpired,
  hasPii,
  itemOf,
  maskPii,
  minWords,
  normalize,
  pii,
  requiredFields,
  seenFromStore,
  validity,
  wordCount,
  type Item,
  type Step,
} from "./stations";

const ALL = [...RECORDS, ...VARIANT_LOT];
const byId = (id: string): Record_ => {
  const r = ALL.find((x) => x.id === id);
  if (!r) throw new Error(id);
  return r;
};
const passage = (r: Pick<Record_, "tieu_de" | "noi_dung">) => `${r.tieu_de}\n${r.noi_dung}`;
const kept = (step: Step): Item => {
  if (!("keep" in step)) throw new Error(`dropped: ${JSON.stringify(step.drop)}`);
  return step.keep;
};
const reason = (step: Step) => ("drop" in step ? step.drop.reason : null);

describe("Kính PII", () => {
  it.each([
    ["gọi 0912 345 678 nhé", "gọi [đã che] nhé"],
    ["gọi 091 234 5678 nhé", "gọi [đã che] nhé"],
    ["gọi +84 912 345 678 nhé", "gọi [đã che] nhé"],
    ["gọi +84912345678 nhé", "gọi [đã che] nhé"],
    ["số 001 204 000 123", "số [đã che]"],
    ["số 001.204.000.123", "số [đã che]"],
    ["gọi 0912345678 nhé", "gọi [đã che] nhé"],
    ["gọi 0912.345.678 nhé", "gọi [đã che] nhé"],
    ["số 0381234567, số 0561234567, số 0771234567", "số [đã che], số [đã che], số [đã che]"],
    ["số 001204000123", "số [đã che]"],
    ["số 079303000456.", "số [đã che]."],
    ["thư a.b@x.example", "thư [đã che]"],
    ["thư tran.minh.k23@sinhvien.saomai.example.", "thư [đã che]."],
  ])("masks %s", (text, masked) => {
    expect(maskPii(text)).toBe(masked);
    expect(hasPii(text)).toBe(true);
  });

  it.each([
    // Dates, fees, years and the like.
    "ngày 15/10/2026",
    "từ 05/10/2026 đến 09/01/2027",
    "520.000 đồng",
    "1.263.600 đồng",
    "5.000.000 đồng",
    "năm học 2026–2027",
    "8 giờ ngày 28/10/2026",
    // Order-like numbers: too short, too long, a wrong lead, a province code that does not exist.
    "đơn số 0912345",
    "đơn số 09123456789",
    "mã giao dịch 2026100801",
    "số 0112345678",
    "hóa đơn 000123456789",
    "hóa đơn 097123456789",
    "hóa đơn 001504000123",
    "hóa đơn 0012045678901",
    "phòng 0123",
    // A separator between any two digits reads like a list, not a phone number.
    "gọi 09 12 34 56 78 nhé",
    "phòng 03 05 07 09 11",
    "ngày 09.10.2026 08 giờ",
    "điểm 08 09 10 07 08",
    "số 0912 345.678",
    "số 001 204000123",
    // A student code, and an @ with nothing around it.
    "mã SM23CN0418",
    "Hà Nội @ 2026",
  ])("leaves %s alone", (text) => {
    expect(maskPii(text)).toBe(text);
    expect(hasPii(text)).toBe(false);
  });

  it("uses the build's patterns, source for source, in the build's order", () => {
    const { token, ...patterns } = BUILD_MASK;
    expect(token).toBe(MASK);
    expect(Object.keys(patterns).sort()).toEqual(Object.keys(MASK_PATTERNS).sort());
    for (const [name, pattern] of Object.entries(MASK_PATTERNS)) {
      expect(pattern.source, name).toBe(patterns[name]);
      expect(pattern.flags, name).toBe("g");
    }
    expect(Object.keys(MASK_PATTERNS)).toEqual(["email", "cccd", "phone"]);
  });

  it("changes exactly the records whose masked cosines differ from their raw ones", () => {
    // The build embedded each record masked by the Python mask: a record it changed has other
    // masked cosines; one it left alone has the very same. The TypeScript mask must agree.
    const changedByTs = ALL.filter((r) => maskPii(passage(r)) !== passage(r)).map((r) => r.id);
    const changedByBuild = [...new Set(ALL.map((r) => r.id))].filter((id) =>
      Object.values(COSINES).some((row) => {
        const v = row[id];
        return v !== undefined && (v.masked !== v.raw || v.nfc_masked !== v.nfc);
      }),
    );
    expect(changedByTs).toEqual(["tb-24", "tb-x06"]);
    expect(changedByTs).toEqual(changedByBuild);
  });

  it("che rewrites the text and marks the record masked; chan drops a record with PII", () => {
    const item = itemOf(byId("tb-24"));
    const masked = kept(pii(item, "che"));
    expect(masked.masked).toBe(true);
    expect(masked.noi_dung).toContain(MASK);
    expect(hasPii(passage(masked))).toBe(false);
    expect(reason(pii(item, "chan"))).toBe("pii");
    expect(kept(pii(itemOf(byId("tb-02")), "chan")).masked).toBe(false);
  });
});

describe("Kính soi chữ", () => {
  it("flags exactly the broken records, and neither the NFD twins nor any clean one", () => {
    const broken = ALL.filter((r) => reason(validity(itemOf(r))) === "invalid").map((r) => r.id);
    expect(broken).toEqual(["tb-25", "tb-26", "tb-x04"]);
  });

  it.each([
    ["Há»c phÃ\u00AD", "Ã\u00AD"],
    ["Ä‘Ã¡n", "Ä‘"],
    ["ngÆ°á»i", "Æ°"],
    ["2026â€\u20132027", "â€\u2013"],
    ["NguyÃªn", "Ãª"],
    ["tá»\u00AB 8 giá»", "á»\u00AB"],
  ])("finds the mojibake in %s", (text, found) => {
    expect(brokenSample(text)).toBe(found);
  });

  it.each([
    ["C0", "a\u0001b"],
    ["DEL", "a\u007Fb"],
    ["C1 first", "a\u0080b"],
    ["C1 0x90", "a\u0090b"],
    ["C1 last", "a\u009Fb"],
  ])("finds a %s control character", (_, text) => {
    expect(CONTROL.test(text)).toBe(true);
    expect(brokenSample(text)).not.toBeNull();
  });

  it.each([
    "Hạn cuối nộp học phí học kỳ 1 năm học 2026–2027.",
    "XÃ HỘI, ÂM NHẠC, NGÃ BA",
    "“XÃ”, ‘NGÃ’, «XÃ», XÃ…, XÃ–HỘI, XÃ\u2014HỘI, XÃ€, XÃ™",
    "XÃ\u00A0HỘI, NGÃ\u00ADBA, ÂM°, ÂM·, XÃ•",
    "cá» rồi, «cá»",
    "ĐẠI HỌC SAO MAI: ĐĂNG KÝ, KHÁM SỨC KHỎE, HỌC PHÍ 2026–2027",
    "dòng 1\ndòng 2\tcột",
    "Thủ tục phúc khảo".normalize("NFD"),
    "giá 1.263.600 đồng, “trích dẫn” và …",
  ])("passes clean text: %s", (text) => {
    expect(MOJIBAKE.test(text)).toBe(false);
    expect(CONTROL.test(text)).toBe(false);
  });
});

describe("Máy là chữ and Máy soi trùng", () => {
  const one = itemOf(byId("tb-07"));
  const twin = itemOf(RECORDS.find((r) => r.id === "tb-07b") ?? byId("tb-07"));

  it("normalises the twin to tb-07's bytes", () => {
    expect(twin.noi_dung).not.toBe(one.noi_dung);
    const n = kept(normalize(twin));
    expect(n.noi_dung).toBe(one.noi_dung);
    expect(n.tieu_de).toBe(one.tieu_de);
    expect(n.nfc).toBe(true);
  });

  it("hashes the text as it stands: the twin passes before NFC and is caught after", () => {
    const before = seenFromStore([]);
    kept(dedupe(one, before));
    expect(reason(dedupe(twin, before))).toBeNull();

    const after = seenFromStore([]);
    kept(dedupe(kept(normalize(one)), after));
    expect(dedupe(kept(normalize(twin)), after)).toEqual({
      drop: { reason: "duplicate", detail: { reason: "duplicate", of: "tb-07" } },
    });
  });

  it("drops a second copy within a run, and another id's text already stored, not an update", () => {
    const seen = seenFromStore([{ id: "tb-13", noi_dung: byId("tb-13").noi_dung }]);
    const tb12 = itemOf(byId("tb-12"));
    kept(dedupe(tb12, seen));
    expect(reason(dedupe(tb12, seen))).toBe("duplicate");
    // The lot's NFD twin of tb-13, once normalised, is the stored tb-13's text.
    const x05 = kept(normalize(itemOf(byId("tb-x05"))));
    expect(dedupe(x05, seen)).toEqual({
      drop: { reason: "duplicate", detail: { reason: "duplicate", of: "tb-13" } },
    });
    // The same id already stored is an update, for the Công tắc ghi to decide.
    expect(
      reason(
        dedupe(
          itemOf(byId("tb-13")),
          seenFromStore([{ id: "tb-13", noi_dung: byId("tb-13").noi_dung }]),
        ),
      ),
    ).toBeNull();
  });
});

describe("Ô kiểm trường, Cân and Tem hạn", () => {
  it("finds the empty body and the missing date, and hieu_luc_den missing on open notices", () => {
    const fields = ["noi_dung", "ngay_ban_hanh"] as const;
    const missing = RECORDS.filter((r) => reason(requiredFields(itemOf(r), [...fields]))).map(
      (r) => r.id,
    );
    expect(missing).toEqual(["tb-27", "tb-28"]);
    const open = RECORDS.filter((r) => reason(requiredFields(itemOf(r), ["hieu_luc_den"])));
    expect(open.map((r) => r.id)).toEqual([
      "tb-07",
      "tb-07b",
      "tb-10",
      "tb-12",
      "tb-12",
      "tb-17",
      "tb-20",
    ]);
  });

  it("counts words of the body: tb-09 has 17, so Cân 15 keeps it and Cân 20 drops it", () => {
    const tb09 = itemOf(byId("tb-09"));
    expect(wordCount(tb09.noi_dung)).toBe(17);
    expect(wordCount("  một  hai\nba\tbốn ")).toBe(4);
    expect(reason(minWords(tb09, 15))).toBeNull();
    expect(reason(minWords(tb09, 17))).toBeNull();
    expect(minWords(tb09, 20)).toEqual({
      drop: { reason: "short", detail: { reason: "short", words: 17, min: 20 } },
    });
    // Every other notice with a body outweighs the heaviest Cân.
    const light = RECORDS.filter((r) => reason(minWords(itemOf(r), 40))).map((r) => r.id);
    expect(light).toEqual(["tb-09", "tb-27"]);
  });

  it("expires a notice whose last day is before the story day, never one without an end", () => {
    expect(STORY_DATE).toBe("2026-10-08");
    const expired = ALL.filter((r) => reason(dropExpired(itemOf(r)))).map((r) => r.id);
    expect(expired).toEqual(["tb-03", "tb-04", "tb-x03"]);
    const on = (hieu_luc_den: string | null) =>
      reason(dropExpired(itemOf({ ...byId("tb-01"), hieu_luc_den })));
    expect(on("2026-10-07")).toBe("expired");
    expect(on("2026-10-08")).toBeNull();
    expect(on(null)).toBeNull();
  });
});
