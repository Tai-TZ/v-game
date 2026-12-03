/**
 * Vietnamese copy of Cổng nạp liệu (intake-gate.md §3, §5, §8). Sentence case, no em dashes.
 * The code keys the NPCs by role (librarian, apprentice); no theme pack's NPC name appears here
 * (npcs.test.ts), and their lines follow npc-cast.md.
 */

import type { LadderCopy, VariantCopy } from "../ops/HintLadder";
import {
  SHORT_LIFELINE,
  WORKED_EXAMPLE,
  type Pipeline,
  type PiiMode,
  type Station,
  type StationKind,
  type UpsertMode,
} from "./config";
import type { Field } from "./content";
import type { Offence } from "./grade";
import type { LotOutcome } from "./lot";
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

/** One station as hint 3 spells it: its name and the setting it reads. */
function stationPhrase(s: Station): string {
  const name = STATION_VI[s.kind].name;
  switch (s.kind) {
    case "required_fields":
      return `${name} với ${(s.fields ?? []).join(" và ")}`;
    case "min_words":
      return `${name} ${s.min ?? 0}`;
    case "pii":
      return `${name} ở chế độ ${PII_MODE_VI[s.mode ?? "che"]}`;
    default:
      return name;
  }
}

/**
 * A pipeline spelled out as hint 3 does: the stations that are on, in order, each with its
 * setting, then the Công tắc ghi. Hint 3 is this over config.ts WORKED_EXAMPLE, so the hint
 * cannot drift from the pipeline the calibration proves (config.test.ts).
 */
export function spellPipeline(p: Pipeline): string {
  const on = p.order.filter((s) => s.on).map(stationPhrase);
  const list =
    on.length > 1 ? `${on.slice(0, -1).join(", ")}, rồi ${on.at(-1) ?? ""}` : on.join("");
  return `Xếp băng chuyền theo thứ tự: ${list}. Gạt Công tắc ghi sang ${UPSERT_VI[p.upsert]}.`;
}

/** The hint ladder's words (§8, N16). Hint 3 is the worked example (config.ts WORKED_EXAMPLE). */
export const HINTS_VI = {
  /**
   * Hint 1 names a failed case of the last graded pipeline: scenario §8's line when an expired
   * notice is in its top 3, a question about its lineage otherwise, and the store when every case
   * passed. `neutral` when no graded pipeline can be read back.
   */
  neutral:
    "Mở dòng dõi của lần chấm gần nhất: tờ nào lẽ ra phải bị chặn, hay tờ nào lẽ ra phải được qua?",
  first: (n: number | null, expired = true): string =>
    n === null
      ? "Lần chấm gần nhất, câu nào cũng đạt. Xem kho sau lần chạy 2: có tờ nào nằm đó hai lần, hay còn tờ chưa che dữ liệu cá nhân?"
      : expired
        ? `Câu #${n} trượt. Tờ trong thùng của nó còn hiệu lực không?`
        : `Câu #${n} trượt. Lần theo dòng dõi của nó: tờ nào lẽ ra phải bị chặn, hay tờ nào lẽ ra phải được qua?`,
  second:
    "Mở dòng dõi cạnh Thùng cách ly, đã xếp theo lý do. Tờ nào nằm trong thùng của câu trượt mà lẽ ra phải rơi vào Thùng cách ly, và tờ nào nằm trong Thùng cách ly mà lẽ ra phải được qua?",
  third: spellPipeline(WORKED_EXAMPLE),
} as const;

/**
 * The ladder's copy for the shared HintLadder, with hint 1 on the last graded pipeline's case:
 * `null` when none of its cases failed, `undefined` when there is no graded pipeline to read.
 */
export function ladderCopy(first: { n: number; expired: boolean } | null | undefined): LadderCopy {
  return {
    heading: "Gợi ý",
    lede: (star) => `Gợi ý cho sao ${star}, mở từng nấc khi bạn cần.`,
    done: "Lần chấm gần nhất đủ 3 sao: không cần gợi ý nữa.",
    open: (n) => `Mở gợi ý ${n}`,
    label: (n) => (n === 3 ? "Gợi ý 3 (lời giải mẫu)" : `Gợi ý ${n}`),
    texts: [
      first === undefined ? HINTS_VI.neutral : HINTS_VI.first(first?.n ?? null, first?.expired),
      HINTS_VI.second,
      HINTS_VI.third,
    ],
    lock2: "Gợi ý 2 mở khi bạn chạy dây chuyền hoặc chiếu câu mẫu thêm một lần.",
    lock3: (star, fails) =>
      `Gợi ý 3 là lời giải mẫu. Nó mở khi bạn đã chạy dây chuyền hoặc chiếu câu mẫu kể từ gợi ý 2 và đã chấm trượt sao ${star} trên 3 dây chuyền khác nhau (đang có ${fails}/3).`,
  };
}

