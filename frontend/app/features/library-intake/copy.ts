/**
 * Vietnamese copy of Cổng nạp liệu (intake-gate.md §3, §5, §8). Sentence case, no em dashes.
 * The code keys the NPCs by role (librarian, apprentice); no theme pack's NPC name appears here
 * (npcs.test.ts), and their lines follow npc-cast.md.
 */

import type { PiiMode, StationKind, UpsertMode } from "./config";
import type { Field } from "./content";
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
    a === b
      ? `Máy soi trùng đang tắt, nên lần chạy đầu cất ${extra} bản trùng nội dung, như hai bản ${a}. Kho giữ cùng một tờ nhiều lần, nên số bản ghi trong kho lớn hơn số thông báo thật.`
      : `Máy soi trùng đang tắt, nên lần chạy đầu cất ${extra} bản trùng nội dung, như ${a} và ${b}. Kho giữ cùng một tờ dưới hai mã, nên cả hai có thể cùng vào thùng của một câu.`,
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

// --- The page (library-intake design §3) ------------------------------------------------------

/**
 * Who speaks on the page, keyed by role: the librarian (who hands out the task) and her
 * apprentice (who caused the rush). Shown as npc-cast.md and the Library's own pages present
 * them (workbench copy.ts: "Cô Lan", "Thủ thư ca tối").
 */
export const NPC_VI = {
  librarian: { name: "Cô Lan", role: "Thủ thư ca tối" },
  apprentice: { name: "Bống", role: "Học việc ca tối" },
} as const;

/** The head of the page: the story of scenario §3, told in text (design §3.2). */
export const PAGE_VI = {
  stampNote:
    "0 lời gọi AI: dây chuyền và kho chạy ngay trong trình duyệt, còn cosine của mỗi câu với mỗi bản ghi đã được tính sẵn từ chỉ mục.",
  sceneHeading: "Hiện trường",
  story:
    "Phòng đào tạo vừa gửi 30 thông báo cho năm học 2026–2027. Bống nạp hết trong năm phút. Sáng hôm sau, quầy tra cứu nhận ba lời than:",
  complaints: [
    "Trợ lý báo lịch thi của năm ngoái.",
    "Một câu trả lời đầy ký tự lạ.",
    "Thùng của một câu chứa hai đoạn y hệt nhau.",
  ],
  apprenticeLine: "Em nạp hết cho nhanh ạ. Lọc làm gì cho mất công.",
  librarianLine: "Trợ lý không bịa đâu. Nó đọc đúng những gì mình đưa vào.",
} as const;

/** Field names as the notices carry them, with what they hold. */
export const FIELD_VI: Readonly<Record<Field, string>> = {
  noi_dung: "nội dung",
  ngay_ban_hanh: "ngày ban hành",
  hieu_luc_den: "hiệu lực đến",
};

/** The conveyor: seven stations in order, each with its switch and its knob. */
export const CONVEYOR_VI = {
  heading: "Băng chuyền",
  lede: "30 bản ghi đi qua các trạm từ trên xuống. Trạm tắt cho mọi bản ghi đi qua. Đổi thứ tự bằng nút Lên và Xuống.",
  step: (index: number): string => `Trạm ${index + 1}`,
  on: "Bật",
  up: "Lên",
  down: "Xuống",
  upLabel: (name: string): string => `Đưa ${name} lên`,
  downLabel: (name: string): string => `Đưa ${name} xuống`,
  moved: (name: string, index: number): string => `${name} giờ ở trạm ${index + 1}.`,
  fields: "Trường phải có",
  minWords: "Mức tối thiểu",
  words: (n: number): string => `${n} chữ`,
  piiMode: "Khi gặp dữ liệu cá nhân",
  storyDate: (date: string): string => `Ngày trong truyện: ${dmy(date)}.`,
  dropped: (k: number): string => `Loại ${k} bản ở lần chạy gần nhất.`,
  upsertHeading: "Công tắc ghi",
  upsertNote: {
    noi_them: "Mỗi lần chạy thêm bản ghi vào cuối kho, kể cả bản đã có cùng mã.",
    ghi_de_theo_ma: "Bản ghi cùng mã thay bản cũ trong kho.",
  } as Readonly<Record<UpsertMode, string>>,
} as const;

/** "Chạy dây chuyền" and what it left (scenario §5). */
export const RUN_VI = {
  heading: "Chạy thử",
  button: "Chạy dây chuyền",
  next: [
    "Lần bấm này là lần chạy 1, từ kho trống.",
    "Lần bấm này là lần chạy 2, như cron sáng hôm sau: cùng 30 bản ghi, trên kho lần 1 để lại.",
    "Lần bấm này bắt đầu lại từ kho trống.",
  ],
  notRun: "Chưa chạy lần nào, kho đang trống.",
  reset: "Dây chuyền vừa đổi, nên kho được làm trống. Bấm Chạy dây chuyền để chạy lại.",
  done: (n: number, count: number, dropped: number): string =>
    `Xong lần chạy ${n}: kho có ${count} bản ghi, ${dropped} bản vào thùng cách ly.`,
} as const;

export const STORE_VI = {
  heading: "Kho",
  after: (n: number): string => `Sau lần chạy ${n}`,
  count: (k: number): string => `${k} bản ghi`,
  added: (m: number): string => `lần 2 thêm ${m} bản`,
  copies: (k: number): string => `${k} bản trùng mã với một bản đã có`,
  list: "Xem mã trong kho",
  empty: "Kho trống.",
} as const;

export const BIN_VI = {
  heading: (n: number): string => `Thùng cách ly, lần chạy ${n}`,
  empty: "Thùng trống: không bản ghi nào bị loại.",
  group: (reason: string, k: number): string => `${reason} (${k})`,
} as const;

/** "Chiếu câu mẫu" (scenario §5): what each visible case would receive, never which is right. */
export const PROBE_VI = {
  heading: "Chiếu câu mẫu",
  lede: "Đèn pin chiếu 3 câu mẫu lên kho hiện tại và cho xem 3 bản ghi trợ lý sẽ nhận ở mỗi câu, kèm hạng và cosine. Đèn không nói bản nào là đáp án.",
  button: "Chiếu câu mẫu",
  needRun: "Chạy dây chuyền trước để có kho mà chiếu.",
  question: (n: number): string => `Câu mẫu ${n}`,
  rank: (r: number): string => `Hạng ${r}`,
  cosine: "Cosine",
  none: "Kho trống, không bản ghi nào vào thùng của câu này.",
  against: (n: number): string => `Chiếu trên kho sau lần chạy ${n}.`,
} as const;

/**
 * A stored title made safe to read: control characters (C0 but tab and newline, DEL, the C1
 * block) are invisible in the page, so each shows as U+FFFD. A broken record's mojibake stays as
 * it is: those are the "ký tự lạ" of the second complaint.
 */
// eslint-disable-next-line no-control-regex -- finding control characters is this pattern's job
const CONTROLS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/gu;
export const readable = (text: string): string => text.replace(CONTROLS, "\uFFFD");

const COSINE_FORMAT = new Intl.NumberFormat("vi-VN", {
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});
/** A cosine in Vietnamese notation: 0.8123 → "0,8123". */
export const cosineVi = (cos: number): string => COSINE_FORMAT.format(cos);
