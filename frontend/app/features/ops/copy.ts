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
    after: "Mở sau số lỗi 503 liên tiếp",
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
  rpm: "Lời gọi gửi đi trong 60 s (kể cả bị 429)",
  limit: "Trần 15",
  primary: "Model chính",
  fallback: "Model dự phòng",
  waves: "429 và sóng thử lại, mỗi 10 s",
  r429: "429",
  retries: "Thử lại",
  rider: "Người chạy script",
  riderOkLegend: "Người chạy script được trả lời",
  riderRefusedLegend: "Người chạy script bị chặn hoặc hỏng",
  legend: "Chú giải biểu đồ",
  waits: "Thời gian chờ của sinh viên thường",
  slo: "SLO 20 s",
  unanswered: "Không được trả lời",
  ghost: "Mờ: lần chạy trước",
} as const;

/** Where a set of totals comes from: the three hidden nights together, or the variant night. */
const scope = (nights: number) => (nights === 1 ? "Đêm biến thể" : `Cộng ${nights} đêm`);

/** The grade on the hidden seeds (§7). Totals only: never a single hidden night's number. */
export const GRADE_VI = {
  heading: "Chấm sao",
  lede: "Sao chấm trên 3 đêm ẩn, không phải đêm mẫu. Các đêm ẩn có tải và lúc lỗi 503 rơi khác đêm mẫu, nên cấu hình phải đứng được trên cả ba. Chấm bao nhiêu lần cũng được, 0 lời gọi.",
  button: "Chấm trên 3 đêm ẩn",
  resultHeading: "Kết quả trên 3 đêm ẩn",
  note: "Các đêm ẩn có tải và thời điểm lỗi khác đêm mẫu. Sao chỉ tính khi đạt ở cả 3 đêm; ở đây chỉ hiện tổng của 3 đêm.",
  stars: (n: number) => `${n}/3 sao`,
  star: (n: number) => `Sao ${n}`,
  pass: "Đạt",
  fail: "Chưa đạt",
  rules: [
    "Ít nhất 90 % câu của sinh viên thường qua Cửa xoay được trả lời trong 20 s, ở mỗi đêm.",
    "Số lời gọi provider không quá 1,5 lần số câu được trả lời, và không phút nào quá 5 lần thử lại.",
    "Người chạy script nhận không quá 3 câu mỗi phút, và không sinh viên thường nào bị Cửa xoay chặn.",
  ],
  evidence1: (nights: number, inTime: number, regular: number, pct: string) =>
    `${scope(nights)}: ${inTime}/${regular} câu trả lời trong 20 s (${pct} %).`,
  evidence2: (nights: number, calls: number, answered: number, ratio: string, worst: number) =>
    `${scope(nights)}: ${calls} lời gọi cho ${answered} câu được trả lời (${ratio} lời gọi mỗi câu). Phút nhiều thử lại nhất: ${worst} lần.`,
  evidence3: (rider: number, blocked: number) =>
    `Phút người chạy script được trả lời nhiều nhất: ${rider} câu. Sinh viên thường bị Cửa xoay chặn: ${blocked}.`,
  lumpedPass: "Tính gộp thì đạt, nhưng ít nhất một đêm chưa đạt.",
  needsS1: "Chỉ tính khi có sao 1.",
  metNeedsS1: "Điều kiện đã đạt, nhưng sao này chỉ tính khi có sao 1.",
  sampleOnly: (stars: string) =>
    `${stars} đạt trên đêm mẫu. Đêm mẫu ổn nhưng các đêm ẩn thì không: lỗi và tải rơi vào lúc khác.`,
  stale: "Kết quả của cấu hình trước khi bạn chỉnh. Chấm lại để xem cấu hình mới.",
  regrade:
    "Cấu hình này đã chấm rồi: cùng cấu hình thì cùng kết quả, và lần chấm lại không được đếm cho gợi ý 3.",
  projector: "Chế độ chiếu: kết quả chỉ hiện trên màn này, không lưu sao và không lưu lần chấm.",
  diagnosisHeading: "Anh Tùng xem lại đêm mẫu",
  /**
   * Rule 9: the praise names a skill read off the facts. Every 3-star grade has no minute over 5
   * retries (star 2); only a config that respects retry-after is praised for it.
   */
  win: (respect: boolean) =>
    respect
      ? "Ba đêm ẩn đều qua, không phút nào quá 5 lần thử lại. Biết chờ đúng hẹn của 429 là việc khó nhất của người trực ca."
      : "Ba đêm ẩn đều qua, không phút nào quá 5 lần thử lại. Giữ số lần thử lại dưới mức bão là việc khó của người trực ca.",
  quiet:
    "Đêm mẫu không có dấu hiệu nào nổi lên. Đêm ẩn khác đêm mẫu, nên thử đổi một núm rồi chấm lại.",
} as const;