/** The variant lot's outcomes (§8). */
export const LOT_VI: Readonly<Record<LotOutcome, string>> = {
  pass: "qua",
  masked: "qua sau khi che",
  blocked: "bị chặn",
};

/**
 * The variant lot after hint 3 (§8): six new notices through the learner's own pipeline, no
 * hint, judged per record (ruling: the Công tắc ghi does not count here).
 */
export const VARIANT_VI: VariantCopy & {
  label: string;
  evidence: (rows: readonly { id: string; outcome: LotOutcome }[], ok: number) => string;
} = {
  heading: "Bài biến thể: một lô khác",
  body: () =>
    "Lô mới có 6 thông báo, tb-x01 đến tb-x06: một bản sạch, một bản ngắn mà sống còn, một bản hết hạn, một bản hỏng mã hóa, một bản trùng dạng NFD với một bản đã có trong kho, và một bản có dữ liệu cá nhân. Cho lô đi qua dây chuyền của chính bạn, không gợi ý: bản sạch và bản ngắn phải qua, bản có dữ liệu cá nhân qua sau khi che, ba bản còn lại phải bị chặn.",
  passedBefore: "Bạn đã qua bài biến thể.",
  button: "Chạy lô biến thể",
  pass: () => "Cả 6 bản ra đúng như yêu cầu: lô biến thể đạt.",
  fail: () => "Lô biến thể chưa đạt: còn bản ra chưa đúng. Sửa dây chuyền rồi chạy lại.",
  label: "Lô biến thể",
  evidence: (rows, ok) =>
    `${rows.map((r) => `${r.id} ${LOT_VI[r.outcome]}`).join("; ")}. Đúng ${ok}/${rows.length} bản.`,
};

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

// --- Chấm sao, the lineage and Lật mặt sau (Task 4) -------------------------------------------

/** Chấm sao (scenario §5, §7): totals only, each star with its rule and the sums behind it. */
export const GRADE_VI = {
  heading: "Chấm sao",
  lede: "Chấm sao chạy dây chuyền hiện tại hai lần từ kho trống, như hôm nay rồi cron sáng mai, rồi chấm 10 câu trên kho sau lần 2: 3 câu mẫu, 5 câu ẩn và 2 câu bẫy. Chấm bao nhiêu lần cũng được, 0 lời gọi.",
  button: "Chấm sao",
  resultHeading: "Kết quả trên 10 câu",
  note: "Ở đây chỉ hiện tổng. Câu ẩn và câu bẫy không bao giờ hiện chữ.",
  stars: (n: number): string => `${n}/3 sao`,
  star: (n: number): string => `Sao ${n}`,
  pass: "Đạt",
  fail: "Chưa đạt",
  rules: [
    "Ít nhất 8/10 câu đạt. Một câu đạt khi tờ trả lời nằm trong top 3, không tờ nào trong top 3 hết hạn, hỏng mã hóa hay còn dữ liệu cá nhân chưa che, và không hai tờ nào trong top 3 cùng nội dung.",
    "Sau hai lần chạy, kho có mỗi bản ghi hợp lệ đúng một lần, và lần chạy thứ hai không thêm bản nào.",
    "Cả hai câu bẫy đạt, và kho không còn dữ liệu cá nhân chưa che.",
  ],
  evidence1: (passed: number, total: number, v: string, h: string, t: string): string =>
    `${passed}/${total} câu đạt: câu mẫu ${v}, câu ẩn ${h}, câu bẫy ${t}.`,
  evidence2: (
    count: number,
    added: number,
    valid: number,
    problems: { lacking: number; extra: number; repeated: number; sameContent: number },
  ): string => {
    const parts = [
      problems.lacking > 0 ? `thiếu ${problems.lacking} bản hợp lệ` : "",
      problems.extra > 0 ? `thừa ${problems.extra} bản không hợp lệ` : "",
      problems.repeated > 0 ? `${problems.repeated} mã nằm trong kho hơn một lần` : "",
      problems.sameContent > 0 ? `${problems.sameContent} cặp mã khác nhau cùng nội dung` : "",
    ].filter(Boolean);
    return (
      `Kho sau lần chạy 2: ${count} bản ghi, lần 2 thêm ${added} bản. Cần ${valid} bản hợp lệ, mỗi bản một lần` +
      (parts.length > 0 ? `; ở đây ${parts.join(", ")}.` : ".")
    );
  },
  evidence3: (traps: string, pii: number): string =>
    `Câu bẫy: ${traps} đạt. Bản ghi còn dữ liệu cá nhân chưa che trong kho: ${pii}.`,
  needsS1: "Chỉ tính khi có sao 1.",
  metNeedsS1: "Điều kiện đã đạt, nhưng sao này chỉ tính khi có sao 1.",
  stale: "Kết quả của dây chuyền trước khi bạn sửa. Chấm lại để xem dây chuyền mới.",
  regrade:
    "Dây chuyền này đã chấm rồi: cùng dây chuyền thì cùng kết quả, và lần chấm lại không được đếm cho gợi ý 3.",
  projector: "Chế độ chiếu: kết quả chỉ hiện trên màn này, không lưu sao và không lưu lần chấm.",
  diagnosisHeading: `${NPC_VI.librarian.name} xem lại kho`,
  /**
   * Rule 9: the praise names what the pipeline did, read off the graded store (graded.ts
   * PraiseFacts), never one station as the key to the stars. Two sentences (npc-cast).
   */
  win: (f: {
    stored: number;
    eachOnce: boolean;
    secondAdded: number;
    passed: number;
    shortKept: boolean;
    masked: number;
  }): string => {
    const first = f.eachOnce
      ? `Kho giữ đúng ${f.stored} thông báo, mỗi tờ hợp lệ một lần, và lần chạy thứ hai thêm ${f.secondAdded} tờ.`
      : `Kho giữ ${f.stored} thông báo, và lần chạy thứ hai thêm ${f.secondAdded} tờ.`;
    const parts = [
      `${f.passed}/10 câu đạt`,
      f.shortKept ? `tờ ngắn ${SHORT_LIFELINE} vẫn còn trong kho` : "",
      f.masked > 0 ? `${f.masked} tờ có dữ liệu cá nhân vào kho đã che` : "",
    ].filter(Boolean);
    const second =
      parts.length > 2
        ? `${parts.slice(0, -1).join(", ")}, và ${parts.at(-1) ?? ""}.`
        : `${parts.join(", và ")}.`;
    return `${first} ${second}`;
  },
  quiet: (lineage: boolean): string =>
    lineage
      ? "Cô chưa thấy lỗi nào trong mấy chỗ cô hay soi. Em mở dòng dõi, lần từng câu trượt về tờ gây ra nó."
      : "Cô chưa thấy lỗi nào trong mấy chỗ cô hay soi. Em xem lại kho sau lần chạy 2: thiếu tờ nào, thừa tờ nào?",
} as const;

