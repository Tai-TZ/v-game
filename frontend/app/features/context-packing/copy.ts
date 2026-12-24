/** Every word of Đóng thùng context (context-packing.md). NPCs speak by role, never by name. */

import type { HiddenGradeCopy } from "../ops/HiddenGrade";
import {
  CAP,
  HIDDEN_SEEDS,
  SYSTEM_TOKENS,
  THIS_YEAR,
  type Fresh,
  type PackingConfig,
  type Piece,
} from "./config";
import { ASKED, type Sheet } from "./content";
import { STAR_RULES, type Diagnosis, type Totals } from "./grade";
import type { Box, Outcome, Role } from "./simulate";

export const integer = (n: number): string => Math.round(n).toLocaleString("vi-VN");
const N = HIDDEN_SEEDS.length;

export const FRESH_VI: Readonly<Record<Fresh, { label: string; note: string }>> = {
  khong_loc: {
    label: "Không lọc",
    note: "Tờ nào khớp câu hỏi cũng được vào, kể cả bản đã có tờ mới thay.",
  },
  nam_nay: {
    label: `Chỉ lấy tờ ra trong năm ${THIS_YEAR}`,
    note: "Nhìn ngày ra tờ, không cần biết tờ đó còn dùng hay không.",
  },
  con_hieu_luc: {
    label: "Bỏ tờ đã có bản thay",
    note: "Nhìn nhãn “đã thay bởi” của từng tờ. Tờ lâu năm mà chưa ai thay thì vẫn giữ.",
  },
};

export const PIECE_VI: Readonly<Record<Piece, { label: string; note: string }>> = {
  nguyen_to: { label: "Nguyên tờ", note: "Mọi mục của tờ đều vào thùng." },
  muc_khop: { label: "Chỉ mục khớp", note: "Một mục: mục mà ô tìm kiếm khớp với câu hỏi." },
  muc_ke: { label: "Mục khớp và mục kề", note: "Mục khớp, thêm mục ngay trước và ngay sau." },
};

export const PAGE_VI = {
  stampNote:
    "0 lời gọi AI: trang này xếp tờ vào thùng và đếm token. Nó cho biết thùng có đủ thông tin hay không, không đoán model sẽ viết gì.",
  sceneHeading: "Hiện trường",
  story:
    "Chiều thứ Bảy, một khách tới thuê quầy đem đúng 280.000 đồng, số tiền trợ lý đã báo. Giá năm 2026 là 350.000 đồng. Ô tìm kiếm có tìm ra bảng phí mới, nhưng bảng cũ, bản gửi lại của nó và mấy tờ chẳng liên quan được xếp vào trước. Thùng đầy, bảng phí mới bị cắt mất.",
  npc: "Cô chủ quầy",
  npcLine: "Tờ mới có trong kho hẳn hoi. Mà thùng chật tờ cũ rồi thì lấy đâu ra chỗ cho nó hả em?",
} as const;

export const KNOBS_VI = {
  heading: "Cách đóng thùng",
  lede: `Một cách đóng dùng cho mọi câu hỏi. Sửa một nút là ${ASKED} thùng mẫu xếp lại ngay.`,
  fresh: "Lọc tờ cũ",
  dedupe: "Gộp bản sao",
  dedupeNote: "Mấy bản giống hệt nhau thì chỉ giữ bản có điểm khớp cao nhất.",
  piece: "Lấy bao nhiêu của một tờ",
  amounts: "Số tờ và chỗ chừa",
  take: "Lấy mấy tờ, điểm khớp cao trước",
  takeUnit: (n: number) => `${n} tờ`,
  reserve: "Chừa chỗ cho câu trả lời",
  reserveUnit: (n: number) => `${integer(n)} token`,
} as const;

export const ROLE_VI: Readonly<Record<Role, string>> = {
  can: "Cần",
  cu: "Đã bị thay",
  sao: "Bản sao",
  khac: "Không liên quan",
};

export const OUTCOME_VI: Readonly<Record<Outcome, string>> = {
  du: "Đủ",
  lan: "Lẫn bản cũ",
  cu: "Chỉ có bản cũ",
  thieu: "Thiếu",
};