/** The hint ladder (§8, N16) and its gate (overview §4 rule 5). */
export const HINTS_VI = {
  heading: "Gợi ý",
  lede: (star: number) => `Gợi ý cho sao ${star}, mở từng nấc khi bạn cần.`,
  done: "Lần chấm gần nhất đủ 3 sao: không cần gợi ý nữa.",
  open: (n: number) => `Mở gợi ý ${n}`,
  label: (n: number) => (n === 3 ? "Gợi ý 3 (lời giải mẫu)" : `Gợi ý ${n}`),
  texts: [
    "Phút nào có nhiều 429 nhất? Ngay sau phút đó có chuyện gì?",
    "Trên bảng theo phút, so cột Thử lại với cột Câu tới (đã tô đậm): phút nào số lần thử lại vượt cả số câu tới, và phút đó đến ngay sau đợt 429 nào?",
    "Bật “Chờ đúng thời gian hẹn của 429” thay vì thử lại ngay. Để Đồng hồ cát chỉ thử lại 503 một lần, giãn cách 1 s. Đặt Cửa xoay 3 câu mỗi phút, bật Chuông đánh thức và bật Ray dự phòng ở 15 s.",
  ],
  lock2: "Gợi ý 2 mở khi bạn kéo một núm và xem lại mô phỏng.",
  lock3: (star: number, fails: number) =>
    `Gợi ý 3 là lời giải mẫu. Nó mở khi bạn đã kéo một núm kể từ gợi ý 2 và đã chấm trượt sao ${star} trên 3 cấu hình khác nhau (đang có ${fails}/3).`,
} as const;

/** The variant night after hint 3 (§8): another load shape, no hint, totals only. */
export const VARIANT_VI = {
  heading: "Bài biến thể: một đêm khác",
  body: (star: number) =>
    `Đêm này khác hẳn: hai người chạy script nối nhau, API đã thức sẵn, và 5 % lời gọi gặp lỗi 503. Đạt sao ${star} trên đêm này bằng cấu hình của riêng bạn, không gợi ý; như đêm ẩn, ở đây chỉ hiện tổng.`,
  button: "Chạy đêm biến thể",
  pass: (star: number) => `Đạt sao ${star} trên đêm biến thể.`,
  fail: (star: number) => `Chưa đạt sao ${star} trên đêm biến thể. Chỉnh núm rồi chạy lại.`,
  passedBefore: "Bạn đã qua bài biến thể.",
} as const;