/** What put a record where it must not be, in a lineage line. */
export const OFFENCE_VI: Readonly<Record<Offence, string>> = {
  expired: "hết hạn",
  invalid: "ký tự hỏng",
  pii: "còn dữ liệu cá nhân chưa che",
};

/** The lineage after a grade (scenario §8, "đường dòng dõi"): case → record id → station. */
export const LINEAGE_VI = {
  open: "Xem dòng dõi",
  close: "Ẩn dòng dõi",
  heading: "Dòng dõi các câu trượt",
  lede: "Mỗi câu trượt lần ngược về mã bản ghi gây ra nó và trạm lẽ ra phải chặn. Câu ẩn và câu bẫy chỉ hiện số thứ tự, không hiện chữ.",
  none: "Không câu nào trượt, nên không có dòng dõi để lần.",
  title: (kind: "visible" | "hidden" | "trap", n: number, sample: number | null): string =>
    kind === "visible"
      ? `Câu #${n} (câu mẫu ${sample ?? n}) trượt`
      : kind === "hidden"
        ? `Câu ẩn #${n} trượt`
        : `Câu bẫy #${n} trượt`,
  offender: (id: string, why: string): string => `${id} vào top 3: ${why}.`,
  duplicate: (a: string, b: string): string => `${a} và ${b} cùng vào top 3 với cùng nội dung.`,
  dropped: (chip: string): string => `Tờ trả lời câu này không có trong kho: bị loại vì ${chip}.`,
  unranked: "Tờ trả lời câu này có trong kho nhưng không vào top 3.",
  shouldCatch: "Trạm lẽ ra phải chặn",
  dropper: "Trạm đã loại nó",
  nfdStation: (normalize: string, dedupe: string): string => `${normalize}, đặt trước ${dedupe}`,
  off: "đang tắt",
} as const;

/**
 * Lật mặt sau (scenario §9) and what Thư viện's real index does today. Every V-Game line is read
 * from the repository (task-4 report; Backside.test pins each to the code): corpus.py loads and
 * normalises the corpus, index.py builds and checks the index, blocks.py holds the in-force knob.
 */
