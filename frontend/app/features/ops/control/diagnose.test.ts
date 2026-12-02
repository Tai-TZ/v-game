import { describe, expect, it } from "vitest";

import { DAY, NAIVE, REFERENCE, SAMPLE_SEED, VARIANT_SEED, at, type Rule } from "./config";
import * as COPY from "./copy";
import {
  DIAGNOSIS_VI,
  bucketLabel,
  decimal,
  duration,
  integer,
  ruleText,
  thresholdText,
} from "./copy";
import { diagnose } from "./diagnose";
import { ep, flatSeries } from "./test-fixtures";
import type { Incident } from "./telemetry";
import { STAR_RULES, scoreNight } from "./grade";
import { evaluate } from "./rules";
import { telemetry, type Series } from "./telemetry";

const run = (rules: readonly Rule[], s: Series = telemetry(SAMPLE_SEED)) => {
  const night = scoreNight(s, evaluate(s, rules).episodes);
  return { night, lines: diagnose(s, rules, night) };
};

/** Σ numerator / Σ requests over [from, to], in %, computed here independently. */
const rate = (s: Series, num: Float64Array, from: number, to: number) => {
  let n = 0;
  let d = 0;
  for (let t = from; t <= to; t++) {
    n += num[t] ?? 0;
    d += s.counts.requests[t] ?? 0;
  }
  return (100 * n) / d;
};

