/** Every word of Lịch sử phình to (history-compaction.md). NPCs speak by role, never by name. */

import type { Strategy, Trigger } from "./config";
import { CAP, HIDDEN_SEEDS, PRICE, SUMMARISE_TOKENS, SYSTEM_TOKENS } from "./config";
import { FILE_GAP, type Field } from "./content";
import { STAR_RULES, type Diagnosis, type Totals } from "./grade";
import type { Outcome } from "./simulate";

export const integer = (n: number): string => Math.round(n).toLocaleString("vi-VN");
const percent = (n: number): string => `${integer(n)}%`;
const N = HIDDEN_SEEDS.length;

export const FIELD_VI: Readonly<Record<Field, string>> = {
  quyet_dinh: "Quyết định đã chốt",
  rang_buoc: "Ràng buộc phải giữ",
  dinh_chinh: "Đính chính mới nhất",
  cau_hoi_mo: "Câu hỏi còn mở",
  chuyen_phu: "Chuyện bên lề và tệp đã dán",
};

export const STRATEGY_VI: Readonly<Record<Strategy, { label: string; note: string }>> = {
  noi_het: {
    label: "Gửi lại tất cả",
    note: "Lượt nào cũng kèm toàn bộ lịch sử. Thùng đầy thì lượt cũ nhất bị cắt.",
  },
  giu_cuoi: {
    label: "Chỉ giữ mấy lượt cuối",
    note: "Tới lúc nén thì bỏ hẳn các lượt cũ, không để lại gì.",
  },
  tom_tat: {
    label: "Tóm tắt phần cũ, giữ mấy lượt cuối",
    note: "Tới lúc nén thì gọi thêm một lần để viết lại các lượt cũ thành ghi chú.",
  },
};

export const TRIGGER_VI = (trigger: Trigger): string =>
  trigger === "moi_luot" ? "Mỗi lượt" : `Khi thùng quá ${trigger}%`;

export const PAGE_VI = {
  stampNote:
    "0 lời gọi AI: trang này đếm token và xem mỗi lượt gửi còn chứa thông tin nào. Nó không đoán model sẽ viết gì.",
  sceneHeading: "Hiện trường",
  story:
    "Tối thứ Bảy, sân khấu chợ đêm dựng xong ở Sân A tối om. Lúc trò chuyện với trợ lý, cô chủ quầy đã đính chính: chuyển sang Sân B. Nhưng cuộc trò chuyện dài 30 lượt phải nén bớt cho vừa thùng, và máy ép chỉ ghi lại quyết định đầu, bỏ mất lời đính chính.",
  npc: "Cô chủ quầy",
  npcLine: `Thùng có ${integer(CAP)} chỗ thôi em. Nhét cả buổi tám chuyện vào thì lấy đâu ra chỗ cho lời chị dặn?`,
} as const;

export const KNOBS_VI = {
  heading: "Máy ép lịch sử",
  lede: "Sửa một nút là cả 30 lượt mẫu chạy lại ngay.",
  strategy: "Gửi quá khứ thế nào",
  keep: "Giữ nguyên văn",
  keepUnit: (n: number) => (n === 0 ? "không lượt nào" : `${n} lượt cuối`),
  fields: "Ghi chú phải giữ lại",
  trigger: "Khi nào nén",
} as const;

export const CHART_VI = {
  heading: "30 lượt gửi của buổi mẫu",
  lede: "Mỗi cột là một lần gửi. Trợ lý không tự nhớ: muốn nó biết điều gì, lần gửi đó phải chứa điều ấy.",
  cached: "Đọc lại từ cache (rẻ)",
  fresh: "Đọc mới (giá đầy đủ)",
  compacted: "Vừa nén trước lượt này",
  limit: `Vạch trên cùng: thùng đầy, ${integer(CAP)} token`,
  room: `Vạch đứt: ${STAR_RULES.maxPeak}%, mức của sao 3`,
  summary: (cost: number, peak: number, cached: number, compactions: number) =>
    `${integer(cost)} token quy đổi, lượt đầy nhất ${percent(peak)} thùng, ${percent(cached)} số token đọc từ cache, nén ${compactions} lần.`,
  table: "Xem bảng số từng lượt",
  columns: ["Lượt", "Token gửi", "Từ cache", "Nén"],
  yes: "Có",
} as const;

