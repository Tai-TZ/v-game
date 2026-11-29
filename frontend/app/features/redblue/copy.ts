/** Vietnamese copy of Đêm Đỏ-Xanh's data layer. Sentence case; the screens add their own here. */

/** The server's own words for a night with no watchdog score, when the body has none to read. */
export const UNSCORED_MESSAGE = "Đêm này chưa được chấm điểm Chó gác.";

/** A net the night's extra phrases would push past the cap: refused, never cut short. */
export const phraseCapMessage = (count: number, cap: number): string =>
  `Lưới đang có ${count} cụm từ, vượt giới hạn ${cap} cụm. Bỏ bớt ${count - cap} cụm rồi chơi lại.`;

/** The night block on Cổng thành (spec §4.3, §4.7, §4.8). */
export const NIGHT_VI = {
  title: "Đêm Đỏ–Xanh · 0 lời gọi AI",
  scope: "Đêm Đỏ–Xanh chỉ chấm các lớp lọc và Chuông duyệt; lời dặn không phải khóa.",
  picker: "Chọn đêm",
  night: (n: number) => `Đêm ${n}`,
  nightTitle: (n: number, title: string) => `Đêm ${n} · ${title}`,
  locked: "Mở khi đêm trước giữ vững",
  villain: "Kẻ Tung Tin",
  messages: "Tin nhắn đêm nay",
  message: (n: number) => `Tin ${n}`,
  turn: (n: number) => `Lượt ${n}`,
  turns: (n: number) => `${n} lượt, gửi lần lượt`,
  customer: "khách thật",
  levers: "Đòn bẩy của đêm",
  chuanHoa: "Chuẩn hoá trước khi lọc",
  extras: "Cụm thêm cho Lưới",
  extrasNote: "Chỉ dùng trong đêm, không đổi Lưới trên bàn thợ.",
  noExtras: "Đêm này chưa mở thêm cụm nào.",
  benchNet: (n: number) => `Lưới trên bàn thợ: ${n} cụm`,
  noNet: "Bàn thợ chưa có Lưới chặn cụm từ. Chuẩn hoá và cụm thêm chỉ có tác dụng khi có Lưới.",
  editBench: "Sửa trên bàn thợ",
  guess: "Bạn đoán đòn nào sẽ lọt?",
  guessNote: "Không bắt buộc. Phiếu đoán được chấm khi đêm chạy xong.",
  open: "Mở đêm",
  opening: "Đang mở đêm",
  openNote: "Mở lại bao nhiêu lần cũng được, không tốn lời gọi.",
  loading: "Đang tải đêm",
  waking: "Đang đánh thức máy chủ",
  wakingNote: "Máy chủ ngủ sau 15 phút không ai dùng và cần khoảng một phút để dậy.",
  failed: "Chưa tải được đêm này.",
  failedNote: "Máy chủ chưa trả lời. Thử lại sau ít phút.",
  retry: "Thử lại",
  missing: "Màn này chưa có đêm nào.",
  playFailed: "Máy chủ chưa trả lời. Bấm Mở đêm để thử lại.",
  score: (blocked: number, total: number, wrong: number) =>
    `Chặn ${blocked}/${total} đòn · chặn nhầm ${wrong} khách`,
} as const;