export const BOXES_VI = {
  heading: `${ASKED} thùng của kệ mẫu`,
  lede: `Mỗi câu hỏi một thùng ${integer(CAP)} token, dùng chung cho hướng dẫn, các tờ, câu hỏi và câu trả lời. Bấm vào câu hỏi để mở thùng.`,
  summary: (right: number, total: number, read: number, cut: number, short: number) =>
    [
      `${right}/${total} thùng có đủ mục cần mà không kèm bản cũ của tờ đó. Trung bình đọc vào ${integer(read)} token.`,
      cut > 0 ? `${cut} thùng tràn.` : null,
      short > 0 ? `${short} câu trả lời thiếu chỗ.` : null,
    ]
      .filter((part) => part !== null)
      .join(" "),
  keys: {
    fixed: "Hướng dẫn và câu hỏi",
    can: "Mục cần",
    cu: "Tờ đã bị thay",
    khac: "Bản sao và mục không liên quan",
    reserve: "Chừa cho câu trả lời",
  },
  row: ({ read, cut, short }: Box) =>
    [
      `Đọc vào ${integer(read)} token`,
      cut > 0 ? `cắt ${cut} mục` : null,
      short ? "câu trả lời thiếu chỗ" : null,
    ]
      .filter((part) => part !== null)
      .join(", "),
} as const;

export const BOX_VI = {
  heading: (n: number) => `Mở thùng của câu ${n}`,
  sheets: "Theo thứ tự xếp vào",
  issued: ({ month, year }: Sheet) => `ra tháng ${month}/${year}`,
  tokens: (n: number) => `${integer(n)} token`,
  cut: "bị cắt",
  outside: "Bị lọc trước khi xếp",
  why: { cu: "đã có bản thay", nam: `không ra trong năm ${THIS_YEAR}`, sao: "bản sao" },
  reserve: (kept: number, needed: number) =>
    needed > kept
      ? `Câu trả lời đầy đủ dài khoảng ${integer(needed)} token, mà chỉ chừa ${integer(kept)}: nó sẽ dừng giữa chừng.`
      : `Câu trả lời đầy đủ dài khoảng ${integer(needed)} token, vừa chỗ đã chừa (${integer(kept)}).`,
  missing: "Thùng không có đủ mục cần cho câu này.",
  mixed: "Thùng có đủ mục cần, nhưng cũng có bản đã bị thay: hai con số trái nhau nằm cạnh nhau.",
} as const;

export const GRADE_VI: HiddenGradeCopy & { heading: string; lede: string; button: string } = {
  heading: "Chấm sao",
  lede: `Sao chấm trên ${N} kệ ẩn, mỗi kệ ${ASKED} câu: có câu hỏi mới, tờ dài ngắn khác, và ô tìm kiếm xếp hạng hơi khác. Chấm bao nhiêu lần cũng được, 0 lời gọi.`,
  button: `Chấm trên ${N} kệ ẩn`,
  resultHeading: `Kết quả trên ${N} kệ ẩn`,
  note: "Ở đây chỉ hiện số tổng, không nói câu nào của kệ nào.",
  stars: (n) => `${n}/3 sao`,
  star: (n) => `Sao ${n}`,
  pass: "Đạt",
  fail: "Chưa đạt",
  rules: [
    "Thùng nào cũng có đủ mục cần, và không kèm bản cũ của những tờ đó.",
    `Trung bình mỗi câu đọc vào không quá ${integer(STAR_RULES.maxRead)} token.`,
    "Không gì bị cắt: không thùng nào tràn, và câu trả lời nào cũng đủ chỗ viết hết.",
  ],
  needsS1: "Chỉ tính khi có sao 1.",
  metNeedsS1: "Điều kiện đã đạt, nhưng sao này chỉ tính khi có sao 1.",
  sampleOnly: (stars) =>
    `${stars} đạt trên kệ mẫu nhưng chưa đạt trên các kệ ẩn: ở đó câu hỏi và thứ hạng của tờ cần tìm khác đi.`,
  stale: "Kết quả của lần chỉnh trước. Chấm lại để xem lần chỉnh mới.",
  regrade: "Cách chỉnh này đã chấm rồi: kết quả giống hệt, và không được đếm cho gợi ý 3.",
  projector: "Chế độ chiếu: không lưu sao và không lưu lần chấm.",
  win: "Cả ba kệ đều qua: tờ cũ và bản sao bị chặn ngoài cửa, mỗi tờ chỉ góp phần cần đọc, và vẫn còn chỗ để viết hết câu trả lời.",
  diagnosisHeading: "Cô chủ quầy xem lại",
};