describe("diagnose", () => {
  it("says nothing on the reference's sample night", () => {
    expect(run(REFERENCE).lines).toEqual([]);
  });

  it("reads CR-N1's night: A late, false alarms, no rule on tu_choi, C's jump", () => {
    const s = telemetry(SAMPLE_SEED);
    const { night, lines } = run(NAIVE["CR-N1"], s);
    expect(lines.map((l) => l.kind)).toEqual([
      "late",
      "false_alarms",
      "no_refusal_rule",
      "series_jump",
    ]);
    const late = lines[0];
    expect(late).toMatchObject({
      incident: "A",
      metric: "p95_ms",
      start: s.plan.A.start,
      ttdMinutes: night.ttdMinutes.A,
    });
    expect(night.meanTtd).toBeGreaterThan(STAR_RULES.s2MaxMeanTtdMinutes);
    // 16 h 10 min against A's 16 h cap: the line says the cap, so the reader sees why A.
    expect(late).toMatchObject({ capMinutes: 16 * 60, overCap: true });
    expect(late?.text).toBe(
      `Sự cố A bắt đầu ngày 3, 10:00, luật đầu tiên trên P95 thời gian trả lời bắt đầu kêu sau ${duration(night.ttdMinutes.A ?? 0)}, quá hạn 16 giờ của sự cố này.`,
    );
    expect(lines[1]).toMatchObject({ count: night.falseAlarms, night: night.nightFalse });
    const c = s.plan.C.start;
    expect(lines[3]).toMatchObject({ from: s.values.so_chuoi[c - 1], to: s.values.so_chuoi[c] });
    expect(lines[3]?.text).toBe(
      `Số chuỗi metric tăng từ ${integer(s.values.so_chuoi[c - 1] ?? 0)} lên ${integer(s.values.so_chuoi[c] ?? 0)} trong 5 phút: nhãn mới có bao nhiêu giá trị?`,
    );
  });

  it("fills the no-tu_choi line with B's own numbers, and does not call B missed again", () => {
    const s = telemetry(SAMPLE_SEED);
    const { lines } = run(NAIVE["CR-N5"], s);
    const line = lines.find((l) => l.kind === "no_refusal_rule");
    const { B } = s.plan;
    const ratio =
      rate(s, s.counts.refusals, B.start, B.end) /
      rate(s, s.counts.refusals, B.start - DAY, B.start - 1);
    const errorPct = rate(s, s.counts.errors, B.start, B.end);
    expect(line).toMatchObject({ kind: "no_refusal_rule" });
    if (line?.kind !== "no_refusal_rule") return;
    expect(line.ratio).toBeCloseTo(ratio, 9);
    expect(line.errorPct).toBeCloseTo(errorPct, 9);
    // The sample's B triples the refusals (6 % → 18 %), and 5xx stays near 0,5 %.
    expect(line.ratio).toBeGreaterThan(2.5);
    expect(line.ratio).toBeLessThan(3.5);
    expect(line.errorPct).toBeLessThan(1);
    expect(line.text).toBe(DIAGNOSIS_VI.noRefusalRule(ratio, errorPct));
    expect(line.text).toContain(`gấp ${decimal(ratio)} lần`);
    expect(lines.some((l) => l.kind === "missed" && l.incident === "B")).toBe(false);
  });

  it("names a missed incident when a rule watched its metric and never fired inside it", () => {
    const rules: Rule[] = [
      { metric: "p95_ms", kind: "nguong", threshold: 8_000, window: 60, hold: 60 },
      { metric: "tu_choi", kind: "nguong", threshold: 40, window: 60, hold: 60 },
      REFERENCE[2],
    ];
    const s = telemetry(SAMPLE_SEED);
    const { lines } = run(rules, s);
    // Only C is caught, in 15 minutes: no late line.
    expect(lines.map((l) => l.kind)).toEqual(["missed", "missed"]);
    expect(lines[0]).toMatchObject({ incident: "A", start: s.plan.A.start });
    expect(lines[0]?.text).toBe(
      "Sự cố A bắt đầu ngày 3, 10:00 mà chưa luật nào trên P95 thời gian trả lời bắt đầu kêu trong lúc nó diễn ra.",
    );
    expect(lines[1]).toMatchObject({ incident: "B", start: s.plan.B.start });
  });

  it("counts CR-N3's false alarms and the ones at night, as the score has them", () => {
    const { night, lines } = run(NAIVE["CR-N3"]);
    const line = lines.find((l) => l.kind === "false_alarms");
    expect(line).toMatchObject({ count: night.falseAlarms, night: night.nightFalse });
    expect(night.nightFalse).toBeGreaterThan(0);
    expect(line?.text).toBe(
      `${night.falseAlarms} đợt báo động không ứng với sự cố nào trên đúng metric của nó; ${night.nightFalse} đợt rơi vào ban đêm, khi ít lượt hỏi.`,
    );
  });

  it("names the metric when rules on other metrics went off inside the incident", () => {
    // A on day 1 06:00–17:55, B on day 2 08:00–11:55. A 5xx rule and a tu_choi rule page inside
    // A, the p95 rule never pages: A is missed ON P95, and the line must say so, not "no rule".
    const incidents: Incident[] = [
      { id: "A", start: at(1, 6), end: at(1, 18) - 1 },
      { id: "B", start: at(2, 8), end: at(2, 12) - 1 },
    ];
    const s = flatSeries(3 * DAY, incidents);
    const rules: Rule[] = [
      { metric: "p95_ms", kind: "nguong", threshold: 8_000, window: 60, hold: 60 },
      { metric: "loi_5xx", kind: "nguong", threshold: 2, window: 5, hold: 0 },
      { metric: "tu_choi", kind: "nguong", threshold: 12, window: 60, hold: 15 },
    ];
    const episodes = [
      ep(at(1, 7), at(1, 7), "loi_5xx", 1),
      ep(at(1, 9), at(1, 10), "tu_choi", 2),
      ep(at(2, 8) + 3, at(2, 9), "tu_choi", 2),
    ];
    const night = scoreNight(s, episodes);
    expect(night.caught).toEqual({ A: false, B: true });
    const lines = diagnose(s, rules, night);
    expect(lines.map((l) => l.kind)).toEqual(["missed", "false_alarms"]);
    expect(lines[0]).toMatchObject({ incident: "A", metric: "p95_ms" });
    expect(lines[0]?.text).toBe(
      "Sự cố A bắt đầu ngày 1, 06:00 mà chưa luật nào trên P95 thời gian trả lời bắt đầu kêu trong lúc nó diễn ra.",
    );
    // The 5xx and tu_choi pages inside A are false: they fit no incident on their own metric.
    expect(lines[1]).toMatchObject({ count: 2 });
    expect(lines[1]?.text).toContain("không ứng với sự cố nào trên đúng metric của nó");
  });

  it("names the metric whose first rule was late, and the incident most past its cap", () => {
    // A caught in 3 h (cap 16 h), B in 3 h (cap 2 h): the mean is 3 h, star 2 fails on B's cap.
    const incidents: Incident[] = [
      { id: "A", start: at(1, 6), end: at(1, 18) - 1 },
      { id: "B", start: at(2, 8), end: at(2, 12) - 1 },
    ];
    const s = flatSeries(3 * DAY, incidents);
    const night = scoreNight(s, [
      ep(at(1, 9), at(1, 9), "p95_ms"),
      ep(at(2, 11), at(2, 11), "tu_choi"),
    ]);
    const lines = diagnose(s, [], night);
    expect(lines[0]).toMatchObject({
      kind: "late",
      incident: "B",
      metric: "tu_choi",
      overCap: true,
    });
    expect(lines[0]?.text).toBe(
      "Sự cố B bắt đầu ngày 2, 08:00, luật đầu tiên trên tỉ lệ từ chối bắt đầu kêu sau 3 giờ, quá hạn 2 giờ của sự cố này.",
    );
  });

  it("says the cap was kept when only the night's mean is past the target", () => {
    // A in 15 h 50 min (cap 16 h), B in 1 h 55 min (cap 2 h), C in 55 min (cap 1 h): every
    // incident within its cap, the mean 6 h 13 min past 6 h. The slowest, A, is named.
    const incidents: Incident[] = [
      { id: "A", start: at(1, 0), end: at(1, 23, 55) },
      { id: "B", start: at(2, 0), end: at(2, 6) - 1 },
      { id: "C", start: at(3, 0), end: 3 * DAY - 1 },
    ];
    const s = flatSeries(3 * DAY, incidents);
    const night = scoreNight(s, [
      ep(at(1, 15, 50), at(1, 15, 50), "p95_ms"),
      ep(at(2, 1, 55), at(2, 1, 55), "tu_choi"),
      ep(at(3, 0, 55), at(3, 0, 55), "so_chuoi"),
    ]);
    expect(night.meanTtd).toBeGreaterThan(STAR_RULES.s2MaxMeanTtdMinutes);
    const lines = diagnose(s, [], night);
    expect(lines[0]).toMatchObject({
      kind: "late",
      incident: "A",
      ttdMinutes: 950,
      capMinutes: 960,
      overCap: false,
    });
    expect(lines[0]?.text).toBe(
      "Sự cố A bắt đầu ngày 1, 00:00, luật đầu tiên trên P95 thời gian trả lời bắt đầu kêu sau 15 giờ 50 phút, trong hạn 16 giờ của sự cố này nhưng kéo trung bình quá 6 giờ.",
    );
  });

  it("drops the night clause when no false alarm is at night", () => {
    expect(DIAGNOSIS_VI.falseAlarms(2, 0)).toBe(
      "2 đợt báo động không ứng với sự cố nào trên đúng metric của nó.",
    );
  });

  it("reads the variant's D like any incident", () => {
    const variant = telemetry(VARIANT_SEED, "variant");
    const rules = REFERENCE.filter((r) => r.metric !== "loi_5xx");
    const { lines } = run(rules, variant);
    const d = variant.incidents.find((i) => i.id === "D");
    expect(lines).toContainEqual(
      expect.objectContaining({ kind: "missed", incident: "D", start: d?.start }),
    );
  });

  it("says a lượt hỏi rule can catch nothing, whether it is quiet or loud, and only then", () => {
    const quiet: Rule = {
      metric: "luot_hoi",
      kind: "nguong",
      threshold: 600,
      window: 60,
      hold: 60,
    };
    const loud: Rule = {
      metric: "luot_hoi",
      kind: "so_voi_nen",
      threshold: 1.05,
      window: 5,
      hold: 0,
    };
    for (const load of [quiet, loud]) {
      const rules = [...REFERENCE, load];
      const { night, lines } = run(rules);
      // True of the night as scored: the lượt hỏi rule adds no catch, only false alarms.
      expect(night.caught).toEqual(run(REFERENCE).night.caught);
      expect(lines.at(-1)).toEqual({
        kind: "load_rule",
        text: "Lượt hỏi là tải, không phải triệu chứng: luật trên lượt hỏi không bắt được sự cố nào ở đây.",
      });
    }
    expect(run([quiet]).night.caught).toEqual({ A: false, B: false, C: false });
    expect(run(NAIVE["CR-N1"]).lines.map((l) => l.kind)).not.toContain("load_rule");
  });

  it("writes no em dash", () => {
    for (const rules of [...Object.values(NAIVE), REFERENCE]) {
      for (const l of run(rules).lines) expect(l.text).not.toContain("—");
    }
    const strings = JSON.stringify(COPY);
    expect(strings).not.toContain("—");
  });
});

