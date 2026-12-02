import { describe, expect, it } from "vitest";

import {
  BUCKETS,
  DAY,
  HOUR,
  METRICS,
  REFERENCE,
  SAMPLE_SEED,
  STARTER,
  type Metric,
  type Rule,
} from "./config";
import { evaluate } from "./rules";
import {
  baselineHourly,
  dayRows,
  geometry,
  hourly,
  HOURS,
  stripScale,
  stripTop,
  VIEW,
} from "./stripGeometry";
import { telemetry } from "./telemetry";

const sample = () => telemetry(SAMPLE_SEED);
const strip = (g: ReturnType<typeof geometry>, metric: Metric) => {
  const s = g.strips.find((x) => x.metric === metric);
  if (!s) throw new Error(`no strip ${metric}`);
  return s;
};

describe("hourly", () => {
  it("draws 336 hours per metric, rates weighted by lượt hỏi, with each hour's 5-minute spread", () => {
    const s = sample();
    const h = hourly(s);
    expect(HOURS).toBe(336);
    for (const m of METRICS) {
      expect(h[m].value).toHaveLength(HOURS);
      for (let i = 0; i < HOURS; i++) {
        expect(h[m].lo[i] ?? 0).toBeLessThanOrEqual(h[m].hi[i] ?? 0);
        expect(Number.isFinite(h[m].value[i])).toBe(true);
      }
    }
    // Hour 3 of day 1 (night): Σ refusals / Σ lượt hỏi, not the mean of twelve noisy rates.
    const i = 3;
    let num = 0;
    let den = 0;
    let p95 = 0;
    for (let t = i * HOUR; t < (i + 1) * HOUR; t++) {
      num += s.counts.refusals[t] ?? 0;
      den += s.counts.requests[t] ?? 0;
      p95 += s.values.p95_ms[t] ?? 0;
    }
    expect(h.tu_choi.value[i]).toBeCloseTo((100 * num) / den, 9);
    expect(h.p95_ms.value[i]).toBeCloseTo(p95 / HOUR, 9);
    // Cached per series: a rule edit costs nothing here.
    expect(hourly(s)).toBe(h);
  });
});

describe("dayRows", () => {
  it("gives 14 rows that carry the line's numbers and every episode once", () => {
    const s = sample();
    const { episodes } = evaluate(s, STARTER);
    const rows = dayRows(s, episodes);
    expect(rows).toHaveLength(14);
    const total = rows.reduce((sum, r) => sum + r.requests, 0);
    expect(total).toBe(s.counts.requests.reduce((sum, v) => sum + v, 0));
    expect(rows.reduce((sum, r) => sum + r.episodes, 0)).toBe(episodes.length);
    const h = hourly(s);
    for (const r of rows) {
      const day = Array.from(h.so_chuoi.value.slice(r.day * 24, (r.day + 1) * 24));
      expect(r.so_chuoi).toBe(Math.max(...day));
    }
    // B (day 9 14:00 to day 10 10:00) and C (day 11 on) stand out in the table.
    const b = Math.max(rows[8]?.tu_choi ?? 0, rows[9]?.tu_choi ?? 0);
    const others = rows.filter((r) => r.day !== 8 && r.day !== 9).map((r) => r.tu_choi);
    expect(b).toBeGreaterThan(1.5 * Math.max(...others));
    expect(rows[9]?.so_chuoi).toBeLessThan(2_000);
    expect(rows[10]?.so_chuoi).toBeGreaterThan(8_000);
  });
});