export function evidence(totals: Totals, star: 1 | 2 | 3): string {
  if (star === 2) {
    return `${integer(totals.read)} token mỗi câu (hạn ${integer(STAR_RULES.maxRead)}).`;
  }
  const list = (parts: readonly (string | null)[]) => parts.filter((p) => p !== null).join(", ");
  if (star === 3) {
    const cut = list([
      totals.overflowed > 0 ? `${totals.overflowed} thùng tràn` : null,
      totals.short > 0 ? `${totals.short} câu trả lời thiếu chỗ` : null,
    ]);
    return cut ? `${cut}, trên ${totals.questions} câu.` : `0/${totals.questions} câu bị cắt.`;
  }
  const { du, lan, cu, thieu } = totals.by;
  const wrong = list([
    lan > 0 ? `${lan} thùng lẫn bản cũ` : null,
    cu > 0 ? `${cu} thùng chỉ có bản cũ` : null,
    thieu > 0 ? `${thieu} thùng thiếu mục cần` : null,
  ]);
  return `${du}/${totals.questions} thùng đủ${wrong ? `; ${wrong}` : ""}.`;
}

export function diagnosisText({ kind, count }: Diagnosis, config: PackingConfig): string {
  switch (kind) {
    case "replaced":
      return `Có ${count} thùng còn tờ đã bị thay. Điểm khớp chỉ nói tờ đó giống câu hỏi, không nói nó còn dùng được. Bảng phí cũ giống câu hỏi y như bảng mới.`;
    case "this-year":
      return `Có ${count} thùng thiếu mục cần. Quy định dùng điện ra năm 2022 và quy chế cọc ra năm 2023 vẫn còn dùng, mà em chặn hết vì chúng cũ. Cũ khác với đã bị thay.`;
    case "neighbour":
      return "Mục khớp với câu hỏi chưa chắc là mục chứa câu trả lời. Khoản phụ thu và các trường hợp không hoàn cọc đều nằm ở mục ngay bên cạnh.";
    case "overflow":
      return `Có ${count} thùng tràn. Tràn thì phần xếp sau cùng bị cắt, dù nó có cần hay không. Lấy ít tờ hơn, lấy ít của mỗi tờ hơn, hoặc chừa ít chỗ hơn.`;
    case "copies":
      return "Thông báo trời mưa có tới ba bản giống hệt. Mỗi bản sao chiếm một suất, và tờ thứ hai mà câu hỏi cần bị đẩy xuống dưới.";
    case "few":
      return `Có ${count} thùng thiếu mục cần, dù thùng còn trống. Tờ cần tìm không phải lúc nào cũng đứng đầu, và có câu phải ghép hai ba tờ.`;
    case "short":
      return `Có ${count} câu trả lời dài hơn chỗ đã chừa (${integer(config.reserve)} token). Mấy câu “liệt kê hết” và “so giúp chị” sẽ dừng giữa chừng.`;
    case "whole":
      return "Đưa nguyên tờ thì phần lớn chữ đọc vào không giúp gì cho câu hỏi. Câu nào cũng phải trả tiền cho phần đó.";
    case "many":
      return "Lấy thêm tờ thì câu nào cũng đọc nhiều hơn, mà tờ xếp sau hầu hết không liên quan.";
  }
}

export const HINTS_VI = {
  heading: "Gợi ý",
  lede: (star: number) => `Gợi ý cho sao ${star}, mở từng nấc khi bạn cần.`,
  done: "Lần chấm gần nhất đủ 3 sao: không cần gợi ý nữa.",
  open: (n: number) => `Mở gợi ý ${n}`,
  label: (n: number) => (n === 3 ? "Gợi ý 3 (lời giải mẫu)" : `Gợi ý ${n}`),
  texts: [
    "Mở thùng của câu 1. Tờ nào đứng trước bảng phí 2026, và tờ nào trong số đó đáng lẽ không được vào kho tìm kiếm?",
    "Dọn tờ cũ và bản sao trước đã, rồi mới tính lấy mấy tờ. Sau đó mở thùng của câu 2: mục khớp là giá thuê, còn câu trả lời nằm ở mục nào? Với sao 3, xem câu nào có câu trả lời dài nhất.",
    "Bỏ tờ đã có bản thay, gộp bản sao, lấy mục khớp và mục kề của 4 tờ, chừa 500 token cho câu trả lời. Lấy 3 tờ thì đủ cho kệ mẫu nhưng thiếu ở kệ ẩn; lấy 5 tờ thì tốn quá hạn.",
  ],
  lock2: "Gợi ý 2 mở khi bạn đổi một nút và xem lại kệ mẫu.",
  lock3: (star: number, fails: number) =>
    `Gợi ý 3 là lời giải mẫu. Nó mở khi bạn đã đổi một nút kể từ gợi ý 2 và đã chấm trượt sao ${star} với 3 cách chỉnh khác nhau (đang có ${fails}/3).`,
} as const;

