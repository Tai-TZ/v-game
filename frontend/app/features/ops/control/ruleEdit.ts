/**
 * Rule-card edits as pure functions (control-room.md §4 "Luật báo động"): the 4-rule cap, the
 * rule a new card starts with, and the threshold kept inside its slider when the metric or the
 * kind changes.
 */

import {
  defaultRule,
  MAX_RULES,
  METRICS,
  THRESHOLD_DOMAINS,
  type Domain,
  type Rule,
} from "./config";

export const domainOf = (rule: Pick<Rule, "metric" | "kind">): Domain =>
  THRESHOLD_DOMAINS[rule.metric][rule.kind];

/** A value on the domain's grid, inside it: 1.1500000000000001 → 1.15. */
export function snap(domain: Domain, value: number): number {
  if (!Number.isFinite(value)) return domain.initial;
  const steps = Math.round((value - domain.min) / domain.step);
  const decimals = (String(domain.step).split(".")[1] ?? "").length;
  const snapped = Number((domain.min + steps * domain.step).toFixed(decimals));
  return Math.min(domain.max, Math.max(domain.min, snapped));
}

/**
 * A card's change. A new metric or kind brings a new slider: the same domain keeps the value
 * (snapped into it), another one starts at its own initial value, since 4 000 ms means nothing
 * as a ratio or a count of series.
 */
export function editRule(rule: Rule, patch: Partial<Rule>): Rule {
  const next = { ...rule, ...patch };
  const before = domainOf(rule);
  const after = domainOf(next);
  if (after !== before) next.threshold = after.initial;
  next.threshold = snap(after, next.threshold);
  return next;
}

/** The first metric no rule watches yet (in menu order), or the first metric. */
export function nextRule(rules: readonly Rule[]): Rule {
  const free = METRICS.find((m) => !rules.some((r) => r.metric === m));
  return defaultRule(free ?? METRICS[0] ?? "luot_hoi");
}

export const canAdd = (rules: readonly Rule[]): boolean => rules.length < MAX_RULES;

/** One more rule, never past the cap. */
export const addRule = (rules: readonly Rule[]): Rule[] =>
  canAdd(rules) ? [...rules, nextRule(rules)] : [...rules];

export const removeRule = (rules: readonly Rule[], index: number): Rule[] =>
  rules.filter((_, i) => i !== index);

export const replaceRule = (rules: readonly Rule[], index: number, patch: Partial<Rule>): Rule[] =>
  rules.map((r, i) => (i === index ? editRule(r, patch) : r));
