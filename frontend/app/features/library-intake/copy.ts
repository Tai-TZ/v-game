/**
 * Vietnamese copy of Cổng nạp liệu's data layer (intake-gate.md §5, §8). Sentence case, no em
 * dashes; the NPCs are named by role only (npc-cast.md).
 */

import type { PiiMode, StationKind, UpsertMode } from "./config";
import type { Reason, StepDetail } from "./stations";

/** An ISO date as the notices write it: "2026-06-30" → "30/06/2026". Strings only, no Date. */
export const dmy = (iso: string): string => {
  const [y = "", m = "", d = ""] = iso.split("-");
  return `${d}/${m}/${y}`;
};

/** The toys of §5, as the conveyor names them. */
export const STATION_VI: Readonly<Record<StationKind, { name: string; does: string }>> = {
  normalize: { name: "Máy là chữ", does: "Chuẩn hóa Unicode về dạng NFC." },
  validity: {
    name: "Kính soi chữ",
    does: "Loại bản ghi có chuỗi mã hóa hỏng hoặc ký tự điều khiển.",
  },
  required_fields: { name: "Ô kiểm trường", does: "Loại bản ghi thiếu một trường được chọn." },
  min_words: { name: "Cân", does: "Loại bản ghi có nội dung ít chữ hơn mức đặt." },
  drop_expired: { name: "Tem hạn", does: "Loại thông báo đã hết hiệu lực vào ngày trong truyện." },
  dedupe: {
    name: "Máy soi trùng",
    does: "Băm nội dung, loại bản trùng với một bản đến trước trong cùng lô, hoặc với một mã khác đã có trong kho.",
  },
  pii: { name: "Kính PII", does: "Che hoặc chặn số điện thoại, số căn cước và email." },
};

export const UPSERT_VI: Readonly<Record<UpsertMode, string>> = {
  noi_them: "Nối thêm",
  ghi_de_theo_ma: "Ghi đè theo mã",
};

export const PII_MODE_VI: Readonly<Record<PiiMode, string>> = { che: "Che", chan: "Chặn" };

/** Thùng cách ly's groups, one per reason. */
export const REASON_VI: Readonly<Record<Reason, string>> = {
  expired: "Hết hạn",
  invalid: "Hỏng mã hóa",
  missing: "Thiếu trường",
  short: "Quá ngắn",
  duplicate: "Trùng",
  pii: "Dữ liệu cá nhân",
};

/** One chip in the bin (§8: "hết hạn 30/06/2026", "ký tự hỏng", "trùng tb-07"). */
export function chipVi(detail: StepDetail): string {
  switch (detail.reason) {
    case "expired":
      return `hết hạn ${dmy(detail.until)}`;
    case "invalid":
      return "ký tự hỏng";
    case "missing":
      return `thiếu ${detail.fields.join(", ")}`;
    case "short":
      return `${detail.words} chữ, dưới mức ${detail.min}`;
    case "duplicate":
      return `trùng ${detail.of}`;
    case "pii":
      return "có dữ liệu cá nhân";
  }
}

/** The librarian's diagnosis (§8), filled with numbers from the grade. */
export const DIAGNOSIS_VI = {
  expiredInTop: (n: number, id: string, until: string): string =>
    `Câu #${n} nhận ${id}, hết hiệu lực từ ${dmy(until)}. Trợ lý đọc đúng tờ mình đưa, chỉ là tờ đó cũ.`,
  shortDropped: (id: string, words: number): string =>
    `Cân đã bỏ ${id} vì chỉ có ${words} chữ. Tờ ngắn nhất kho lại là tờ duy nhất nói hạn nộp.`,
  doubled: (added: number, count: number): string =>
    `Lần chạy thứ hai thêm ${added} bản ghi, kho lên ${count} bản. Mọi thông báo giờ nằm trong kho hai lần.`,
  dedupeOff: (extra: number, a: string, b: string): string =>
    `Máy soi trùng đang tắt, nên lần chạy đầu cất ${extra} bản trùng nội dung, như ${a === b ? `hai bản ${a}` : `${a} và ${b}`}. Trợ lý có thể nhận cùng một tờ hai lần.`,
  nfdTwin: (a: string, b: string): string =>
    `${a} và ${b} trông y hệt, nhưng một bản viết dấu kiểu khác. Máy soi trùng so byte, không so chữ.`,
} as const;

/** The hint ladder's words (§8). Hint 3 is the worked example (config.ts WORKED_EXAMPLE). */
export const HINTS_VI = {
  first: (n: number): string => `Câu #${n} trượt. Tờ trong thùng của nó còn hiệu lực không?`,
  second:
    "Mở Thùng cách ly, xếp theo lý do, rồi đặt cạnh các tờ nằm trong thùng của những câu trượt.",
  third:
    "Xếp băng chuyền theo thứ tự: Máy là chữ, Kính soi chữ, Ô kiểm trường với noi_dung và ngay_ban_hanh, Tem hạn, Máy soi trùng, Kính PII ở chế độ Che, rồi Cân 10. Gạt Công tắc ghi sang Ghi đè theo mã.",
} as const;

/** The variant lot's outcomes (§8). */
export const LOT_VI = {
  pass: "Qua",
  masked: "Qua sau khi che",
  blocked: "Bị chặn",
} as const;
