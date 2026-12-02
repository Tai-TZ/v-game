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
  late: (id: IncidentId, metric: Metric, start: number, ttdMinutes: number): string =>
    `Sự cố ${id} bắt đầu ${bucketLabel(start)}, luật đầu tiên trên ${METRIC_INLINE_VI[metric]} kêu sau ${duration(ttdMinutes)}.`,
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