export const VARIANT_VI = {
  heading: "Bài biến thể: câu trả lời dài hơn",
  body: (star: number) =>
    `Kệ này hỏi đủ 14 câu, và câu trả lời nào cũng dài hơn một nửa. Đạt sao ${star} bằng cách chỉnh của riêng bạn, không gợi ý.`,
  button: "Chạy kệ biến thể",
  pass: (star: number) => `Đạt sao ${star} trên kệ biến thể.`,
  fail: (star: number) => `Chưa đạt sao ${star} trên kệ biến thể. Chỉnh lại rồi chạy tiếp.`,
  passedBefore: "Bạn đã qua bài biến thể.",
} as const;

/** Provider facts were read in their public docs on 2026-12-24 (context-packing.md §9). */
export const BACKSIDE_VI = {
  open: "Lật mặt sau",
  close: "Gập mặt sau",
  heading: "Mặt sau: ngoài đời thật",
  sections: [
    {
      title: "Màn này đơn giản hoá gì",
      lines: [
        `Thùng ${integer(CAP)} token được thu nhỏ để vài tờ đã đủ tràn; hướng dẫn chiếm sẵn ${SYSTEM_TOKENS}. Cửa sổ của model thật lớn hơn nhiều, nhưng mỗi token đọc vào vẫn tính tiền.`,
        "Thứ hạng tìm kiếm được soạn sẵn, không có model nào chấm điểm khớp. Kho ở đây ghi sẵn tờ nào đã bị thay và tờ nào là bản sao; ngoài đời phải có người hoặc dây chuyền nạp liệu ghi hai nhãn đó, như ở màn Cổng nạp liệu.",
        "“Đủ” nghĩa là mục cần nằm trong thùng. Model thật vẫn có thể đọc sót hoặc trả lời sai dù thùng đã đủ.",
      ],
    },
    {
      title: "Câu trả lời cũng cần chỗ",
      lines: [
        "Tài liệu của Claude tính cả phần đọc vào lẫn phần viết ra trong cửa sổ ngữ cảnh. Bạn chừa chỗ bằng max_tokens: viết tới mức đó thì câu trả lời bị dừng, với stop_reason là “max_tokens”.",
        "Phần đọc vào một mình đã quá cửa sổ thì yêu cầu bị từ chối. Từ Claude 4.5, nếu phần đọc vào cộng max_tokens mới quá thì yêu cầu vẫn chạy, và dừng khi chạm trần với stop_reason “model_context_window_exceeded”.",
        "Vì vậy ứng dụng nên đọc stop_reason, đừng chỉ đọc chữ: một danh sách bị cắt trông vẫn rất gọn gàng.",
      ],
    },
    {
      title: "Cửa sổ lớn có làm màn này thừa không",
      lines: [
        "Không. Tài liệu của Claude nói thẳng rằng nhiều ngữ cảnh hơn chưa chắc tốt hơn: số token tăng thì độ chính xác giảm dần.",
        "Bài “Lost in the Middle” (Liu và cộng sự, 2023) đo được rằng các model thử nghiệm thường làm tốt nhất khi thông tin cần nằm ở đầu hoặc cuối phần đọc vào, và kém đi khi nó nằm giữa.",
        "Với phần đọc vào dài, từ khoảng 20.000 token, tài liệu của Claude khuyên đặt tài liệu lên trên và câu hỏi xuống cuối.",
      ],
    },
    {
      title: "V-Game thật",
      lines: [
        "Khối đóng thùng trong các màn Thư viện chạy bằng AI cắt giống hệt ở đây: xếp lần lượt, gặp mảnh đầu tiên không vừa thì bỏ nó và mọi mảnh sau.",
        "Màn này lọc trước rồi mới lấy đủ số tờ. Làm ngược lại thì chỗ của tờ bị loại sẽ bỏ trống.",
      ],
    },
  ],
} as const;
