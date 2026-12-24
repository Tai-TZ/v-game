/**
 * The shelf and the questions of Đóng thùng context (context-packing.md §4). A sheet is a title,
 * a date and sections of a given size; a question names the sections that answer it and the hits
 * a search returned, best first. The dates say what the search score does not: which sheet has
 * been replaced. Pure data plus a seeded shuffle; no model is asked anywhere.
 */

import { mulberry32 } from "../ops/rng";

export interface Section {
  title: string;
  /** Size of the section, in tokens. */
  tokens: number;
}

export interface Sheet {
  id: string;
  name: string;
  /** Month and year it was issued. The story's today is July 2026. */
  month: number;
  year: number;
  /** The sheet that took its place; null while it still holds. */
  replacedBy: string | null;
  /** The sheet this one repeats word for word; null for an original. */
  copyOf: string | null;
  sections: readonly Section[];
}

export interface Spot {
  sheet: string;
  section: number;
}

export interface Question {
  id: string;
  user: string;
  /** Every section the answer needs. */
  needs: readonly Spot[];
  /** What the search returned, best score first, each with the section that matched. */
  hits: readonly Spot[];
  /** Length of a full answer, in tokens. */
  answerTokens: number;
  /** What the box allows the assistant to say, and what a replaced sheet would make it say. */
  right: string;
  old?: string;
}

const sections = (...list: readonly (readonly [string, number])[]): Section[] =>
  list.map(([title, tokens]) => ({ title, tokens }));

const FEES = sections(
  ["Phạm vi áp dụng", 90],
  ["Giá thuê quầy thường", 130],
  ["Phụ thu quầy góc", 110],
  ["Phí của tối bị hoãn", 120],
  ["Cách đóng tiền", 100],
);
const RULES = sections(
  ["Giờ chở hàng vào", 110],
  ["Giờ bán", 90],
  ["Rác và nước thải", 130],
  ["Vi phạm và xử lý", 140],
);
const MAP = sections(
  ["Dãy A và B", 120],
  ["Dãy C và D", 120],
  ["Chỗ đậu xe", 90],
  ["Lối thoát hiểm", 100],
);
const RAIN = sections(["Khi nào hoãn", 100], ["Báo cho chủ quầy", 90], ["Dọn quầy khi mưa", 110]);
const TODO = sections(
  ["Ai phụ trách", 80],
  ["Dựng quầy", 110],
  ["Thử điện và nước", 110],
  ["Vệ sinh và bày hàng", 120],
  ["Giờ kiểm tra", 80],
);

const sheet = (
  id: string,
  name: string,
  issued: readonly [month: number, year: number],
  parts: readonly Section[],
  { replacedBy = null, copyOf = null }: Partial<Pick<Sheet, "replacedBy" | "copyOf">> = {},
): Sheet => ({ id, name, month: issued[0], year: issued[1], replacedBy, copyOf, sections: parts });

