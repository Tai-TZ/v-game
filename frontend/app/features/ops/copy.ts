/** Vietnamese copy of Trạm vận hành's data layer. Sentence case, no em dashes. */

import { MODEL } from "./config";

/** A simulated minute as the board shows it: 0 → "19:00". */
export const minuteLabel = (minute: number): string => `19:${String(minute).padStart(2, "0")}`;

/** Milliseconds as seconds with one decimal and a Vietnamese comma: 4250 → "4,3". */
export const seconds = (ms: number): string => (ms / 1_000).toFixed(1).replace(".", ",");

const SLO_S = MODEL.sloMs / 1_000;

/** Anh Tùng's diagnosis lines (rush-hour.md §8), filled with numbers from the simulation. */
export const DIAGNOSIS_VI = {
  retryStorm: (minute: number, retries: number, questions: number): string =>
    `Phút ${minuteLabel(minute)} có ${retries} lần thử lại cho ${questions} câu. Cứ mỗi đợt 429 là một đợt gọi lại đúng lúc máy còn đang nghẹt.`,
  riderHog: (riderCalls: number, calls: number, minute: number): string =>
    `Một người dùng chiếm ${riderCalls} trong ${calls} lời gọi của phút ${minuteLabel(minute)}. Ba mươi người còn lại xếp hàng sau anh ta.`,
  lateFallback: (late: number): string =>
    `${late} câu được trả lời sau ${SLO_S} s. Model dự phòng có trả lời, chỉ là lúc đó người hỏi đã đi rồi.`,
  meanVsTail: (meanMs: number, p99Ms: number): string =>
    `Trung bình ${seconds(meanMs)} s, nhưng P99 là ${seconds(p99Ms)} s. Người chờ lâu nhất mới là người nhớ trải nghiệm này.`,
} as const;

/** A percentage with one decimal and a Vietnamese comma: 87.53 → "87,5". */
export const percent = (value: number): string => value.toFixed(1).replace(".", ",");

/** The page around the board (rush-hour.md §3, §6). */
export const PAGE_VI = {
  stampNote: "0 lời gọi AI: mọi con số đến từ một mô phỏng có seed chạy ngay trong trình duyệt.",
  sceneHeading: "Hiện trường",
  story:
    "Câu hỏi về quy chế dồn về trợ lý tra cứu; riêng người chạy script cứ 2 giây hỏi một câu. Màn hình quầy tra cứu hiện đúng câu của engine:",
  screen: "Dịch vụ AI đang quá tải hoặc hết lượt hôm nay, lượt này không tính.",
  npc: { name: "Anh Tùng", role: "trực vận hành" },
  tung: "Máy không sập vì đông người. Máy sập vì ai cũng bấm lại cùng một lúc.",
  knobsHeading: "Bảng núm",
  knobsLede:
    "Kéo một núm là mô phỏng chạy lại ngay trên seed mẫu, 0 lời gọi. Lần chạy trước còn lại như bóng mờ để so.",
  statsHeading: "Kết quả trên seed mẫu",
  boardHeading: "Bảng giờ cao điểm",
  showChart: "Xem biểu đồ",
  hideChart: "Ẩn biểu đồ",
} as const;

/** The toys of rush-hour.md §5, as the knobs name them. */
export const KNOBS_VI = {
  warmup: {
    legend: "Chuông đánh thức",
    toggle: "Đánh thức API trước 19:00",
    note: "Tắt thì API đang ngủ, mất 60 s mới thức dậy.",
  },
  limit: {
    legend: "Cửa xoay",
    toggle: "Giới hạn số câu của mỗi người",
    value: "Số câu mỗi phút cho mỗi người",
    unit: (n: number) => `${n} câu/phút`,
  },
  retry: {
    legend: "Đồng hồ cát",
    max: "Số lần thử lại tối đa",
    maxUnit: (n: number) => (n === 0 ? "Không thử lại" : `${n} lần`),
    backoff: "Giãn cách lần đầu, nhân đôi mỗi lần",
    jitter: "Thêm jitter: rải ngẫu nhiên lúc thử lại",
    respect: "Chờ đúng thời gian hẹn của 429",
  },
  breaker: {
    legend: "Cầu dao",
    toggle: "Bật cầu dao",
    after: "Mở sau số lỗi liên tiếp",
    afterUnit: (n: number) => `${n} lỗi`,
    open: "Thời gian mở",
  },
  fallback: {
    legend: "Ray dự phòng",
    toggle: "Chuyển sang model dự phòng khi model chính từ chối",
    minLeft: "Chỉ chuyển khi câu còn ít nhất",
    minLeftUnit: (s: number) => `${s} s trên 20 s`,
  },
  queue: {
    legend: "Quầy chờ",
    value: "Chờ tối đa trong hàng",
    inert:
      "Chưa có tác dụng: câu hỏi chỉ xếp hàng ở quầy khi Đồng hồ cát chờ đúng thời gian hẹn của 429.",
  },
  secondsUnit: (s: number) => `${s} s`,
} as const;

/** The stat cards (§6 Thẻ số). Star 1 counts only questions past the turnstile (ruling 3). */
export const CARDS_VI = {
  answered: "Trả lời trong 20 s",
  answeredOf: (n: number) => `trong số ${n} câu của sinh viên thường qua Cửa xoay`,
  blocked: (n: number) =>
    n === 0 ? "Không câu nào bị Cửa xoay chặn" : `${n} câu khác bị Cửa xoay chặn`,
  p50: "P50 thời gian chờ",
  p95: "P95 thời gian chờ",
  p99: "P99 thời gian chờ",
  tailNote: "câu được trả lời",
  calls: "Lời gọi provider",
  cap: (pct: string) => `${pct} % trần ngày 500 lời gọi`,
  before: (value: string) => `trước: ${value}`,
  live: (pct: string, p95: string, calls: number) =>
    `Đã chạy lại. Trả lời trong 20 s: ${pct} %. P95: ${p95} s. ${calls} lời gọi provider.`,
} as const;

/** The per-minute table (§6 Bảng theo phút). */
export const BOARD_VI = {
  caption:
    "Mỗi phút một hàng. Câu tới gồm mọi người hỏi, kể cả câu bị Cửa xoay chặn và câu của người chạy script.",
  minute: "Phút",
  arrived: "Câu tới",
  answeredIn20: "Trả lời trong 20 s",
  r429: "429",
  retries: "Thử lại",
  fallbacks: "Sang dự phòng",
  total: "Cộng",
} as const;

/** The overlay (§6 Lớp phủ ở màn rộng). */
export const OVERLAY_VI = {
  title: "Giờ cao điểm trên seed mẫu, 19:00 đến 19:10",
  caption: (peak: number) =>
    `Đỉnh ${peak} lời gọi trong 60 s ở model chính, trong khi provider chỉ nhận 15.`,
  rpm: "Lời gọi trong 60 s gần nhất",
  limit: "Trần 15",
  primary: "Model chính",
  fallback: "Model dự phòng",
  waves: "429 và sóng thử lại, mỗi 10 s",
  r429: "429",
  retries: "Thử lại",
  rider: "Người chạy script",
  riderOk: "được trả lời",
  riderRefused: "bị chặn hoặc hỏng",
  waits: "Thời gian chờ của sinh viên thường",
  slo: "SLO 20 s",
  unanswered: "Không được trả lời",
  ghost: "Mờ: lần chạy trước",
} as const;
