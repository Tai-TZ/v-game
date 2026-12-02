import { useEffect, useId, useRef, type ReactElement, type ReactNode } from "react";

import { buttonClass } from "~/components/ui/button";

import { HOLDS, KINDS, METRICS, WINDOWS, type Rule } from "./config";
import { HOLD_VI, KIND_VI, METRIC_VI, RULES_VI, thresholdText, WINDOW_VI } from "./copy";
import { addRule, canAdd, domainOf, removeRule, replaceRule } from "./ruleEdit";

const FIELD = "mt-1 min-h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm";

/**
 * The rule cards (control-room.md §6.2): up to 4, each a fieldset of native controls with visible
 * labels: the metric, the kind, the threshold as a `<input type="range">` with its value beside
 * it, the window and the hold. Every change goes straight to `onChange`; the page replays the
 * sample at once, so there is no run button.
 *
 * Focus follows the edit: a new card takes it on its first menu; a removed card hands it to
 * "Thêm luật", which is always there.
 */
export function RuleBuilder({
  rules,
  onChange,
}: {
  rules: readonly Rule[];
  onChange: (next: Rule[]) => void;
}): ReactElement {
  const fullNote = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const firstFields = useRef<(HTMLSelectElement | null)[]>([]);
  const focus = useRef<"new" | "add" | null>(null);
  const full = !canAdd(rules);

  useEffect(() => {
    if (focus.current === "new") firstFields.current[rules.length - 1]?.focus();
    if (focus.current === "add") addRef.current?.focus();
    focus.current = null;
  }, [rules.length]);

  return (
    <div data-cr-rules="" className="mt-4">
      {rules.length === 0 && (
        <p data-cr-no-rules="" className="text-sm text-fg-muted">
          {RULES_VI.empty}
        </p>
      )}
      <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {rules.map((rule, index) => (
          <li key={index} className="min-w-0">
            <RuleCard
              index={index}
              rule={rule}
              firstRef={(node) => {
                firstFields.current[index] = node;
              }}
              onEdit={(patch) => onChange(replaceRule(rules, index, patch))}
              onRemove={() => {
                focus.current = "add";
                onChange(removeRule(rules, index));
              }}
            />
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        {/* At the cap the button is disabled with the reason beside it, never hidden. */}
        <button
          ref={addRef}
          type="button"
          data-cr-add=""
          disabled={full}
          aria-describedby={full ? fullNote : undefined}
          onClick={() => {
            if (!canAdd(rules)) return;
            focus.current = "new";
            onChange(addRule(rules));
          }}
          className={buttonClass("secondary", "motion-reduce:transition-none")}
        >
          {RULES_VI.add}
        </button>
        {full && (
          <p id={fullNote} data-cr-full="" className="text-sm text-fg-muted">
            {RULES_VI.full}
          </p>
        )}
      </div>
    </div>
  );
}

function RuleCard({
  index,
  rule,
  firstRef,
  onEdit,
  onRemove,
}: {
  index: number;
  rule: Rule;
  firstRef: (node: HTMLSelectElement | null) => void;
  onEdit: (patch: Partial<Rule>) => void;
  onRemove: () => void;
}): ReactElement {
  const id = useId();
  const domain = domainOf(rule);
  const text = thresholdText(rule);
  return (
    <fieldset
      data-cr-rule={index}
      className="h-full min-w-0 rounded-md border border-line bg-surface px-4 pt-1 pb-4"
    >
      <legend className="px-1 text-sm font-semibold">{RULES_VI.card(index)}</legend>
      <div className="space-y-3">
        <Field id={`${id}-metric`} label={RULES_VI.metric}>
          <select
            ref={firstRef}
            id={`${id}-metric`}
            data-cr-field="metric"
            value={rule.metric}
            onChange={(event) => onEdit({ metric: event.currentTarget.value as Rule["metric"] })}
            className={FIELD}
          >
            {METRICS.map((m) => (
              <option key={m} value={m}>
                {METRIC_VI[m].name}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${id}-kind`} label={RULES_VI.kind}>
          <select
            id={`${id}-kind`}
            data-cr-field="kind"
            value={rule.kind}
            aria-describedby={rule.kind === "so_voi_nen" ? `${id}-base` : undefined}
            onChange={(event) => onEdit({ kind: event.currentTarget.value as Rule["kind"] })}
            className={FIELD}
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_VI[k]}
              </option>
            ))}
          </select>
          {rule.kind === "so_voi_nen" && (
            <p id={`${id}-base`} className="mt-1 text-xs text-fg-muted">
              {RULES_VI.baselineNote}
            </p>
          )}
        </Field>
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={`${id}-threshold`} className="text-sm font-medium">
              {RULES_VI.threshold[rule.kind]}
            </label>
            {/* Not an <output>: that is a live region, and aria-valuetext already speaks it. */}
            <span
              aria-hidden="true"
              data-cr-value=""
              className="shrink-0 text-sm font-semibold tabular-nums"
            >
              {text}
            </span>
          </div>
          <input
            id={`${id}-threshold`}
            type="range"
            data-cr-field="threshold"
            min={domain.min}
            max={domain.max}
            step={domain.step}
            value={rule.threshold}
            aria-valuetext={text}
            onChange={(event) => onEdit({ threshold: Number(event.currentTarget.value) })}
            className="h-11 w-full cursor-pointer accent-brand"
          />
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-1">
          <Field id={`${id}-window`} label={RULES_VI.window}>
            <select
              id={`${id}-window`}
              data-cr-field="window"
              value={rule.window}
              onChange={(event) =>
                onEdit({ window: Number(event.currentTarget.value) as Rule["window"] })
              }
              className={FIELD}
            >
              {WINDOWS.map((w) => (
                <option key={w} value={w}>
                  {WINDOW_VI[w]}
                </option>
              ))}
            </select>
          </Field>
          <Field id={`${id}-hold`} label={RULES_VI.hold}>
            <select
              id={`${id}-hold`}
              data-cr-field="hold"
              value={rule.hold}
              onChange={(event) =>
                onEdit({ hold: Number(event.currentTarget.value) as Rule["hold"] })
              }
              className={FIELD}
            >
              {HOLDS.map((h) => (
                <option key={h} value={h}>
                  {HOLD_VI[h]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <button
          type="button"
          data-cr-remove={index}
          aria-label={RULES_VI.removeLabel(index)}
          onClick={onRemove}
          className={buttonClass("inline", "motion-reduce:transition-none")}
        >
          {RULES_VI.remove}
        </button>
      </div>
    </fieldset>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}
