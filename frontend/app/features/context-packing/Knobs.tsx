import { useId, type ReactElement } from "react";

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
    <div className="space-y-4">
      <fieldset className="min-w-0 vg-card px-4 pt-1 pb-3">
        <legend className="px-1 text-sm font-semibold">{KNOBS_VI.fresh}</legend>
        {FRESH.map((fresh) => (
          <Choice
            key={fresh}
            type="radio"
            name={`${id}-fresh`}
            value={fresh}
            {...FRESH_VI[fresh]}
            checked={config.fresh === fresh}
            onChange={() => onChange({ ...config, fresh })}
          />
        ))}
        <div className="mt-2 border-t border-line pt-1">
          <Choice
            type="checkbox"
            value="dedupe"
            label={KNOBS_VI.dedupe}
            note={KNOBS_VI.dedupeNote}
            checked={config.dedupe}
            onChange={(dedupe) => onChange({ ...config, dedupe })}
          />
        </div>
      </fieldset>

      <fieldset className="min-w-0 vg-card px-4 pt-1 pb-3">
        <legend className="px-1 text-sm font-semibold">{KNOBS_VI.piece}</legend>
        {PIECES.map((piece) => (
          <Choice
            key={piece}
            type="radio"
            name={`${id}-piece`}
            value={piece}
            {...PIECE_VI[piece]}
            checked={config.piece === piece}
            onChange={() => onChange({ ...config, piece })}
          />
        ))}
      </fieldset>

      <fieldset className="min-w-0 vg-card px-4 pt-1 pb-3">
        <legend className="px-1 text-sm font-semibold">{KNOBS_VI.amounts}</legend>
        <Slider
          name="take"
          label={KNOBS_VI.take}
          text={KNOBS_VI.takeUnit(config.take)}
          min={TAKE_MIN}
          max={TAKE_MAX}
          step={1}
          value={config.take}
          onChange={(take) => onChange({ ...config, take })}
        />
        <Slider
          name="reserve"
          label={KNOBS_VI.reserve}
          text={KNOBS_VI.reserveUnit(config.reserve)}
          min={RESERVE_MIN}
          max={RESERVE_MAX}
          step={RESERVE_STEP}
          value={config.reserve}
          onChange={(reserve) => onChange({ ...config, reserve })}
        />
      </fieldset>
    </div>
  );
}

function Choice({
  type,
  name,
  value,
  label,
  note,
  checked,
  onChange,
}: {
  type: "radio" | "checkbox";
  name?: string;
  value: string;
  label: string;
  note: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}): ReactElement {
  const id = useId();
  return (
    <div className="py-1 text-sm">
      <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
        <input
          type={type}
          name={name}
          data-cp-choice={value}
          aria-describedby={id}
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="size-5 shrink-0 accent-brand"
        />
        <span>{label}</span>
      </label>
      <p id={id} className="pl-8 text-fg-muted">
        {note}
      </p>
    </div>
  );
}

function Slider({
  name,
  label,
  text,
  onChange,
  ...range
}: {
  name: string;
  label: string;
  text: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}): ReactElement {
  const id = useId();
  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <span aria-hidden="true" className="shrink-0 text-sm font-semibold tabular-nums">
          {text}
        </span>
      </div>
      <input
        id={id}
        type="range"
        data-cp-slider={name}
        aria-valuetext={text}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-11 w-full cursor-pointer accent-brand"
        {...range}
      />
    </div>
  );
}
