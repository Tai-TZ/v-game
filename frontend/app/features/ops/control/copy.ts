/** Vietnamese copy of Phòng điều khiển's data layer. Sentence case, no em dashes. */

import {
  BUCKET_MIN,
  DAY,
  HOUR,
  type HoldMin,
  type IncidentId,
  type Metric,
  type Rule,
  type RuleKind,
  type WindowMin,
} from "./config";

/** A whole number with Vietnamese thousands dots: 9044 → "9.044". */
export const integer = (n: number): string => {
  const digits = String(Math.round(Math.abs(n)));
  let out = "";
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ".";
    out += digits.charAt(i);
  }
  return n < 0 && out !== "0" ? `-${out}` : out;
};

/** One decimal with a Vietnamese comma: 3.04 → "3,0". */
export const decimal = (n: number): string => n.toFixed(1).replace(".", ",");

/** A bucket as a clock reading on its day (days 1-based): 696 → "ngày 3, 10:00". */
export const bucketLabel = (bucket: number): string => {
  const day = Math.floor(bucket / DAY) + 1;
  const slot = bucket % DAY;
  const h = String(Math.floor(slot / HOUR)).padStart(2, "0");
  const m = String((slot % HOUR) * BUCKET_MIN).padStart(2, "0");
  return `ngày ${day}, ${h}:${m}`;
};

