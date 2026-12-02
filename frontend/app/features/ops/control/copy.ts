/** Vietnamese copy of Phòng điều khiển's data layer. Sentence case, no em dashes. */

import {
  BUCKET_MIN,
  DAY,
  HOUR,
  WORKED_EXAMPLE,
  type HoldMin,
  type IncidentId,
  type Metric,
  type Rule,
  type RuleKind,
  type WindowMin,
} from "./config";
import { STAR_RULES } from "./grade";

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
  // No incident moves lượt hỏi and catching is per metric (grade.ts): true of any night.
  loadRule:
    "Lượt hỏi là tải, không phải triệu chứng: luật trên lượt hỏi không bắt được sự cố nào ở đây.",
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

const CAPS = STAR_RULES.s2MaxTtdMinutes;
const MEAN = STAR_RULES.s2MaxMeanTtdMinutes;
const GRACE = STAR_RULES.graceBuckets * BUCKET_MIN;
const scope = (nights: number) => (nights > 1 ? `${nights} đêm ẩn` : "Đêm biến thể");

/** The incidents of the sample, listed for the table's reader once the bands are drawn. */
export const INCIDENTS_VI = {
  heading: "Sự cố trên đêm mẫu",
  note: "Hiện sau lần chấm đầu, chỉ cho đêm mẫu; cũng là các vùng tô trên biểu đồ.",
  item: (id: IncidentId, start: number, end: number) =>
    `${id}, ${INCIDENT_VI[id]}: ${bucketLabel(start)} đến ${bucketLabel(end)}.`,
} as const;

/**
 * The grade on the hidden nights (control-room.md §5): totals only, the worst of any night where a
 * star tests every night. The operator speaks by role; her name is the theme pack's.
 */
export const CONTROL_GRADE_VI = {
  heading: "Chấm sao",
  lede: "Sao chấm trên 3 đêm ẩn, không phải đêm mẫu. Ở mỗi đêm ẩn, sự cố rơi vào giờ khác, lớn nhỏ khác, và mức P95 thường cũng khác, nên bộ luật phải đứng được trên cả ba. Chấm bao nhiêu lần cũng được, 0 lời gọi.",
  button: "Chấm trên 3 đêm ẩn",
  resultHeading: "Kết quả trên 3 đêm ẩn",
  note: "Sao chỉ tính khi đạt ở cả 3 đêm. Ở đây chỉ hiện tổng của 3 đêm, và số chậm nhất hay nhiều nhất của một đêm bất kỳ, không nói là đêm nào.",
  stars: (n: number) => `${n}/3 sao`,
  star: (n: number) => `Sao ${n}`,
  pass: "Đạt",
  fail: "Chưa đạt",
  rules: [
    "Ở mỗi đêm, cả ba sự cố A, B, C đều bị bắt: một luật trên đúng metric của sự cố bắt đầu kêu trong lúc nó diễn ra.",
    `Ở mỗi đêm, thời gian phát hiện trung bình không quá ${duration(MEAN)}, và từng sự cố trong hạn riêng: A ${duration(CAPS.A)}, B ${duration(CAPS.B)}, C ${duration(CAPS.C)}.`,
    `Ở mỗi đêm, không quá ${STAR_RULES.s3MaxFalse} báo động giả: một đợt không bắt đầu trong sự cố cùng metric, hay trong ${duration(GRACE)} sau khi sự cố đó hết.`,
  ],
  evidence1: (nights: number, caught: number, total: number, missed: readonly IncidentId[]) =>
    `${scope(nights)}: bắt được ${caught}/${total} sự cố.` +
    (missed.length === 0
      ? ""
      : nights > 1
        ? ` Chưa bắt được ở ít nhất một đêm: ${missed.join(", ")}.`
        : ` Chưa bắt được: ${missed.join(", ")}.`),
  evidence2: (
    nights: number,
    parts: readonly { id: IncidentId; ttd: number | null }[],
    mean: number | null,
  ) => {
    const items = parts
      .map((p) =>
        p.ttd === null
          ? `${p.id} chưa bắt được`
          : `${p.id} ${duration(p.ttd)} (hạn ${duration(CAPS[p.id])})`,
      )
      .join("; ");
    const head = nights > 1 ? `${scope(nights)}, đêm chậm nhất của từng sự cố` : scope(nights);
    const tail =
      mean === null
        ? ""
        : ` Trung bình${nights > 1 ? " của đêm chậm nhất" : ""}: ${duration(mean)} (hạn ${duration(MEAN)}).`;
    return `${head}: ${items}.${tail}`;
  },
  evidence3: (nights: number, sum: number, worst: number) =>
    nights > 1 && sum > 0
      ? `${scope(nights)}: ${integer(sum)} đợt báo động giả cộng lại; đêm nhiều nhất có ${integer(worst)}.`
      : `${scope(nights)}: ${integer(sum)} đợt báo động giả.`,
  needsS1: "Chỉ tính khi có sao 1.",
  metNeedsS1: "Điều kiện đã đạt, nhưng sao này chỉ tính khi có sao 1.",
  sampleOnly: (stars: string) =>
    `${stars} đạt trên đêm mẫu, nhưng các đêm ẩn thì chưa: sự cố rơi vào giờ khác, lớn nhỏ khác, và mỗi đêm có mức P95 thường của riêng nó.`,
  stale: "Kết quả của bộ luật trước khi bạn sửa. Chấm lại để xem bộ luật mới.",
  regrade:
    "Bộ luật này đã chấm rồi (thứ tự các luật không tính): cùng bộ luật thì cùng kết quả, và lần chấm lại không được đếm cho gợi ý 3.",
  projector: "Chế độ chiếu: kết quả chỉ hiện trên màn này, không lưu sao và không lưu lần chấm.",
  speaker: "Cô trực trạm vận hành",
  diagnosisHeading: "Cô trực trạm vận hành xem lại đêm mẫu",
  /**
   * Rule 9: the praise names a skill read off the facts. Every 3-star grade caught each incident
   * on its own metric within its cap and kept each night to at most one false alarm (the first
   * sentence); the second names what the rules themselves do: the baseline sentence only when a
   * baseline P95 rule's own episodes caught A within its cap on every hidden night (the nights'
   * normals differ, controlNights.test pins both), else the three signals every 3-star set must
   * watch to catch A, B and C.
   */
  win: (baselineP95: boolean) =>
    `Ba đêm ẩn đều qua: sự cố nào cũng có luật đúng metric kêu trong hạn, và không đêm nào quá ${STAR_RULES.s3MaxFalse} báo động giả. ` +
    (baselineP95
      ? "Em so P95 với nền của từng đêm, và cả ba đêm, mỗi đêm một mức thường, đều thấy A trong hạn."
      : "Em canh đủ ba tín hiệu: độ trễ, tỉ lệ từ chối và số chuỗi metric."),
  quiet:
    "Đêm mẫu không có chỗ nào cô phải nhắc. Đêm ẩn khác đêm mẫu, nên em thử đổi một luật rồi chấm lại.",
} as const;

