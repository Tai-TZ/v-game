import { useId, type ReactElement } from "react";

import { Choice, Slider, Toy } from "../ops/SimKnobs";
import {
  FIELDS,
  KEEP_MAX,
  KEEP_MIN,
  STRATEGIES,
  TRIGGERS,
  type HistoryConfig,
  type Trigger,
} from "./config";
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
  return (
    <div className="mt-3 space-y-4">
      <Toy legend={KNOBS_VI.strategy}>
        {STRATEGIES.map((strategy) => (
          <Choice
            key={strategy}
            type="radio"
            name={`${id}-strategy`}
            data-hc-strategy={strategy}
            {...STRATEGY_VI[strategy]}
            checked={config.strategy === strategy}
            onChange={() => onChange({ ...config, strategy })}
          />
        ))}
      </Toy>

      {config.strategy !== "noi_het" && (
        <Toy legend={KNOBS_VI.trigger}>
          <div className="grid gap-x-4 min-[420px]:grid-cols-2">
            {TRIGGERS.map((trigger: Trigger) => (
              <Choice
                key={trigger}
                type="radio"
                name={`${id}-trigger`}
                data-hc-trigger={trigger}
                label={TRIGGER_VI(trigger)}
                checked={config.trigger === trigger}
                onChange={() => onChange({ ...config, trigger })}
              />
            ))}
          </div>
          <Slider
            data-hc-keep=""
            label={KNOBS_VI.keep}
            text={KNOBS_VI.keepUnit(config.keep)}
            min={KEEP_MIN}
            max={KEEP_MAX}
            value={config.keep}
            onChange={(keep) => onChange({ ...config, keep })}
          />
        </Toy>
      )}

      {config.strategy === "tom_tat" && (
        <Toy legend={KNOBS_VI.fields}>
          <div>
            {FIELDS.map((field) => (
              <Choice
                key={field}
                type="checkbox"
                data-hc-field={field}
                label={FIELD_VI[field]}
                checked={config.fields.includes(field)}
                onChange={(on) =>
                  onChange({
                    ...config,
                    fields: FIELDS.filter((f) => (f === field ? on : config.fields.includes(f))),
                  })
                }
              />
            ))}
          </div>
        </Toy>
      )}
    </div>
  );
}