/** A duration in minutes: 45 → "45 phút", 545 → "9 giờ 5 phút", 1565 → "1 ngày 2 giờ". */
export const duration = (minutes: number): string => {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} phút`;
  if (m < 24 * 60) {
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return rest === 0 ? `${h} giờ` : `${h} giờ ${rest} phút`;
  }
  const d = Math.floor(m / (24 * 60));
  const h = Math.floor((m % (24 * 60)) / 60);
  return h === 0 ? `${d} ngày` : `${d} ngày ${h} giờ`;
};

/** The metrics as the rule cards and the strips name them. */
export const METRIC_VI: Record<Metric, { name: string; unit: string }> = {
  luot_hoi: { name: "Lượt hỏi", unit: "lượt/5 phút" },
  p95_ms: { name: "P95 thời gian trả lời", unit: "ms" },
  tu_choi: { name: "Tỉ lệ từ chối", unit: "%" },
  loi_5xx: { name: "Lỗi 5xx", unit: "%" },
  so_chuoi: { name: "Số chuỗi metric", unit: "chuỗi" },
};

/** The metrics inside a sentence: "trên tỉ lệ từ chối". */
export const METRIC_INLINE_VI: Record<Metric, string> = {
  luot_hoi: "lượt hỏi",
  p95_ms: "P95 thời gian trả lời",
  tu_choi: "tỉ lệ từ chối",
  loi_5xx: "lỗi 5xx",
  so_chuoi: "số chuỗi metric",
};

export const KIND_VI: Record<RuleKind, string> = {
  nguong: "Ngưỡng tĩnh",
  so_voi_nen: "So với nền",
};

export const WINDOW_VI: Record<WindowMin, string> = {
  5: "5 phút",
  60: "1 giờ",
  360: "6 giờ",
  1440: "1 ngày",
};

export const HOLD_VI: Record<HoldMin, string> = {
  0: "Không giữ",
  15: "Giữ 15 phút",
  60: "Giữ 1 giờ",
};

export const INCIDENT_VI: Record<IncidentId, string> = {
  A: "độ trễ phình dần",
  B: "từ chối nhảy vọt sau lần nạp dữ liệu",
  C: "số chuỗi metric nổ",
  D: "lỗi 5xx tăng thật",
};

/** A threshold in its metric's unit: "4.000 ms", "12 %", "× 1,10". */
export const thresholdText = (rule: Pick<Rule, "metric" | "kind" | "threshold">): string => {
  if (rule.kind === "so_voi_nen") return `× ${rule.threshold.toFixed(2).replace(".", ",")}`;
  const unit = METRIC_VI[rule.metric].unit;
  const value = Number.isInteger(rule.threshold)
    ? integer(rule.threshold)
    : rule.threshold.toFixed(1).replace(".", ",");
  return `${value} ${unit}`;
};

/** One rule in a line: "Tỉ lệ từ chối > 12 %, cửa sổ 1 giờ, giữ 15 phút". */
export const ruleText = (rule: Rule): string => {
  const metric = METRIC_VI[rule.metric].name;
  const cond =
    rule.kind === "so_voi_nen"
      ? `${metric} > nền ${thresholdText(rule)}`
      : `${metric} > ${thresholdText(rule)}`;
  return `${cond}, cửa sổ ${WINDOW_VI[rule.window]}, ${HOLD_VI[rule.hold].toLowerCase()}`;
};

/**
 * The operator's diagnosis lines (control-room.md §6), filled with numbers from the result. The
 * NPC's name lives in the theme pack, never here.
 */
export const DIAGNOSIS_VI = {
  // Scoring is per metric (grade.ts), so every line names the metric it is about: a rule on
  // another metric may well have gone off during the incident.
  // The incident's own cap is named, so the reader sees why this one (task-2 review): past its
  // cap, or within it while the night's mean is past the target.
  late: (
    id: IncidentId,
    metric: Metric,
    start: number,
    ttdMinutes: number,
    capMinutes: number,
    meanTargetMinutes: number,
  ): string => {
    const head = `Sự cố ${id} bắt đầu ${bucketLabel(start)}, luật đầu tiên trên ${METRIC_INLINE_VI[metric]} bắt đầu kêu sau ${duration(ttdMinutes)}`;
    return ttdMinutes > capMinutes
      ? `${head}, quá hạn ${duration(capMinutes)} của sự cố này.`
      : `${head}, trong hạn ${duration(capMinutes)} của sự cố này nhưng kéo trung bình quá ${duration(meanTargetMinutes)}.`;
  },
  missed: (id: IncidentId, metric: Metric, start: number): string =>
    `Sự cố ${id} bắt đầu ${bucketLabel(start)} mà chưa luật nào trên ${METRIC_INLINE_VI[metric]} bắt đầu kêu trong lúc nó diễn ra.`,
  falseAlarms: (n: number, night: number): string =>
    night > 0
      ? `${n} đợt báo động không ứng với sự cố nào trên đúng metric của nó; ${night} đợt rơi vào ban đêm, khi ít lượt hỏi.`
      : `${n} đợt báo động không ứng với sự cố nào trên đúng metric của nó.`,
  noRefusalRule: (ratio: number, errorPct: number): string =>
    `Không luật nào nhìn vào tỉ lệ từ chối; trong sự cố B, trợ lý từ chối gấp ${decimal(ratio)} lần so với ngày trước đó, mà lỗi 5xx vẫn chỉ ${decimal(errorPct)} %.`,
  seriesJump: (from: number, to: number): string =>
    `Số chuỗi metric tăng từ ${integer(from)} lên ${integer(to)} trong 5 phút: nhãn mới có bao nhiêu giá trị?`,
} as const;

/** Day 1 is a Monday (config): the weekday of a 0-based day, as the table names it. */
export const WEEKDAY_VI = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;
export const weekdayOf = (day: number): string => WEEKDAY_VI[day % 7] ?? "";

/**
 * The page around the builder (control-room.md §3, §6). The operator speaks through her role:
 * her name belongs to the theme pack, never to the app's code.
 */
export const CONTROL_PAGE_VI = {
  stampNote: "0 lời gọi AI: mọi con số đến từ một mô phỏng có seed chạy ngay trong trình duyệt.",
  sceneHeading: "Hiện trường",
  story:
    "Sáng thứ Hai, cô trực trạm vận hành đặt lên bàn một xấp in: 14 ngày số liệu giám sát của trợ lý tra cứu quy chế. Trong 14 ngày đó có ba chuyện không ai báo kịp: độ trễ phình dần, trợ lý bỗng từ chối nhiều sau một lần nạp quy chế mới, và hoá đơn giám sát cuối tháng tăng gấp mấy lần.",
  npcRole: "Cô trực trạm vận hành",
  npcLine: "Máy không hỏng lúc nó sập. Máy hỏng từ lúc nó bắt đầu chậm mà không ai biết.",
  rulesHeading: "Bộ dựng luật",
  rulesLede:
    "Sửa một luật là 14 ngày của đêm mẫu được phát lại ngay, 0 lời gọi. Mỗi luật kêu riêng; tối đa 4 luật.",
  summaryHeading: "Kết quả trên đêm mẫu",
  boardHeading: "Bảng 14 ngày",
  showChart: "Xem biểu đồ",
  hideChart: "Ẩn biểu đồ",
} as const;

/** The rule cards (control-room.md §4 "Luật báo động"). */
export const RULES_VI = {
  card: (index: number) => `Luật ${index + 1}`,
  metric: "Metric",
  kind: "Kiểu",
  threshold: { nguong: "Ngưỡng", so_voi_nen: "Hệ số so với nền" } as Record<RuleKind, string>,
  window: "Cửa sổ",
  hold: "Thời gian giữ",
  baselineNote: "Nền là trung vị cùng giờ của 7 ngày trước.",
  add: "Thêm luật",
  remove: "Bỏ luật",
  removeLabel: (index: number) => `Bỏ luật ${index + 1}`,
  full: "Đã đủ 4 luật. Bỏ một luật để thêm luật khác.",
  empty: "Chưa có luật nào, nên 14 ngày trôi qua không một tiếng chuông.",
} as const;

/** How many start times a rule lists before it sums up the rest. */
export const SUMMARY_TIMES = 6;

/** The live result on the sample (control-room.md §6, "Kết quả lên ngay"). */
export const SUMMARY_VI = {
  count: (n: number) => `${integer(n)} đợt báo động trên đêm mẫu`,
  rule: (index: number) => `Luật ${index + 1}`,
  silent: "Không kêu lần nào.",
  episodes: (n: number) => `${integer(n)} đợt, bắt đầu lúc:`,
  more: (n: number) => `và ${integer(n)} đợt nữa (cột Đợt báo động trong bảng đếm theo ngày).`,
  noRules: "Chưa có luật nào để phát lại.",
  /** For a reader who cannot see the result change: one sentence per edit. */
  live: (n: number) => `Đã phát lại 14 ngày: ${integer(n)} đợt báo động.`,
} as const;

/** The daily table (control-room.md §6 "Bảng chính ở 375 px"). */
export const TABLE_VI = {
  caption:
    "Mỗi ngày một hàng. Lượt hỏi là tổng cả ngày; số lớn nhất là của giá trị theo giờ, như đường trên biểu đồ.",
  day: "Ngày",
  luot_hoi: "Lượt hỏi",
  p95_ms: "P95 lớn nhất (ms)",
  tu_choi: "Từ chối lớn nhất (%)",
  loi_5xx: "5xx lớn nhất (%)",
  so_chuoi: "Số chuỗi lớn nhất",
  episodes: "Đợt báo động",
} as const;

/** The d3 strips (control-room.md §6 "Biểu đồ d3"). */
export const STRIPS_VI = {
  title: "Năm dải số liệu của 14 ngày trên đêm mẫu, theo giờ, với các luật và các đợt báo động",
  region: "Biểu đồ 14 ngày",
  legend: "Chú giải biểu đồ",
  hourly: "Giá trị theo giờ",
  spread: "Các điểm 5 phút trong giờ",
  ruleValue: "Giá trị luật so sánh (mỗi luật một màu, ghi L1…L4)",
  threshold: "Ngưỡng của luật",
  baseline: "Nền nhân hệ số của luật",
  clipped: "vùng nhạt bị cắt ở mép trên",
  episode: "Đợt báo động",
  weekend: "Cuối tuần",
  incident: "Sự cố",
  lane: "Đợt báo động",
  row: (index: number) => `Luật ${index + 1}`,
  mark: (index: number) => `L${index + 1}`,
  noRules: "Chưa có luật",
  day: "Ngày",
  strip: (metric: Metric) => `${METRIC_VI[metric].name} (${METRIC_VI[metric].unit})`,
  caption:
    "Đường mảnh không nhãn là giá trị theo giờ, như bảng. Vùng nhạt là khoảng các điểm 5 phút trong giờ đó, thứ luật cửa sổ 5 phút đọc; vùng nhạt bị cắt ở mép trên khi điểm cao hơn khung. Luật cửa sổ dài so trung bình cả cửa sổ của nó: đường màu L1…L4 là giá trị đó, đọc ở cuối mỗi giờ. Vạch đứt là ngưỡng, đường chấm là nền nhân hệ số; luật kêu khi đường của nó nằm trên vạch của nó đủ thời gian giữ.",
} as const;
