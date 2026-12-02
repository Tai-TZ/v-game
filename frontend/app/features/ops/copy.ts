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