describe("copy helpers", () => {
  it("formats numbers, times and durations the Vietnamese way", () => {
    expect(integer(9_044)).toBe("9.044");
    expect(integer(1_200_000)).toBe("1.200.000");
    expect(integer(999)).toBe("999");
    expect(integer(0)).toBe("0");
    expect(decimal(3.04)).toBe("3,0");
    expect(bucketLabel(at(3, 10))).toBe("ngày 3, 10:00");
    expect(bucketLabel(0)).toBe("ngày 1, 00:00");
    expect(bucketLabel(at(14, 23, 55))).toBe("ngày 14, 23:55");
    expect(duration(45)).toBe("45 phút");
    expect(duration(545)).toBe("9 giờ 5 phút");
    expect(duration(600)).toBe("10 giờ");
    expect(duration(1_440)).toBe("1 ngày");
    expect(duration(1_565)).toBe("1 ngày 2 giờ");
  });

  it("writes a rule in one line", () => {
    expect(ruleText(REFERENCE[1])).toBe("Tỉ lệ từ chối > 12 %, cửa sổ 1 giờ, giữ 15 phút");
    expect(ruleText(REFERENCE[0])).toBe(
      "P95 thời gian trả lời > nền × 1,10, cửa sổ 1 giờ, giữ 1 giờ",
    );
    expect(thresholdText({ metric: "p95_ms", kind: "nguong", threshold: 4_000 })).toBe("4.000 ms");
    expect(thresholdText({ metric: "loi_5xx", kind: "nguong", threshold: 2.5 })).toBe("2,5 %");
  });
});