describe("geometry", () => {
  const relative: Rule = {
    metric: "p95_ms",
    kind: "so_voi_nen",
    threshold: 1.1,
    window: 60,
    hold: 60,
  };
  const rules: Rule[] = [
    { metric: "tu_choi", kind: "nguong", threshold: 12, window: 60, hold: 15 },
    relative,
    { metric: "tu_choi", kind: "nguong", threshold: 30, window: 5, hold: 0 },
  ];

  it("draws each threshold and each nền × k on its own metric's strip, and nowhere else", () => {
    const s = sample();
    const { episodes } = evaluate(s, rules);
    const g = geometry(s, rules, episodes);
    expect(g.strips.map((x) => x.metric)).toEqual(METRICS);
    const tu = strip(g, "tu_choi");
    expect(tu.thresholds.map((t) => t.rule)).toEqual([0, 2]);
    for (const m of METRICS.filter((x) => x !== "tu_choi"))
      expect(strip(g, m).thresholds).toEqual([]);
    const p95 = strip(g, "p95_ms");
    expect(p95.baselines.map((b) => b.rule)).toEqual([1]);
    for (const m of METRICS.filter((x) => x !== "p95_ms"))
      expect(strip(g, m).baselines).toEqual([]);

    // The line sits at the threshold on the strip's own scale, inside the strip.
    const y = stripScale(
      "tu_choi",
      hourly(s).tu_choi,
      [12, 30],
      stripTop(METRICS.indexOf("tu_choi")),
      tu.bottom,
    );
    expect(tu.thresholds[0]?.y).toBeCloseTo(y(12), 9);
    expect(tu.thresholds[1]?.y).toBeCloseTo(y(30), 9);
    for (const t of tu.thresholds) {
      expect(t.y).toBeGreaterThanOrEqual(tu.top);
      expect(t.y).toBeLessThanOrEqual(tu.bottom);
    }
    // 30 % sits above 12 %, and the domain stretched to show it.
    expect(tu.thresholds[1]?.y ?? 0).toBeLessThan(tu.thresholds[0]?.y ?? 0);
    expect(tu.domain[1]).toBeGreaterThanOrEqual(30);
  });

  it("draws nền × k from day 2 on, with a gap where there is no nền yet", () => {
    const s = sample();
    const values = baselineHourly(s, relative);
    expect(values).toHaveLength(HOURS);
    expect(Number.isNaN(values[0])).toBe(true);
    expect(Number.isNaN(values[23])).toBe(true);
    expect(values[30]).toBeGreaterThan(2_000);
    const d = strip(geometry(s, rules, []), "p95_ms").baselines[0]?.d ?? "";
    // d3's line starts a new subpath after the gap: one "M" for the day-2-on run.
    expect(d.match(/M/g)).toHaveLength(1);
    expect(d).not.toContain("NaN");
  });

  it("puts each rule's episodes in its own lane row, one mark per episode or merged run", () => {
    const s = sample();
    const { episodes } = evaluate(s, rules);
    const g = geometry(s, rules, episodes);
    expect(g.episodes.reduce((sum, e) => sum + e.count, 0)).toBe(episodes.length);
    for (const e of g.episodes) {
      expect(e.metric).toBe(rules[e.rule]?.metric);
      expect(e.x).toBeGreaterThanOrEqual(VIEW.left);
      expect(e.x + e.width).toBeLessThanOrEqual(VIEW.width - VIEW.right + 1e-9);
    }
    const rows = new Set(g.episodes.map((e) => `${e.rule}:${e.y}`));
    const ys = new Set(g.episodes.map((e) => e.y));
    expect(ys.size).toBe(new Set(g.episodes.map((e) => e.rule)).size);
    expect(rows.size).toBe(ys.size);
  });

  it("has no incident band unless asked, and then only the night's own incidents", () => {
    const s = sample();
    expect(geometry(s, REFERENCE, []).incidents).toEqual([]);
    const shown = geometry(s, REFERENCE, [], true).incidents;
    expect(shown.map((b) => b.id)).toEqual(["A", "B", "C"]);
    const c = shown[2];
    expect((c?.x ?? 0) + (c?.width ?? 0)).toBeCloseTo(VIEW.width - VIEW.right, 9);
  });

  it("stays a few hundred marks even for four rules paging as often as they can", () => {
    const s = sample();
    const rules4: Rule[] = METRICS.slice(0, 4).map((metric) => ({
      metric,
      kind: "nguong",
      threshold: 1,
      window: 5,
      hold: 0,
    }));
    // The most episodes a rule can have: 5 minutes on, then the 1 h silence that splits them.
    const episodes = rules4.flatMap((r, rule) =>
      Array.from({ length: Math.floor(BUCKETS / (HOUR + 1)) }, (_, k) => ({
        start: k * (HOUR + 1),
        end: k * (HOUR + 1),
        rule,
        metric: r.metric,
      })),
    );
    expect(episodes.length).toBeGreaterThan(1_200);
    const g = geometry(s, rules4, episodes);
    expect(g.episodes.reduce((sum, e) => sum + e.count, 0)).toBe(episodes.length);
    expect(g.episodes.length).toBeLessThanOrEqual(4 * 400);
    expect(g.days).toHaveLength(14);
    expect(g.weekends).toHaveLength(2);
    expect(g.grid.match(/M/g)).toHaveLength(13);
    expect(BUCKETS / DAY).toBe(14);
  });
});