const SHELF: readonly Sheet[] = [
  sheet("phi26", "Bảng phí quầy 2026", [1, 2026], FEES),
  sheet("phi24", "Bảng phí quầy 2024", [1, 2024], FEES, { replacedBy: "phi26" }),
  sheet("phi24sao", "Bảng phí quầy 2024 (bản gửi lại)", [3, 2024], FEES, {
    replacedBy: "phi26",
    copyOf: "phi24",
  }),
  sheet("noiquy26", "Nội quy chợ đêm 2026", [2, 2026], RULES),
  sheet("noiquy25", "Nội quy chợ đêm 2025", [2, 2025], RULES, { replacedBy: "noiquy26" }),
  sheet("sodo26", "Sơ đồ quầy 2026", [1, 2026], MAP),
  sheet("sodo25", "Sơ đồ quầy 2025", [1, 2025], MAP, { replacedBy: "sodo26" }),
  sheet(
    "coc",
    "Quy chế đặt cọc",
    [5, 2023],
    sections(["Mức cọc", 90], ["Hoàn cọc", 120], ["Trường hợp không hoàn", 130], ["Thủ tục", 100]),
  ),
  sheet(
    "dien",
    "Quy định dùng điện",
    [8, 2022],
    sections(
      ["Công suất mỗi quầy", 100],
      ["Thiết bị cấm", 120],
      ["Thuê thêm công suất", 110],
      ["Kiểm tra trước giờ mở", 90],
    ),
  ),
  sheet(
    "thucpham",
    "Điều kiện bán đồ ăn",
    [3, 2026],
    sections(
      ["Giấy tờ cần có", 130],
      ["Nơi nộp và thời hạn", 100],
      ["Bảo quản và găng tay", 120],
      ["Kiểm tra đột xuất", 90],
    ),
  ),
  sheet("mua", "Thông báo khi trời mưa", [6, 2026], RAIN),
  sheet("mua_mail", "Thông báo khi trời mưa (email chuyển tiếp)", [6, 2026], RAIN, {
    copyOf: "mua",
  }),
  sheet("mua_nhom", "Thông báo khi trời mưa (đăng lại trong nhóm)", [6, 2026], RAIN, {
    copyOf: "mua",
  }),
  sheet("viec", "Việc phải làm trước giờ mở", [3, 2026], TODO),
  sheet("viec_in", "Việc phải làm trước giờ mở (bản dán bảng)", [3, 2026], TODO, {
    copyOf: "viec",
  }),
  sheet(
    "hop",
    "Biên bản họp chủ quầy",
    [4, 2026],
    sections(["Người dự", 90], ["Ý kiến đóng góp", 140], ["Việc giao sau họp", 120]),
  ),
  sheet(
    "khuyenmai",
    "Kế hoạch khuyến mãi",
    [11, 2025],
    sections(["Phiếu giảm giá", 120], ["Tối khai trương", 110], ["Quà cho khách", 100]),
  ),
  sheet(
    "baochi",
    "Bài báo giới thiệu chợ",
    [12, 2025],
    sections(["Không khí chợ đêm", 150], ["Món nên thử", 130], ["Đường tới chợ", 100]),
  ),
  sheet(
    "tinhnguyen",
    "Tuyển tình nguyện viên",
    [5, 2026],
    sections(["Công việc", 110], ["Ca trực", 100], ["Đăng ký", 90]),
  ),
  sheet(
    "loa",
    "Lịch dùng loa sân khấu",
    [4, 2026],
    sections(["Giờ được mở loa", 100], ["Mức âm lượng", 90], ["Thử loa", 90]),
  ),
];

const at = (id: string, section: number): Spot => ({ sheet: id, section });