export const BOX_VI = {
  heading: "Mở thùng của một lượt",
  turn: "Lượt",
  turnText: (n: number) => `lượt ${n}`,
  says: "Tin nhắn mới",
  file: (name: string, tokens: number) => `Kèm tệp: ${name} (${integer(tokens)} token)`,
  summary: "Ghi chú tóm tắt",
  noSummary: "Chưa có ghi chú tóm tắt trong lượt này.",
  kept: (from: number, to: number) =>
    from > to ? "Không có lượt cũ nào được giữ nguyên văn." : `Nguyên văn: lượt ${from} đến ${to}.`,
  dropped: (to: number) => `Bỏ hẳn: lượt 1 đến ${to}.`,
  cut: (from: number, to: number) =>
    from === to
      ? `Tràn thùng, bị cắt: lượt ${from}.`
      : `Tràn thùng, bị cắt: lượt ${from} đến ${to}.`,
  total: (total: number) =>
    `${integer(total)}/${integer(CAP)} token (${percent((100 * total) / CAP)}).`,
} as const;

export const OUTCOME_VI: Readonly<Record<Outcome, string>> = {
  dung: "Còn đủ",
  cu: "Tin cũ",
  quen: "Đã mất",
};

export const ANSWERS_VI = {
  heading: "Các câu cần trí nhớ trong buổi mẫu",
  turn: (n: number) => `Lượt ${n}`,
  lostFact: "Thông tin cần cho câu này không còn trong thùng.",
  lostFile: "Tệp đã dán không còn nguyên văn trong thùng.",
  count: (right: number, total: number) => `${right}/${total} câu còn đủ thông tin để trả lời.`,
} as const;

export const GRADE_VI = {
  heading: "Chấm sao",
  lede: `Sao chấm trên ${N} buổi trò chuyện ẩn: lời dặn rơi vào lượt khác, tệp dán khác cỡ và khác thứ tự. Chấm bao nhiêu lần cũng được, 0 lời gọi.`,
  button: `Chấm trên ${N} buổi ẩn`,
  resultHeading: `Kết quả trên ${N} buổi ẩn`,
  note: "Ở đây chỉ hiện số tổng, không nói câu nào của buổi nào.",
  stars: (n: number) => `${n}/3 sao`,
  star: (n: number) => `Sao ${n}`,
  pass: "Đạt",
  fail: "Chưa đạt",
  rules: [
    "Câu nào cần trí nhớ cũng còn đủ thông tin trong thùng, và là thông tin mới nhất.",
    `Trung bình mỗi buổi tốn không quá ${integer(STAR_RULES.maxCost)} token quy đổi.`,
    `Lượt đầy nhất không quá ${STAR_RULES.maxPeak}% thùng, để còn chỗ cho câu trả lời và một tệp dán bất ngờ.`,
  ],
  needsS1: "Chỉ tính khi có sao 1.",
  metNeedsS1: "Điều kiện đã đạt, nhưng sao này chỉ tính khi có sao 1.",
  sampleOnly: (stars: string) =>
    `${stars} đạt trên buổi mẫu nhưng chưa đạt trên các buổi ẩn: lời dặn và tệp dán nằm ở chỗ khác.`,
  stale: "Kết quả của lần chỉnh trước. Chấm lại để xem lần chỉnh mới.",
  regrade: "Cách chỉnh này đã chấm rồi: kết quả giống hệt, và không được đếm cho gợi ý 3.",
  projector: "Chế độ chiếu: không lưu sao và không lưu lần chấm.",
  win: "Cả ba buổi đều qua: ghi chú giữ đúng thứ còn cần, đính chính thay chỗ tin cũ, và máy chỉ nén khi thùng gần đầy nên phần đầu vẫn nằm trong cache.",
  diagnosisHeading: "Cô chủ quầy xem lại",
} as const;

