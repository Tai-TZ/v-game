import { describe, expect, it } from "vitest";

import {
  BUCKETS,
  DAY,
  HIDDEN_SEEDS,
  HOUR,
  METRICS,
  NAIVE,
  REFERENCE,
  SAMPLE_SEED,
  STARTER,
  VARIANT_SEED,
  type Metric,
  type Rule,
} from "./config";
import { evaluate, firingOf } from "./rules";
import {
  dayRows,
  geometry,
  hourEnd,
  hourly,
  HOURS,
  ruleTrace,
  stripScale,
  stripTop,
  VIEW,
} from "./stripGeometry";
import { generate, telemetry } from "./telemetry";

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
  const refusals: Rule = { metric: "tu_choi", kind: "nguong", threshold: 12, window: 60, hold: 15 };
  const rules: Rule[] = [
    refusals,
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
    // Its lines: the two thresholds and the 1-hour rule's own value.
    const own = Math.max(...ruleTrace(s, refusals).value);
    const y = stripScale(
      "tu_choi",
      hourly(s).tu_choi,
      [12, 30, own],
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

  it("draws nền × k from the first full previous window on, read at each hour's end", () => {
    const s = sample();
    const { line: values } = ruleTrace(s, relative);
    expect(values).toHaveLength(HOURS);
    // The 1-hour nền starts at day 2 00:55 (rules.ts): hour 24's last bucket, not before.
    const first = values.findIndex((v) => !Number.isNaN(v));
    expect(first).toBe(24);
    expect(hourEnd(first)).toBe(DAY + HOUR - 1);
    // The 1-day nền starts at day 2 23:55: hour 47.
    const day = ruleTrace(s, { ...relative, window: 1440 }).line;
    expect(day.findIndex((v) => !Number.isNaN(v))).toBe(47);
    expect(values[30]).toBeGreaterThan(2_000);
    const d = strip(geometry(s, rules, []), "p95_ms").baselines[0]?.d ?? "";
    // d3's line starts a new subpath after the gap: one "M" for the run from hour 24.
    expect(d.match(/M/g)).toHaveLength(1);
    expect(d).not.toContain("NaN");
  });

  it("draws each long-window rule's own value, and only those", () => {
    const s = sample();
    const g = geometry(s, rules, []);
    // Rule 0 (1 h) and rule 1 (1 h) get their own line; rule 2 (5 min) reads the spread.
    expect(strip(g, "tu_choi").values.map((v) => v.rule)).toEqual([0]);
    expect(strip(g, "p95_ms").values.map((v) => v.rule)).toEqual([1]);
    for (const m of ["luot_hoi", "loi_5xx", "so_chuoi"] as const)
      expect(strip(g, m).values).toEqual([]);
    const v = strip(g, "tu_choi").values[0];
    expect(v?.d.match(/L/g)?.length).toBe(HOURS - 1);
    expect(v?.trace).toEqual(ruleTrace(s, refusals));
  });

  // The review's cases: an hourly mean beside these crossed for up to 100 h with no page.
  const compared: Rule[] = [
    { metric: "luot_hoi", kind: "nguong", threshold: 200, window: 1440, hold: 0 },
    { metric: "luot_hoi", kind: "so_voi_nen", threshold: 1.5, window: 1440, hold: 0 },
    { metric: "luot_hoi", kind: "so_voi_nen", threshold: 1.5, window: 60, hold: 0 },
    { metric: "p95_ms", kind: "so_voi_nen", threshold: 1.1, window: 1440, hold: 0 },
    { metric: "tu_choi", kind: "nguong", threshold: 12, window: 1440, hold: 0 },
    { metric: "tu_choi", kind: "nguong", threshold: 12, window: 60, hold: 0 },
    { metric: "p95_ms", kind: "nguong", threshold: 3_800, window: 360, hold: 0 },
    { metric: "loi_5xx", kind: "nguong", threshold: 1, window: 60, hold: 0 },
    // CR-N3's P95 × 1,15 over 5 minutes: a ratio, so its value is drawn though the window is short.
    ...NAIVE["CR-N3"].filter((r) => r.kind === "so_voi_nen"),
  ];
  const above = (t: { value: Float64Array; line: Float64Array }) =>
    Array.from(t.value, (v, i) => v > (t.line[i] ?? Number.NaN));

  it("draws a value over its line exactly where the rule's condition holds at the hour's end", () => {
    const s = sample();
    for (const rule of compared) {
      const g = geometry(s, [rule], []);
      const drawn = strip(g, rule.metric).values[0]?.trace;
      if (!drawn) throw new Error("no value drawn");
      const fire = firingOf(s, rule);
      const want = Array.from({ length: HOURS }, (_, i) => fire[hourEnd(i)] === 1);
      expect(above(drawn), JSON.stringify(rule)).toEqual(want);
    }
  });

  it("puts the drawn crossings within an hour of the hours the rule fires, holds included", () => {
    const s = sample();
    // Only windows over 5 minutes: a 5-minute rule can fire between two hour ends, where its drawn
    // value (read at each hour's end) cannot show it. The exact test above covers those at the end.
    const all: Rule[] = [...compared, ...REFERENCE].filter((r) => r.window > 5);
    let checked = 0;
    for (const rule of all) {
      const up = above(ruleTrace(s, rule));
      const fire = firingOf(s, rule);
      const fires = Array.from({ length: HOURS }, (_, i) => {
        for (let t = i * HOUR; t <= hourEnd(i); t++) if (fire[t]) return true;
        return false;
      });
      const near = (xs: boolean[], i: number) => [i - 1, i, i + 1].some((j) => xs[j] === true);
      for (let i = 0; i < HOURS; i++) {
        if (fires[i]) expect(near(up, i), `${JSON.stringify(rule)} fires in hour ${i}`).toBe(true);
        if (up[i] && rule.hold === 0)
          expect(near(fires, i), `${JSON.stringify(rule)} drawn over in hour ${i}`).toBe(true);
      }
      checked += fires.filter(Boolean).length;
    }
    expect(checked).toBeGreaterThan(50);
  });

  it("draws a 5-minute ratio rule's own value, and a bare 5-minute threshold still reads the spread", () => {
    const s = sample();
    const ratio = NAIVE["CR-N3"][0];
    const bare = NAIVE["CR-N3"][1];
    if (!ratio || !bare) throw new Error("CR-N3 changed");
    expect(ratio).toMatchObject({ kind: "so_voi_nen", window: 5, hold: 0 });
    const g = geometry(s, [ratio, bare], []);
    expect(strip(g, "p95_ms").values.map((v) => v.rule)).toEqual([0]);
    expect(strip(g, "tu_choi").values).toEqual([]);
    // It is above its line for hours the 1-hour reading would miss: the line is not decoration.
    expect(above(ruleTrace(s, ratio)).some(Boolean)).toBe(true);
  });

  it("clips the 5-minute spread at the strip top and says so", () => {
    const s = sample();
    const g = geometry(s, STARTER, []);
    // A 5xx blip of about 7 % against a strip that ends near 2,5 %.
    const err = strip(g, "loi_5xx");
    expect(err.clipped).toBe(true);
    expect(Math.max(...hourly(s).loi_5xx.hi)).toBeGreaterThan(err.domain[1]);
    expect(strip(g, "so_chuoi").clipped).toBe(false);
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

  it("never draws a hidden night's or the variant's incidents, even when asked", () => {
    for (const seed of HIDDEN_SEEDS)
      expect(geometry(telemetry(seed), REFERENCE, [], true).incidents).toEqual([]);
    expect(geometry(telemetry(VARIANT_SEED, "variant"), REFERENCE, [], true).incidents).toEqual([]);
    // A sample-seeded night generated afresh is still the sample.
    expect(geometry(generate(SAMPLE_SEED), REFERENCE, [], true).incidents).toHaveLength(3);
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