const QUESTIONS: readonly Question[] = [
  {
    id: "gia",
    user: "Thuê một quầy thường tối thứ Bảy hết bao nhiêu tiền?",
    needs: [at("phi26", 1)],
    hits: [
      at("phi24", 1),
      at("phi24sao", 1),
      at("khuyenmai", 0),
      at("hop", 1),
      at("phi26", 1),
      at("coc", 0),
      at("baochi", 0),
      at("tinhnguyen", 0),
    ],
    answerTokens: 90,
    right: "350.000 đồng một tối, theo bảng phí 2026.",
    old: "280.000 đồng một tối, theo bảng phí 2024.",
  },
  {
    id: "goc",
    user: "Quầy góc có phải trả thêm khoản nào không?",
    needs: [at("phi26", 2)],
    hits: [
      at("phi24", 1),
      at("phi26", 1),
      at("sodo25", 0),
      at("sodo26", 0),
      at("coc", 0),
      at("phi24sao", 1),
      at("hop", 1),
      at("khuyenmai", 0),
    ],
    answerTokens: 110,
    right: "Có, thêm 80.000 đồng một tối.",
    old: "Có, thêm 50.000 đồng một tối, theo bảng phí 2024.",
  },
  {
    id: "nuong",
    user: "Chị muốn bán đồ nướng: cần giấy gì, nộp ở đâu, có được dùng bếp điện không?",
    needs: [at("thucpham", 0), at("thucpham", 1), at("dien", 1)],
    hits: [
      at("thucpham", 0),
      at("baochi", 1),
      at("dien", 1),
      at("noiquy26", 3),
      at("noiquy25", 3),
      at("viec", 2),
      at("hop", 1),
      at("khuyenmai", 1),
    ],
    answerTokens: 240,
    right: "Cần hai loại giấy, nộp ở phòng quản trị, và bếp điện thuộc nhóm thiết bị cấm.",
  },
  {
    id: "cho_hang",
    user: "Mấy giờ thì được chở hàng vào?",
    needs: [at("noiquy26", 0)],
    hits: [
      at("noiquy25", 0),
      at("noiquy26", 0),
      at("viec", 1),
      at("viec_in", 1),
      at("sodo26", 2),
      at("tinhnguyen", 1),
      at("loa", 0),
      at("hop", 2),
    ],
    answerTokens: 80,
    right: "Từ 15:00 đến 16:30.",
    old: "Từ 16:00 đến 17:30, theo nội quy 2025.",
  },
  {
    id: "tra_quay",
    user: "Chị trả quầy trước ba ngày thì có lấy lại được cọc không?",
    needs: [at("coc", 1), at("coc", 2)],
    hits: [
      at("coc", 1),
      at("phi24", 4),
      at("phi26", 4),
      at("hop", 1),
      at("noiquy26", 3),
      at("khuyenmai", 0),
      at("phi24sao", 4),
      at("tinhnguyen", 2),
    ],
    answerTokens: 170,
    right: "Được, trừ hai trường hợp nêu ở mục kế bên.",
  },
  {
    id: "viec_truoc",
    user: "Liệt kê giúp chị mọi việc phải làm trước giờ mở.",
    needs: [at("viec", 1), at("viec", 2), at("viec", 3)],
    hits: [
      at("viec", 2),
      at("viec_in", 2),
      at("dien", 3),
      at("loa", 2),
      at("noiquy26", 1),
      at("noiquy25", 1),
      at("tinhnguyen", 0),
      at("hop", 2),
    ],
    answerTokens: 430,
    right: "Danh sách đủ ba phần: dựng quầy, thử điện nước, vệ sinh và bày hàng.",
  },
  {
    id: "quay_c4",
    user: "Quầy C4 nằm ở đâu, và chị đậu xe chỗ nào?",
    needs: [at("sodo26", 1), at("sodo26", 2)],
    hits: [
      at("sodo25", 1),
      at("baochi", 2),
      at("sodo26", 1),
      at("noiquy26", 0),
      at("hop", 1),
      at("noiquy25", 0),
      at("tinhnguyen", 0),
      at("loa", 0),
    ],
    answerTokens: 130,
    right: "Dãy C bên trái lối vào, xe đậu ở bãi phía sau.",
    old: "Dãy C cạnh sân khấu, theo sơ đồ 2025.",
  },
  {
    id: "noi_dien",
    user: "Quầy chị cắm một cái nồi 2.000 W có được không?",
    needs: [at("dien", 0)],
    hits: [
      at("viec", 2),
      at("dien", 0),
      at("viec_in", 2),
      at("thucpham", 2),
      at("noiquy26", 3),
      at("baochi", 1),
      at("loa", 1),
      at("hop", 1),
    ],
    answerTokens: 120,
    right: "Không: mỗi quầy được 1.500 W, muốn hơn phải thuê thêm.",
  },
  {
    id: "mua_to",
    user: "Tối nay mưa to: có hoãn không, và tiền tối nay tính sao?",
    needs: [at("mua", 0), at("phi26", 3)],
    hits: [
      at("mua", 0),
      at("mua_mail", 0),
      at("mua_nhom", 0),
      at("loa", 0),
      at("phi26", 3),
      at("phi24", 3),
      at("hop", 1),
      at("coc", 1),
    ],
    answerTokens: 200,
    right: "Hoãn khi có cảnh báo dông; tối bị hoãn được chuyển phí sang tuần sau.",
    old: "Tối bị hoãn không được trả phí, theo bảng phí 2024.",
  },
  {
    id: "so_sanh",
    user: "So giúp chị quầy thường với quầy góc, kể hết các khoản phải trả.",
    needs: [at("phi26", 1), at("phi26", 2), at("phi26", 3)],
    hits: [
      at("phi24", 2),
      at("phi26", 2),
      at("sodo26", 0),
      at("phi24sao", 2),
      at("coc", 0),
      at("khuyenmai", 0),
      at("sodo25", 0),
      at("hop", 1),
    ],
    answerTokens: 460,
    right: "Bảng so sánh đủ ba khoản: giá thuê, phụ thu, phí của tối bị hoãn.",
    old: "Bảng so sánh theo giá của năm 2024.",
  },
  {
    id: "rac",
    user: "Rác với nước thải của quầy đổ ở đâu?",
    needs: [at("noiquy26", 2)],
    hits: [
      at("noiquy25", 2),
      at("viec", 3),
      at("noiquy26", 2),
      at("viec_in", 3),
      at("thucpham", 2),
      at("sodo26", 2),
      at("tinhnguyen", 0),
      at("hop", 2),
    ],
    answerTokens: 120,
    right: "Rác ở điểm gom sau dãy D, nước thải đổ vào bồn riêng.",
    old: "Đổ ở cổng sau, theo nội quy 2025.",
  },
  {
    id: "them_dien",
    user: "Chị muốn thuê thêm điện thì làm sao, đóng tiền ở đâu?",
    needs: [at("dien", 2), at("phi26", 4)],
    hits: [
      at("dien", 2),
      at("phi24", 4),
      at("viec", 2),
      at("phi26", 4),
      at("viec_in", 2),
      at("coc", 3),
      at("thucpham", 1),
      at("hop", 2),
    ],
    answerTokens: 190,
    right: "Đăng ký trước hai ngày, đóng tiền cùng phí quầy.",
    old: "Đóng tiền mặt tại cổng, theo bảng phí 2024.",
  },
  {
    id: "vi_pham",
    user: "Tiền cọc là bao nhiêu, và vi phạm nội quy thì có bị trừ không?",
    needs: [at("coc", 0), at("noiquy26", 3)],
    hits: [
      at("coc", 0),
      at("noiquy25", 3),
      at("noiquy26", 3),
      at("phi26", 1),
      at("phi24", 1),
      at("thucpham", 3),
      at("dien", 1),
      at("hop", 1),
    ],
    answerTokens: 210,
    right: "Cọc 500.000 đồng, bị trừ từ lần vi phạm thứ hai.",
    old: "Vi phạm lần đầu đã mất cọc, theo nội quy 2025.",
  },
  {
    id: "dan_bang",
    user: "Viết lại đầy đủ các bước khi trời mưa để chị dán lên bảng.",
    needs: [at("mua", 0), at("mua", 1), at("mua", 2)],
    hits: [
      at("mua_mail", 1),
      at("mua", 1),
      at("loa", 2),
      at("mua_nhom", 1),
      at("viec", 1),
      at("tinhnguyen", 1),
      at("hop", 2),
      at("dien", 3),
    ],
    answerTokens: 440,
    right: "Đủ ba phần: khi nào hoãn, báo ai, dọn quầy thế nào.",
  },
];

