/**
 * The operator's diagnosis of one night (control-room.md §6): each line is a template filled with
 * numbers read from the series and the night's score, and shown only when its situation
 * happened. Lines come in this order:
 *
 * 1. `late`: the night's mean TTD is past star 2's target; the line names the slowest caught
 *    incident, its start and its TTD.
 * 2. `missed`: an incident no episode of its metric started inside, unless line 4 or 5 already
 *    speaks for it (B with no rule on tu_choi; C, always).
 * 3. `false_alarms`: the episodes that overlap no incident, and how many of them start at night.
 * 4. `no_refusal_rule`: no rule watches tu_choi and the night has B. The ratio is B's refusal
 *    rate over the 24 h before it started, both weighted by lượt hỏi; the 5xx rate is over B.
 * 5. `series_jump`: C was not caught. The numbers are số chuỗi in the bucket before C and in C's
 *    first bucket.
 */

import { DAY, type IncidentId, type Rule } from "./config";
import { DIAGNOSIS_VI } from "./copy";
import { STAR_RULES, type NightScore } from "./grade";
import type { Series } from "./telemetry";

export type DiagnosisLine =
  | { kind: "late"; incident: IncidentId; start: number; ttdMinutes: number; text: string }
  | { kind: "missed"; incident: IncidentId; start: number; text: string }
  | { kind: "false_alarms"; count: number; night: number; text: string }
  | { kind: "no_refusal_rule"; ratio: number; errorPct: number; text: string }
  | { kind: "series_jump"; from: number; to: number; text: string };

/** Σ numerator / Σ lượt hỏi over [from, to] inclusive, in %; 0 when nobody asked. */
function weightedRate(numerator: Float64Array, requests: Float64Array, from: number, to: number) {
  let num = 0;
  let den = 0;
  for (let t = Math.max(0, from); t <= to; t++) {
    num += numerator[t] ?? 0;
    den += requests[t] ?? 0;
  }
  return den > 0 ? (100 * num) / den : 0;
}

export function diagnose(
  series: Series,
  rules: readonly Rule[],
  night: NightScore,
): DiagnosisLine[] {
  const lines: DiagnosisLine[] = [];
  const watches = (metric: Rule["metric"]) => rules.some((r) => r.metric === metric);
  const has = (id: IncidentId) => series.incidents.find((i) => i.id === id);
  const b = has("B");
  const c = has("C");
  // B's numbers for line 4, read only when no rule watches tu_choi.
  let refusal: { ratio: number; errorPct: number } | null = null;
  if (b && !watches("tu_choi")) {
    const { requests, refusals, errors } = series.counts;
    const before = weightedRate(refusals, requests, b.start - DAY, b.start - 1);
    if (before > 0) {
      refusal = {
        ratio: weightedRate(refusals, requests, b.start, b.end) / before,
        errorPct: weightedRate(errors, requests, b.start, b.end),
      };
    }
  }

  if (night.meanTtd !== null && night.meanTtd > STAR_RULES.s2MaxMeanTtdMinutes) {
    let slowest: { id: IncidentId; start: number; ttd: number } | null = null;
    for (const inc of series.incidents) {
      const ttd = night.ttdMinutes[inc.id];
      if (ttd != null && (!slowest || ttd > slowest.ttd)) {
        slowest = { id: inc.id, start: inc.start, ttd };
      }
    }
    if (slowest) {
      lines.push({
        kind: "late",
        incident: slowest.id,
        start: slowest.start,
        ttdMinutes: slowest.ttd,
        text: DIAGNOSIS_VI.late(slowest.id, slowest.start, slowest.ttd),
      });
    }
  }

  for (const inc of series.incidents) {
    if (night.caught[inc.id] !== false) continue;
    if ((inc.id === "B" && refusal) || inc.id === "C") continue;
    lines.push({
      kind: "missed",
      incident: inc.id,
      start: inc.start,
      text: DIAGNOSIS_VI.missed(inc.id, inc.start),
    });
  }

  if (night.falseAlarms > 0) {
    lines.push({
      kind: "false_alarms",
      count: night.falseAlarms,
      night: night.nightFalse,
      text: DIAGNOSIS_VI.falseAlarms(night.falseAlarms, night.nightFalse),
    });
  }

  if (refusal) {
    lines.push({
      kind: "no_refusal_rule",
      ...refusal,
      text: DIAGNOSIS_VI.noRefusalRule(refusal.ratio, refusal.errorPct),
    });
  }

  if (c && night.caught.C === false) {
    const values = series.values.so_chuoi;
    const from = values[c.start - 1] ?? 0;
    const to = values[c.start] ?? 0;
    lines.push({ kind: "series_jump", from, to, text: DIAGNOSIS_VI.seriesJump(from, to) });
  }

  return lines;
}
