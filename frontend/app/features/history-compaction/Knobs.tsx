import { useId, type ReactElement } from "react";

import {
  FIELDS,
  KEEP_MAX,
  KEEP_MIN,
  STRATEGIES,
  TRIGGERS,
  type HistoryConfig,
  type Trigger,
} from "./config";
import type { Field } from "./content";
import { FIELD_VI, KNOBS_VI, STRATEGY_VI, TRIGGER_VI } from "./copy";

/** The knobs. The ones the strategy does not read are not shown: they would do nothing. */
export function Knobs({
  config,
  onChange,
}: {
  config: HistoryConfig;
  onChange: (next: HistoryConfig) => void;
}): ReactElement {
  const id = useId();
  const compacts = config.strategy !== "noi_het";
  const toggle = (field: Field, on: boolean) =>
    onChange({
      ...config,
      fields: FIELDS.filter((f) => (f === field ? on : config.fields.includes(f))),
    });
  return (
    <div className="space-y-4">
      <fieldset className="min-w-0 vg-card px-4 pt-1 pb-3">
        <legend className="px-1 text-sm font-semibold">{KNOBS_VI.strategy}</legend>
        {STRATEGIES.map((strategy) => (
          <div key={strategy} className="py-1 text-sm">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
              <input
                type="radio"
                name={`${id}-strategy`}
                data-hc-strategy={strategy}
                aria-describedby={`${id}-${strategy}`}
                checked={config.strategy === strategy}
                onChange={() => onChange({ ...config, strategy })}
                className="size-5 shrink-0 accent-brand"
              />
              <span>{STRATEGY_VI[strategy].label}</span>
            </label>
            <p id={`${id}-${strategy}`} className="pl-8 text-fg-muted">
              {STRATEGY_VI[strategy].note}
            </p>
          </div>
        ))}
      </fieldset>

      {compacts && (
        <fieldset className="min-w-0 vg-card px-4 pt-1 pb-3">
          <legend className="px-1 text-sm font-semibold">{KNOBS_VI.trigger}</legend>
          <div className="grid gap-x-4 min-[420px]:grid-cols-2">
            {TRIGGERS.map((trigger: Trigger) => (
              <label
                key={trigger}
                className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
              >
                <input
                  type="radio"
                  name={`${id}-trigger`}
                  data-hc-trigger={trigger}
                  checked={config.trigger === trigger}
                  onChange={() => onChange({ ...config, trigger })}
                  className="size-5 shrink-0 accent-brand"
                />
                {TRIGGER_VI(trigger)}
              </label>
            ))}
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-3">
            <label htmlFor={`${id}-keep`} className="text-sm font-medium">
              {KNOBS_VI.keep}
            </label>
            <span aria-hidden="true" className="text-sm font-semibold tabular-nums">
              {KNOBS_VI.keepUnit(config.keep)}
            </span>
          </div>
          <input
            id={`${id}-keep`}
            type="range"
            data-hc-keep=""
            min={KEEP_MIN}
            max={KEEP_MAX}
            value={config.keep}
            aria-valuetext={KNOBS_VI.keepUnit(config.keep)}
            onChange={(event) => onChange({ ...config, keep: Number(event.target.value) })}
            className="h-11 w-full cursor-pointer accent-brand"
          />
        </fieldset>
      )}

      {config.strategy === "tom_tat" && (
        <fieldset className="min-w-0 vg-card px-4 pt-1 pb-3">
          <legend className="px-1 text-sm font-semibold">{KNOBS_VI.fields}</legend>
          {FIELDS.map((field) => (
            <label key={field} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input
                type="checkbox"
                data-hc-field={field}
                checked={config.fields.includes(field)}
                onChange={(event) => toggle(field, event.target.checked)}
                className="size-5 shrink-0 accent-brand"
              />
              {FIELD_VI[field]}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