/** The hint ladder (control-room.md §6, N16) and its gate (overview §4 rule 5). */
export const CONTROL_HINTS_VI = {
  heading: "Gợi ý",
  lede: (star: number) => `Gợi ý cho sao ${star}, mở từng nấc khi bạn cần.`,
  done: "Lần chấm gần nhất đủ 3 sao: không cần gợi ý nữa.",
  open: (n: number) => `Mở gợi ý ${n}`,
  label: (n: number) => (n === 3 ? "Gợi ý 3 (lời giải mẫu)" : `Gợi ý ${n}`),
  texts: [
    "Sự cố nào người dùng thấy mà máy chủ không báo lỗi?",
    "Trên bảng 14 ngày, xem hai cột đã tô đậm: Từ chối lớn nhất và Số chuỗi lớn nhất. Ngày nào chúng nhảy khỏi mức thường, và ngày đó cột 5xx có nhảy theo không?",
    `Ba luật, mỗi luật một tín hiệu: ${WORKED_EXAMPLE.map((rule, i) => `(${i + 1}) ${ruleText(rule)}`).join("; ")}. P95 so với nền vì mỗi đêm có mức thường riêng; cửa sổ dài và thời gian giữ để nhiễu 5 phút lúc vắng người không kêu.`,
  ],
  lock2: "Gợi ý 2 mở khi bạn sửa một luật và xem lại đêm mẫu.",
  lock3: (star: number, fails: number) =>
    `Gợi ý 3 là lời giải mẫu. Nó mở khi bạn đã sửa một luật kể từ gợi ý 2 và đã chấm trượt sao ${star} trên 3 bộ luật khác nhau (đang có ${fails}/3).`,
} as const;

/** The variant night after hint 3 (§6): a 4th incident, D, no hint, totals only. */
export const CONTROL_VARIANT_VI = {
  heading: "Bài biến thể: một đêm khác",
  body: (star: number) =>
    `Đêm này có thêm sự cố thứ tư, D: tỉ lệ lỗi 5xx tăng thật trong 3 giờ, nên sao 1 cần bắt cả D, và sao 2 cho D hạn ${duration(CAPS.D)}. Đạt sao ${star} trên đêm này bằng bộ luật của riêng bạn, không gợi ý; như đêm ẩn, ở đây chỉ hiện tổng.`,
  button: "Chạy đêm biến thể",
  pass: (star: number) => `Đạt sao ${star} trên đêm biến thể.`,
  fail: (star: number) => `Chưa đạt sao ${star} trên đêm biến thể. Sửa luật rồi chạy lại.`,
  passedBefore: "Bạn đã qua bài biến thể.",
} as const;