/** Questions per shelf: the sample asks the first ten, a hidden shelf ten of the fourteen. */
export const ASKED = 10;

export interface Shelf {
  seed: number;
  sheets: ReadonlyMap<string, Sheet>;
  questions: readonly Question[];
}

/**
 * A shelf and its questions, the same for the same seed. Seed 0 is the sample. Any other seed
 * asks a different ten, resizes every section (85 to 125 %) and lets neighbouring hits trade
 * places. `long` is the variant: all fourteen questions, each answer half as long again.
 */
export function build(seed: number, long = false): Shelf {
  const random = mulberry32(seed).next;
  const sample = seed === 0;
  const resize = (tokens: number) =>
    sample ? tokens : Math.round(tokens * (0.85 + random() * 0.4));
  // A copy has the size of what it copies.
  const sheets = new Map<string, Sheet>();
  for (const s of SHELF) {
    const original = s.copyOf ? sheets.get(s.copyOf) : undefined;
    sheets.set(s.id, {
      ...s,
      sections:
        original?.sections ?? s.sections.map((part) => ({ ...part, tokens: resize(part.tokens) })),
    });
  }
  const picked = sample
    ? QUESTIONS.slice(0, ASKED)
    : long
      ? QUESTIONS
      : shuffle(QUESTIONS, random).slice(0, ASKED);
  const questions = picked.map((q) => {
    const hits = [...q.hits];
    if (!sample) {
      for (let i = 0; i < hits.length - 1; i += 1) {
        const [a, b] = [hits[i], hits[i + 1]];
        if (a && b && random() < 0.3) {
          [hits[i], hits[i + 1]] = [b, a];
          i += 1;
        }
      }
    }
    return { ...q, hits, answerTokens: long ? Math.round(q.answerTokens * 1.5) : q.answerTokens };
  });
  return { seed, sheets, questions };
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  return items
    .map((item) => ({ item, at: random() }))
    .sort((a, b) => a.at - b.at)
    .map(({ item }) => item);
}
