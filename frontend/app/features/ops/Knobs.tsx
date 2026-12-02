import { useId, type ReactElement, type ReactNode } from "react";

import { RANGES } from "./config";
import { KNOBS_VI } from "./copy";
import { BREAKER_OPEN_STEP_S, withFallback, type KnobState } from "./knobState";

/**
 * The six toys of rush-hour.md §5 as native controls: a `<input type="range">` for every slider
 * and a checkbox switch for every on/off, each with a visible label. Every change goes straight
 * to `onChange`; the page re-runs the simulation on it, so there is no run button.
 */
export function Knobs({
  value,
  onChange,
}: {
  value: KnobState;
  onChange: (next: KnobState) => void;
}): ReactElement {
  const set = (patch: Partial<KnobState>) => onChange({ ...value, ...patch });
  const queueNote = useId();
  return (
    <div data-ops-knobs="" className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Toy legend={KNOBS_VI.warmup.legend}>
        <Switch
          knob="warmup"
          label={KNOBS_VI.warmup.toggle}
          checked={value.warmup}
          onChecked={(warmup) => set({ warmup })}
        />
        <p className="text-xs text-fg-muted">{KNOBS_VI.warmup.note}</p>
      </Toy>

      <Toy legend={KNOBS_VI.limit.legend}>
        <Switch
          knob="limit-on"
          label={KNOBS_VI.limit.toggle}
          checked={value.limitOn}
          onChecked={(limitOn) => set({ limitOn })}
        />
        <Slider
          knob="limit"
          label={KNOBS_VI.limit.value}
          min={RANGES.per_user_limit.min}
          max={RANGES.per_user_limit.max}
          value={value.limit}
          text={KNOBS_VI.limit.unit(value.limit)}
          disabled={!value.limitOn}
          onValue={(limit) => set({ limit })}
        />
      </Toy>

      <Toy legend={KNOBS_VI.retry.legend}>
        <Slider
          knob="retry-max"
          label={KNOBS_VI.retry.max}
          min={0}
          max={RANGES.retry_max.length - 1}
          value={value.retryMax}
          text={KNOBS_VI.retry.maxUnit(value.retryMax)}
          onValue={(n) => set({ retryMax: RANGES.retry_max[n] ?? 0 })}
        />
        <Slider
          knob="backoff"
          label={KNOBS_VI.retry.backoff}
          min={0}
          max={RANGES.backoff_s.length - 1}
          value={value.backoffIndex}
          text={KNOBS_VI.secondsUnit(RANGES.backoff_s[value.backoffIndex] ?? 0)}
          onValue={(backoffIndex) => set({ backoffIndex })}
        />
        <Switch
          knob="jitter"
          label={KNOBS_VI.retry.jitter}
          checked={value.jitter}
          onChecked={(jitter) => set({ jitter })}
        />
        <Switch
          knob="respect"
          label={KNOBS_VI.retry.respect}
          checked={value.respect}
          onChecked={(respect) => set({ respect })}
        />
      </Toy>

      <Toy legend={KNOBS_VI.breaker.legend}>
        <Switch
          knob="breaker-on"
          label={KNOBS_VI.breaker.toggle}
          checked={value.breakerOn}
          onChecked={(breakerOn) => set({ breakerOn })}
        />
        <Slider
          knob="breaker-after"
          label={KNOBS_VI.breaker.after}
          min={RANGES.breaker_after.min}
          max={RANGES.breaker_after.max}
          value={value.breakerAfter}
          text={KNOBS_VI.breaker.afterUnit(value.breakerAfter)}
          disabled={!value.breakerOn}
          onValue={(breakerAfter) => set({ breakerAfter })}
        />
        <Slider
          knob="breaker-open"
          label={KNOBS_VI.breaker.open}
          min={RANGES.breaker_open_s.min}
          max={RANGES.breaker_open_s.max}
          step={BREAKER_OPEN_STEP_S}
          value={value.breakerOpenS}
          text={KNOBS_VI.secondsUnit(value.breakerOpenS)}
          disabled={!value.breakerOn}
          onValue={(breakerOpenS) => set({ breakerOpenS })}
        />
      </Toy>

      <Toy legend={KNOBS_VI.fallback.legend}>
        <Switch
          knob="fallback-on"
          label={KNOBS_VI.fallback.toggle}
          checked={value.fallbackOn}
          onChecked={(on) => onChange(withFallback(value, on))}
        />
        <Slider
          knob="min-time-left"
          label={KNOBS_VI.fallback.minLeft}
          min={RANGES.min_time_left_s.min}
          max={RANGES.min_time_left_s.max}
          value={value.minTimeLeftS}
          text={KNOBS_VI.fallback.minLeftUnit(value.minTimeLeftS)}
          disabled={!value.fallbackOn}
          onValue={(minTimeLeftS) => set({ minTimeLeftS })}
        />
      </Toy>

      <Toy legend={KNOBS_VI.queue.legend}>
        <Slider
          knob="queue"
          label={KNOBS_VI.queue.value}
          min={RANGES.queue_max_wait_s.min}
          max={RANGES.queue_max_wait_s.max}
          value={value.queueMaxWaitS}
          text={KNOBS_VI.secondsUnit(value.queueMaxWaitS)}
          disabled={!value.respect}
          describedBy={value.respect ? undefined : queueNote}
          onValue={(queueMaxWaitS) => set({ queueMaxWaitS })}
        />
        {/* Ruling 4: without retry-after there is no queue, so the slider would do nothing.
            Shown, disabled, with the reason, never hidden. */}
        {!value.respect && (
          <p id={queueNote} data-ops-inert="queue" className="text-xs text-fg-muted">
            {KNOBS_VI.queue.inert}
          </p>
        )}
      </Toy>
    </div>
  );
}

function Toy({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 rounded-md border border-line bg-surface px-4 pt-1 pb-3">
      <legend className="px-1 text-sm font-semibold">{legend}</legend>
      <div className="space-y-2">{children}</div>
    </fieldset>
  );
}

function Switch({
  knob,
  label,
  checked,
  onChecked,
}: {
  knob: string;
  label: string;
  checked: boolean;
  onChecked: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <input
        type="checkbox"
        role="switch"
        data-ops-knob={knob}
        checked={checked}
        onChange={(event) => onChecked(event.target.checked)}
        className="size-5 shrink-0 accent-brand"
      />
      <span>{label}</span>
    </label>
  );
}

function Slider({
  knob,
  label,
  min,
  max,
  step = 1,
  value,
  text,
  disabled = false,
  describedBy,
  onValue,
}: {
  knob: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  /** What the value means, shown beside the label and spoken as aria-valuetext. */
  text: string;
  disabled?: boolean;
  describedBy?: string | undefined;
  onValue: (value: number) => void;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label
          htmlFor={id}
          className={`text-sm font-medium ${disabled ? "text-fg-muted" : ""}`.trim()}
        >
          {label}
        </label>
        {/* Not an <output>: that is a live region, and aria-valuetext already speaks it. */}
        <span
          aria-hidden="true"
          className={`shrink-0 text-sm font-semibold tabular-nums ${disabled ? "text-fg-muted" : ""}`.trim()}
        >
          {text}
        </span>
      </div>
      <input
        id={id}
        type="range"
        data-ops-knob={knob}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={text}
        aria-describedby={describedBy}
        onChange={(event) => onValue(Number(event.target.value))}
        className="h-11 w-full cursor-pointer accent-brand disabled:cursor-not-allowed disabled:opacity-60"
      />
    </div>
  );
}