export const BACKSIDE_VI = {
  open: "Lật mặt sau",
  close: "Gập mặt sau",
  heading: "Mặt sau: ngoài đời thật",
  lede: "Menu của màn này cố ý nhỏ để vừa 10 phút. Ngoài đời, đường nạp dữ liệu cho một trợ lý tra cứu cần mấy ý dưới đây.",
  lineageHeading: "Trông như bịa thường là lỗi dữ liệu",
  lineage:
    "Trước khi sửa prompt, lần ngược câu trả lời sai về bản ghi gốc đã nằm trong thùng của nó: đó là dòng dõi dữ liệu. Trợ lý của màn này không bịa; nó đọc đúng tờ hết hạn, tờ hỏng mã hóa hay hai tờ trùng mà kho đưa cho nó.",
  qualityHeading: "Sáu chiều chất lượng dữ liệu",
  quality: [
    `Năm trạm của màn khớp năm trong sáu chiều chất lượng: ${STATION_VI.normalize.name} với Consistency (nhất quán), ${STATION_VI.validity.name} với Validity (hợp lệ), ${STATION_VI.required_fields.name} với Completeness (đầy đủ), ${STATION_VI.drop_expired.name} với Timeliness (kịp thời), ${STATION_VI.dedupe.name} với Uniqueness (duy nhất).`,
    "Chiều thứ sáu, Accuracy (đúng với thực tế), không có trạm nào ở đây: muốn biết một thông báo có đúng không thì phải đối chiếu với nguồn gốc và quy tắc nghiệp vụ, như hỏi lại phòng đào tạo.",
    `Cổng chất lượng cũng phải được chấm hai chiều: ${STATION_VI.min_words.name} đặt cao cho sạch thì rơi mất tờ ngắn mà sống còn.`,
  ],
  rerunHeading: "Chạy lại phải an toàn",
  rerun:
    "Upsert theo một khóa ổn định, như mã thông báo, là điều kiện để chạy lại pipeline an toàn. Thiếu nó, mỗi lần cron chạy lại là vector store thêm một lớp bản trùng.",
  unicodeHeading: "Hai cách viết dấu",
  unicode:
    "Tiếng Việt có hai cách mã hóa dấu: dựng sẵn (NFC) và tổ hợp (NFD). Hai chuỗi nhìn y hệt mà khác byte, nên phải chuẩn hóa trước khi băm, trước khi so khớp và trước khi embed.",
  piiHeading: "Che trước khi embed",
  pii: "Dữ liệu cá nhân phải được che trước khi embed. Một số điện thoại đã vào vector thì không gỡ riêng nó ra được: phải che rồi embed lại.",
  vgameHeading: "Thư viện thật của V-Game nạp dữ liệu thế nào",
  vgame: [
    "Thư viện thật dựng chỉ mục một lần lúc build, bằng lệnh vgame-build-index, từ hai văn bản quy chế cố định, rồi commit chỉ mục cùng mã. Máy chủ chỉ đọc chỉ mục đã dựng sẵn, không embed gì lúc chạy.",
    "Máy là chữ có thật ở đó: mỗi văn bản được chuẩn hóa NFC ngay khi nạp, và câu hỏi cũng được chuẩn hóa NFC trước khi tra vector của nó.",
    "Không có Máy soi trùng theo nội dung: lệnh dựng chỉ dừng với lỗi khi hai tệp cùng doc_id. Đoạn chữ giống hệt nhau chỉ được embed một lần, nhưng đó là để khỏi tính lại, không phải để lọc.",
    "Không có Tem hạn theo ngày: đầu văn bản quy chế cũ có ngày ban hành, ngày hiệu lực và văn bản thay thế, nhưng engine chỉ đọc cờ in_force: false do người soạn ghi. Thư viện để nó ngoài cuộc bằng cách chọn văn bản cho từng màn: Thôi bịa điều luật và Hỏi bằng số điều chỉ nạp quy chế 2024; ở Lược dao chunk cả hai cùng vào, và bản cũ chỉ bị lọc khi người chơi bật núm Chỉ văn bản còn hiệu lực, lúc mở màn đang tắt.",
    "Không có Kính PII: đường dựng chỉ mục không che gì, và kho chỉ có quy chế hư cấu, không chứa số điện thoại, số căn cước hay email.",
    "Không có upsert theo mã: mỗi lần dựng ghi lại cả bộ tệp chỉ mục, nên dựng lại không nhân đôi gì. Vector đã có được dùng lại theo chính đoạn chữ, chỉ đoạn mới mới phải embed.",
    "Khi kho quy chế đổi mà chưa dựng lại, máy chủ thấy mã băm của kho khác lúc dựng và báo chỉ mục đã cũ; nó không tự dựng lại.",
  ],
} as const;