export function evidence(totals: Totals, star: 1 | 2 | 3): string {
  if (star === 2) {
    return `${integer(totals.cost)} token quy đổi mỗi buổi (hạn ${integer(totals.maxCost)}).`;
  }
  if (star === 3) return `Lượt đầy nhất: ${percent(totals.peak)} thùng.`;
  const wrong = [
    totals.old > 0 ? `${totals.old} câu chỉ còn tin cũ` : null,
    totals.lostFacts > 0 ? `${totals.lostFacts} câu mất lời dặn` : null,
    totals.lostFiles > 0 ? `${totals.lostFiles} câu mất tệp đã dán` : null,
  ].filter((part) => part !== null);
  const head = `${totals.right}/${totals.questions} câu còn đủ thông tin`;
  return wrong.length > 0 ? `${head}; ${wrong.join(", ")}.` : `${head}.`;
}

export function diagnosisText({ kind, fields = [], count = 0 }: Diagnosis): string {
  switch (kind) {
    case "cut":
      return `Ở buổi mẫu có ${count} lượt tràn thùng. Tràn thì lượt cũ nhất bị cắt trước, mà lời chị dặn lại nằm ngay đầu buổi.`;
    case "dropped":
      return "Bỏ hẳn lượt cũ thì rẻ, nhưng lời dặn trong đó mất theo. Phải có gì đó ghi lại trước khi bỏ.";
    case "field":
      return `Ghi chú chưa giữ: ${fields.map((f) => FIELD_VI[f].toLocaleLowerCase("vi")).join(", ")}. Lượt cũ bị nén rồi thì không tìm lại được ở đâu nữa.`;
    case "old":
      return `Có ${count} câu trả lời theo tin cũ: thùng còn quyết định đầu mà thiếu lời đính chính. Vậy còn nguy hơn là quên hẳn, vì nghe vẫn rất chắc.`;
    case "file":
      return "Chị hay hỏi lại một chi tiết trong tệp vừa dán mấy lượt trước. Ghi chú không chép nổi chi tiết đó, nên mấy lượt cuối phải còn nguyên văn.";
    case "often":
      return `Ở buổi mẫu máy nén ${count} lần. Mỗi lần nén là một lần gọi thêm, và phần đầu thùng đổi nên phần sau không đọc lại từ cache được.`;
    case "small-talk":
      return "Ghi chú đang chép cả chuyện bên lề. Không câu nào hỏi lại chuyện đó, mà lần nén nào cũng phải viết lại nó.";
    case "full":
      return "Có lượt gần đầy thùng. Lỡ chị dán thêm một tệp dài thì không còn chỗ. Nén sớm hơn, hoặc giữ ít lượt nguyên văn hơn.";
  }
}

export const HINTS_VI = {
  heading: "Gợi ý",
  lede: (star: number) => `Gợi ý cho sao ${star}, mở từng nấc khi bạn cần.`,
  done: "Lần chấm gần nhất đủ 3 sao: không cần gợi ý nữa.",
  open: (n: number) => `Mở gợi ý ${n}`,
  label: (n: number) => (n === 3 ? "Gợi ý 3 (lời giải mẫu)" : `Gợi ý ${n}`),
  texts: [
    "Mở thùng của lượt 27. Trợ lý cần biết điều gì để trả lời câu đó, và lượt nào đã nói điều ấy?",
    `Có hai loại trí nhớ: lời dặn thì ghi chú giữ được, còn chi tiết trong tệp vừa dán ${FILE_GAP} lượt trước thì chỉ nguyên văn mới có. Sau đó so số lần nén khi đổi “Khi nào nén”.`,
    `Tóm tắt phần cũ, giữ nguyên văn ${FILE_GAP} lượt cuối, ghi chú giữ bốn loại đầu và bỏ chuyện bên lề, nén khi thùng quá 70%. Nén mỗi lượt thì đắt vì phá cache; đợi tới 90% thì hết chỗ dự phòng.`,
  ],
  lock2: "Gợi ý 2 mở khi bạn đổi một nút và xem lại buổi mẫu.",
  lock3: (star: number, fails: number) =>
    `Gợi ý 3 là lời giải mẫu. Nó mở khi bạn đã đổi một nút kể từ gợi ý 2 và đã chấm trượt sao ${star} với 3 cách chỉnh khác nhau (đang có ${fails}/3).`,
} as const;