/**
 * Lật mặt sau (control-room.md §6): burn-rate alerts, symptoms over causes, label cardinality and
 * PII, and V-Game's real monitoring. Every V-Game line is read from the repository (task-4
 * report): docs/deploy.md, docs/design/engine-v0.2.md, render.yaml, the deploy smoke workflow and
 * backend/src, which imports no metrics or alerting library.
 */
export const CONTROL_BACKSIDE_VI = {
  open: "Lật mặt sau",
  close: "Gập mặt sau",
  heading: "Mặt sau: ngoài đời thật",
  lede: "Menu của màn này cố ý nhỏ để vừa 10 phút. Ngoài đời, người trực dựng báo động theo mấy ý dưới đây.",
  burnHeading: "Báo động theo tốc độ đốt ngân sách lỗi",
  burn: [
    "Google SRE workbook đề xuất báo động theo tốc độ đốt ngân sách lỗi của SLO. Với SLO 99,9 % trong 30 ngày, ngân sách là 0,1 % số yêu cầu; kêu khi tỉ lệ lỗi gấp 14,4 lần mức đó (1,44 %) trên cả cửa sổ 1 giờ lẫn cửa sổ 5 phút. Đốt như vậy trong 1 giờ là mất 2 % ngân sách của cả tháng.",
    "Cửa sổ 1 giờ chặn nhiễu ngắn; cửa sổ 5 phút làm báo động tắt ngay khi lỗi đã dứt. Màn này không có burn rate trong menu: cửa sổ 1 giờ có thời gian giữ là bản đơn giản của cùng ý, đòi điều kiện đúng đủ lâu mới kêu, nhưng chỉ nhìn một cửa sổ.",
  ],
  symptomHeading: "Báo theo triệu chứng, không theo nguyên nhân",
  symptom: [
    "Người dùng thấy chậm, thấy bị từ chối, thấy lỗi: đó là triệu chứng, và báo động nên nhìn vào đó. CPU, bộ nhớ hay số lượt hỏi là nguyên nhân hoặc tải; chúng hợp với bảng theo dõi để tìm nguyên nhân hơn là để đánh thức người trực.",
    "Lượt hỏi là tải, không phải triệu chứng: luật trên lượt hỏi không bắt được sự cố nào ở đây. Tỉ lệ từ chối là triệu chứng về chất lượng: sự cố B không làm lỗi 5xx tăng.",
  ],
  labelHeading: "Nhãn metric có giá",
  label:
    "Mỗi tổ hợp giá trị nhãn là một chuỗi metric riêng, và nhiều dịch vụ giám sát tính tiền theo số chuỗi. Giữ nhãn ở một tập giá trị nhỏ và cố định (đường dẫn, mã lỗi, model); đặt user_id làm nhãn thì số chuỗi nổ theo số người dùng, như sự cố C, và định danh người dùng (PII) nằm lại trong kho metric.",
  vgameHeading: "V-Game thật đang giám sát thế nào",
  vgame: [
    "V-Game chưa có luật báo động nào như trong màn này, và không nơi nào theo dõi tỉ lệ từ chối hay số chuỗi metric.",
    "API không xuất metric: backend không dùng thư viện metric nào.",
    "API ghi log lên Render: mỗi yêu cầu một dòng (đường dẫn và mã trạng thái), mỗi lượt chạy một dòng đếm lời gọi Gemini, cùng các dòng cảnh báo và lỗi. Không có gì tự đọc các dòng đó. Lỗi gọi model chỉ ghi tên lỗi, model, mã trạng thái và thời gian nghỉ, không ghi thân lỗi hay key.",
    "Tab Metrics của Render được xem bằng tay. Render dùng /api/health làm health check; trang đó trả ok khi tiến trình còn chạy, không đo chậm hay trả lời sai.",
    "Gần một báo động nhất là ba thứ: email cảnh báo của Render, nếu đã bật trong mục Notifications; bài smoke test lúc 07:00 mỗi sáng gọi trang chủ, /play, /api/health và /api/zones, hỏng thì GitHub gửi email cho chủ repo; và một monitor UptimeRobot tuỳ chọn trỏ vào /api/health.",
  ],
} as const;
