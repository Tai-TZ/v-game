/**
 * Anh Tùng's diagnosis (rush-hour.md §8): the four templates, each filled from a result and
 * shown only when its situation happened. Lines come in the template order.
 */

import { MODEL } from "./config";
import { DIAGNOSIS_VI } from "./copy";
import { STAR_RULES } from "./grade";
import type { SimResult } from "./simulate";

export type DiagnosisLine =
  /** Bão thử lại: the minute with the most retries, and how many questions they were for. */
  | { kind: "retry_storm"; minute: number; retries: number; questions: number; text: string }
  /** Người chạy loạn chiếm chỗ: the minute one rider's calls were the biggest share. */
  | { kind: "rider_hog"; minute: number; riderCalls: number; calls: number; text: string }
  /** Trả lời trễ qua model dự phòng. */
  | { kind: "late_fallback"; late: number; text: string }
  /** Trung bình đẹp, đuôi xấu: the mean within the SLO, P99 past it (both in ms). */
  | { kind: "mean_vs_tail"; mean: number; p99: number; text: string };

function firstMax(values: number[]): number {
  let best = 0;
  values.forEach((v, i) => {
    if (v > (values[best] ?? 0)) best = i;
  });
  return best;
}

export function diagnose(result: SimResult): DiagnosisLine[] {
  const { stats, perMinute, events } = result;
  const lines: DiagnosisLine[] = [];
  const calls = events.filter((e) => e.model !== null);

  if (stats.maxRetriesPerMinute > STAR_RULES.s2MaxRetriesPerMinute) {
    const minute = firstMax(perMinute.map((r) => r.retries));
    const retried = calls.filter((e) => e.retry > 0 && e.minute === minute);
    const questions = new Set(retried.map((e) => e.question)).size;
    lines.push({
      kind: "retry_storm",
      minute,
      retries: retried.length,
      questions,
      text: DIAGNOSIS_VI.retryStorm(minute, retried.length, questions),
    });
  }

  if (stats.riderMaxPerMinute > STAR_RULES.s3RiderMaxPerMinute) {
    let best: { minute: number; riderCalls: number; calls: number } | null = null;
    for (const row of perMinute) {
      if (row.calls === 0) continue;
      const byRider = new Map<number, number>();
      for (const e of calls) {
        if (e.who === "rider" && e.minute === row.minute) {
          byRider.set(e.user, (byRider.get(e.user) ?? 0) + 1);
        }
      }
      const riderCalls = Math.max(0, ...byRider.values());
      // The most salient minute: the largest share of the minute's calls.
      if (riderCalls > 0 && (!best || riderCalls * best.calls > best.riderCalls * row.calls)) {
        best = { minute: row.minute, riderCalls, calls: row.calls };
      }
    }
    if (best) {
      lines.push({
        kind: "rider_hog",
        ...best,
        text: DIAGNOSIS_VI.riderHog(best.riderCalls, best.calls, best.minute),
      });
    }
  }

  if (stats.lateFallbackAnswers > 0) {
    lines.push({
      kind: "late_fallback",
      late: stats.lateFallbackAnswers,
      text: DIAGNOSIS_VI.lateFallback(stats.lateFallbackAnswers),
    });
  }

  if (stats.p99 > MODEL.sloMs && stats.mean <= MODEL.sloMs) {
    lines.push({
      kind: "mean_vs_tail",
      mean: stats.mean,
      p99: stats.p99,
      text: DIAGNOSIS_VI.meanVsTail(stats.mean, stats.p99),
    });
  }

  return lines;
}
