import { describe, expect, it } from "vitest";

import {
  MAX_RULES,
  RATIO_DOMAIN,
  REFERENCE,
  STARTER,
  THRESHOLD_DOMAINS,
  type Rule,
} from "./config";
import { addRule, canAdd, editRule, nextRule, removeRule, replaceRule, snap } from "./ruleEdit";

const p95: Rule = { metric: "p95_ms", kind: "nguong", threshold: 4_000, window: 5, hold: 0 };

describe("rule edits", () => {
  it("snaps a slider value onto its grid and inside its domain", () => {
    expect(snap(RATIO_DOMAIN, 1.1500000000000001)).toBe(1.15);
    expect(snap(RATIO_DOMAIN, 0.2)).toBe(RATIO_DOMAIN.min);
    expect(snap(RATIO_DOMAIN, 99)).toBe(RATIO_DOMAIN.max);
    expect(snap(THRESHOLD_DOMAINS.loi_5xx.nguong, 2.26)).toBe(2.5);
    expect(snap(THRESHOLD_DOMAINS.p95_ms.nguong, Number.NaN)).toBe(4_000);
  });

  it("starts a new slider at its own value when the metric or the kind changes it", () => {
    // ms means nothing as % of refusals: the tu_choi slider starts at its initial value.
    expect(editRule(p95, { metric: "tu_choi" }).threshold).toBe(
      THRESHOLD_DOMAINS.tu_choi.nguong.initial,
    );
    expect(editRule(p95, { kind: "so_voi_nen" }).threshold).toBe(RATIO_DOMAIN.initial);
    // The ratio slider is the same for every metric: the value stays.
    const ratio: Rule = { ...p95, kind: "so_voi_nen", threshold: 1.1 };
    expect(editRule(ratio, { metric: "tu_choi" })).toMatchObject({
      metric: "tu_choi",
      threshold: 1.1,
    });
    // Window and hold leave the threshold alone; a threshold edit is snapped and clamped.
    expect(editRule(p95, { window: 60, hold: 15 })).toEqual({ ...p95, window: 60, hold: 15 });
    expect(editRule(p95, { threshold: 99_999 }).threshold).toBe(
      THRESHOLD_DOMAINS.p95_ms.nguong.max,
    );
  });

  it("adds the first metric no rule watches, never past 4 rules", () => {
    expect(nextRule(STARTER).metric).toBe("luot_hoi");
    expect(nextRule(REFERENCE).metric).toBe("luot_hoi");
    expect(nextRule([]).metric).toBe("luot_hoi");
    const watched = (["luot_hoi", "p95_ms"] as const).map((metric) => ({ ...p95, metric }));
    expect(nextRule(watched).metric).toBe("tu_choi");

    let rules: Rule[] = [];
    for (let i = 0; i < 6; i++) rules = addRule(rules);
    expect(rules).toHaveLength(MAX_RULES);
    expect(canAdd(rules)).toBe(false);
    expect(addRule(rules)).toHaveLength(MAX_RULES);
  });

  it("removes and replaces by position, leaving the others as they were", () => {
    const rules = [...REFERENCE];
    expect(removeRule(rules, 1)).toEqual([REFERENCE[0], REFERENCE[2], REFERENCE[3]]);
    const replaced = replaceRule(rules, 2, { hold: 0 });
    expect(replaced[2]).toEqual({ ...REFERENCE[2], hold: 0 });
    expect(replaced[0]).toBe(REFERENCE[0]);
    expect(removeRule([p95], 0)).toEqual([]);
  });
});
