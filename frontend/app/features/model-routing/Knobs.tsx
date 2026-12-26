import { useId, type ReactElement } from "react";

import { Choice, Slider, Toy } from "../ops/SimKnobs";
import { ROUTERS, SURE_MAX, SURE_MIN, SURE_STEP, type RoutingConfig } from "./config";
import { ROUTER_VI, SWITCH_VI } from "./copy";

/** Who picks each task's track; and, when a model does, how sure it has to be. */
export function Knobs({
  config,
  onChange,
}: {
  config: RoutingConfig;
  onChange: (next: RoutingConfig) => void;
}): ReactElement {
  const id = useId();
  return (
    <Toy legend={SWITCH_VI.router}>
      {ROUTERS.map((router) => (
        <Choice
          key={router}
          type="radio"
          name={id}
          data-mr-choice={router}
          {...ROUTER_VI[router]}
          checked={config.router === router}
          onChange={() => onChange({ ...config, router })}
        />
      ))}
      {config.router === "model" && (
        <div className="border-t border-line pt-3">
          <Slider
            data-mr-slider="sure"
            label={SWITCH_VI.sure}
            text={SWITCH_VI.percent(config.sure)}
            min={SURE_MIN}
            max={SURE_MAX}
            step={SURE_STEP}
            value={config.sure}
            onChange={(sure) => onChange({ ...config, sure })}
          />
          <p className="text-sm text-fg-muted">{SWITCH_VI.sureNote}</p>
        </div>
      )}
    </Toy>
  );
}