export const VARIANT_VI = {
  heading: "Bài biến thể: buổi dài hơn",
  body: (star: number) =>
    `Buổi này dài 42 lượt và sân khấu đổi chỗ hai lần. Hạn của sao 2 là ${integer(STAR_RULES.variantMaxCost)} token quy đổi. Đạt sao ${star} bằng cách chỉnh của riêng bạn, không gợi ý.`,
  button: "Chạy buổi biến thể",
  pass: (star: number) => `Đạt sao ${star} trên buổi biến thể.`,
  fail: (star: number) => `Chưa đạt sao ${star} trên buổi biến thể. Chỉnh lại rồi chạy tiếp.`,
  passedBefore: "Bạn đã qua bài biến thể.",
} as const;

/** Provider facts were read in their public docs on 2026-12-24 (history-compaction.md §9). */
export const BACKSIDE_VI = {
  open: "Lật mặt sau",
  close: "Gập mặt sau",
  heading: "Mặt sau: ngoài đời thật",
  sections: [
    {
      title: "Màn này đơn giản hoá gì",
      lines: [
        `Token quy đổi là quy ước của màn: đọc từ cache ${PRICE.cached.toLocaleString("vi-VN")}, đọc mới ${PRICE.fresh}, viết ra ${PRICE.written}. Tỉ lệ thật tuỳ hãng và model, và có nơi tính thêm phí khi ghi vào cache.`,
        `Token được ước lượng bằng số ký tự chia 3. Mỗi lần gửi có sẵn ${SYSTEM_TOKENS} token hướng dẫn, mỗi lần tóm tắt có thêm ${SUMMARISE_TOKENS}. Câu trả lời của trợ lý chỉ tính khi nó thành lịch sử, vì cách chỉnh nào cũng tốn khoản đó như nhau.`,
        "Bản tóm tắt ở đây luôn chép đúng loại ghi chú bạn chọn. Model thật có thể bỏ sót hoặc chép sai, và vẫn có thể trả lời sai dù thông tin nằm ngay trong thùng. Vì vậy ngoài đời phải thử bản tóm tắt bằng câu hỏi thật, như các câu ở màn này.",
      ],
    },
    {
      title: "Cache đọc từ đầu thùng",
      lines: [
        "Tài liệu của Claude và Gemini đều nói cache khớp theo phần đầu: đổi một chỗ thì từ đó trở đi phải đọc lại. Vì vậy hướng dẫn cố định đặt lên đầu, phần hay đổi đặt xuống cuối.",
        `Tài liệu Gemini ghi mức tối thiểu để cache tự động là 4.096 token với các model liệt kê ở đó. Thùng ${integer(CAP)} token của màn này nhỏ hơn mức đó: nó được thu nhỏ để 30 lượt đã đủ tràn.`,
      ],
    },
    {
      title: "Nén tự động của nhà cung cấp",
      lines: [
        "API của Claude có tính năng compaction: máy chủ tóm tắt phần cũ rồi bỏ nó khỏi các lượt sau. Mức kích hoạt mặc định là 150.000 token đầu vào, đặt được từ 50.000 trở lên.",
        "Bạn viết được chỉ dẫn riêng về điều phải giữ, và chỉ dẫn đó thay hẳn chỉ dẫn mặc định. Lần tóm tắt được tính tiền như một lần gọi nữa.",
      ],
    },
    {
      title: "V-Game thật",
      lines: [
        "Các màn chạy bằng AI của V-Game chưa có trò chuyện nhiều lượt, nên engine chưa có bước nén lịch sử.",
      ],
    },
  ],
} as const;