/** Lật mặt sau (§7 engine table, §9): the real engine beside the learner's own config. */
export const BACKSIDE_VI = {
  open: "Lật mặt sau",
  close: "Gập mặt sau",
  heading: "Mặt sau: ngoài đời thật",
  lede: "Cấu hình trên bảng núm không phải cấu hình của engine V-Game. Engine thật có ít núm hơn: ba núm cuối là phần một gateway production nên có, còn V-Game chưa cần ở quy mô một lớp.",
  caption: "Cấu hình của bạn đặt cạnh engine V-Game",
  knob: "Núm",
  yours: "Cấu hình của bạn",
  engine: "Engine V-Game",
  rows: {
    warmup: { name: "Chuông đánh thức", engine: "Giống: trang chủ gọi /api/health khi mở." },
    fallback: {
      name: "Ray dự phòng",
      engine:
        "Giống: 429 hoặc 503 thì model nghỉ theo thời gian chờ của lỗi (không có thì 60 s) rồi lời gọi chuyển sang model sau trong chuỗi; không gọi model nếu ca còn dưới 4 s (model chính) hoặc 15 s (model dự phòng).",
    },
    retry: {
      name: "Đồng hồ cát",
      engine:
        "Khác: không thử lại 429 hay 503 trên cùng model mà chuyển model; chỉ 500 và 502 được thử lại một lần trên cùng model; không backoff nhân đôi, không jitter.",
    },
    limits: {
      name: "Giới hạn chung",
      engine:
        "Giống mặc định của mô phỏng: cửa sổ trượt 62 s mỗi model, model chính 15 lời gọi/phút, DAILY_LLM_CALL_CAP 500, MAX_CONCURRENT_RUNS 1.",
    },
    limit: {
      name: "Cửa xoay",
      engine: "Chưa có: không giới hạn theo người dùng, chỉ có trần chung.",
    },
    breaker: { name: "Cầu dao", engine: "Chưa có." },
    queue: {
      name: "Quầy chờ",
      engine: "Cố ý không có hàng đợi cục bộ: run thứ hai nhận 429 ngay.",
    },
  },
  on: "Bật",
  off: "Tắt",
  yourFallback: (s: number) => `Bật, chỉ chuyển khi câu còn ít nhất ${s} s`,
  yourRetry: (max: number, backoff: number, jitter: boolean, respect: boolean) =>
    `${max === 0 ? "Không thử lại" : `Thử lại tối đa ${max} lần, giãn cách ${backoff} s${jitter ? ", có jitter" : ""}`}; ${respect ? "chờ đúng hẹn của 429" : "không chờ hẹn của 429"}`,
  yourLimits: "Cố định trong mô phỏng: cửa sổ trượt 60 s, 15 lời gọi/phút mỗi model, trần ngày 500",
  yourLimit: (n: number) => `${n} câu mỗi phút cho mỗi người`,
  yourBreaker: (after: number, open: number) => `Mở sau ${after} lỗi 503 liên tiếp, mở ${open} s`,
  yourQueue: (s: number, respect: boolean) =>
    respect ? `Chờ tối đa ${s} s` : `${s} s, chưa có tác dụng khi không chờ hẹn của 429`,
  realHeading: "Ngoài đời thật",
  real: [
    "Mỗi model có cửa sổ trượt 62 s (60 s của provider cộng 2 s biên); model chính 15 lời gọi/phút.",
    "Không thử lại 429: thử lại sau 1 s sẽ chạm đúng giới hạn. Model bị 429 hoặc 503 nghỉ theo thời gian chờ của lỗi rồi nhường lời gọi cho model sau trong chuỗi.",
    "Không gọi model nếu ca không còn đủ thời gian: 4 s cho model chính, 15 s cho model dự phòng. Chuyển sang model dự phòng khi câu chỉ còn vài giây thì câu trả lời về sau 20 s: vẫn tốn một lời gọi, mà người hỏi đã đi.",
    "DAILY_LLM_CALL_CAP 500 đếm mọi lần gọi mạng; hạn mức ngày của provider hồi lúc nửa đêm giờ Thái Bình Dương.",
    "Với P99 = 5 s, một phiên 10 lượt chat có xác suất 1 − 0,99¹⁰ ≈ 9,6 % gặp ít nhất một lượt chậm hơn 5 s. Đuôi nhỏ ở từng lượt thành chuyện thường gặp ở cả phiên.",
  ],
  jitterHeading: "Vì sao vẫn nên giãn cách và thêm jitter",
  jitter:
    "Ở nhiều provider thật, giới hạn hồi lại theo từng khung thời gian, nên mọi máy khách bị 429 cùng lúc sẽ cùng thử lại vào đúng một khoảnh khắc sau đó: cả đàn gọi lại, và cả đàn lại nhận 429. Giãn cách nhân đôi kéo các đợt ra xa nhau, còn jitter rải mỗi máy khách lệch đi một chút để đợt sau không dồn vào cùng một giây. Mô phỏng này đếm từng lời gọi trong cửa sổ trượt 60 s, không có khoảnh khắc hồi lại chung, nên đàn không hiện ra ở đây. Giãn cách và jitter không được chấm riêng: sao chỉ nhìn kết quả, gồm tỉ lệ trả lời trong 20 s, số lần gọi và thử lại mỗi phút, và việc sinh viên thường không bị chặn.",
  latencyHeading: "Độ trễ trong mô phỏng (tạm)",
  latency: (pm: string, pmax: string, fm: string, fmax: string) =>
    `Chưa có log độ trễ thật của từng model, nên mô phỏng dùng số tạm: model chính trung vị ${pm} s, dài nhất ${pmax} s (tạm); model dự phòng trung vị ${fm} s, dài nhất ${fmax} s (tạm). Khi có log của engine, các số này sẽ được thay.`,
} as const;
