import { useId, type ReactElement } from "react";

import { Choice, Slider, Toy } from "../ops/SimKnobs";
import {
  FRESH,
  PIECES,
  RESERVE_MAX,
  RESERVE_MIN,
  RESERVE_STEP,
  TAKE_MAX,
  TAKE_MIN,
  type PackingConfig,
} from "./config";
import { FRESH_VI, KNOBS_VI, PIECE_VI } from "./copy";

/** The knobs, in the order a request is packed: filter, cut to size, then count and leave room. */
export function Knobs({
  config,
  onChange,
}: {
  config: PackingConfig;
  onChange: (next: PackingConfig) => void;
}): ReactElement {
  const id = useId();
  return (
    <div className="mt-3 space-y-4">
      <Toy legend={KNOBS_VI.fresh}>
        {FRESH.map((fresh) => (
          <Choice
            key={fresh}
            type="radio"
            name={`${id}-fresh`}
            data-cp-choice={fresh}
            {...FRESH_VI[fresh]}
            checked={config.fresh === fresh}
            onChange={() => onChange({ ...config, fresh })}
          />
        ))}
        <div className="border-t border-line pt-1">
          <Choice
            type="checkbox"
            data-cp-choice="dedupe"
            label={KNOBS_VI.dedupe}
            note={KNOBS_VI.dedupeNote}
            checked={config.dedupe}
            onChange={(dedupe) => onChange({ ...config, dedupe })}
          />
        </div>
      </Toy>

      <Toy legend={KNOBS_VI.piece}>
        {PIECES.map((piece) => (
          <Choice
            key={piece}
            type="radio"
            name={`${id}-piece`}
            data-cp-choice={piece}
            {...PIECE_VI[piece]}
            checked={config.piece === piece}
            onChange={() => onChange({ ...config, piece })}
          />
        ))}
      </Toy>

      <Toy legend={KNOBS_VI.amounts}>
        <Slider
          data-cp-slider="take"
          label={KNOBS_VI.take}
          text={KNOBS_VI.takeUnit(config.take)}
          min={TAKE_MIN}
          max={TAKE_MAX}
          value={config.take}
          onChange={(take) => onChange({ ...config, take })}
        />
        <Slider
          data-cp-slider="reserve"
          label={KNOBS_VI.reserve}
          text={KNOBS_VI.reserveUnit(config.reserve)}
          min={RESERVE_MIN}
          max={RESERVE_MAX}
          step={RESERVE_STEP}
          value={config.reserve}
          onChange={(reserve) => onChange({ ...config, reserve })}
        />
      </Toy>
    </div>
  );
}
