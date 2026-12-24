import { useId, type ReactElement } from "react";

import { RANGES } from "./config";
import { KNOBS_VI } from "./copy";
import { BREAKER_OPEN_STEP_S, withFallback, type KnobState } from "./knobState";
import { Choice, Slider, Toy } from "./SimKnobs";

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
        <Choice
          type="checkbox"
          role="switch"
          data-ops-knob="warmup"
          label={KNOBS_VI.warmup.toggle}
          checked={value.warmup}
          onChange={(warmup) => set({ warmup })}
        />
        <p className="text-xs text-fg-muted">{KNOBS_VI.warmup.note}</p>
      </Toy>

      <Toy legend={KNOBS_VI.limit.legend}>
        <Choice
          type="checkbox"
          role="switch"
          data-ops-knob="limit-on"
          label={KNOBS_VI.limit.toggle}
          checked={value.limitOn}
          onChange={(limitOn) => set({ limitOn })}
        />
        <Slider
          data-ops-knob="limit"
          label={KNOBS_VI.limit.value}
          min={RANGES.per_user_limit.min}
          max={RANGES.per_user_limit.max}
          value={value.limit}
          text={KNOBS_VI.limit.unit(value.limit)}
          disabled={!value.limitOn}
          onChange={(limit) => set({ limit })}
        />
      </Toy>

      <Toy legend={KNOBS_VI.retry.legend}>
        <Slider
          data-ops-knob="retry-max"
          label={KNOBS_VI.retry.max}
          min={0}
          max={RANGES.retry_max.length - 1}
          value={value.retryMax}
          text={KNOBS_VI.retry.maxUnit(value.retryMax)}
          onChange={(n) => set({ retryMax: RANGES.retry_max[n] ?? 0 })}
        />
        <Slider
          data-ops-knob="backoff"
          label={KNOBS_VI.retry.backoff}
          min={0}
          max={RANGES.backoff_s.length - 1}
          value={value.backoffIndex}
          text={KNOBS_VI.secondsUnit(RANGES.backoff_s[value.backoffIndex] ?? 0)}
          onChange={(backoffIndex) => set({ backoffIndex })}
        />
        <Choice
          type="checkbox"
          role="switch"
          data-ops-knob="jitter"
          label={KNOBS_VI.retry.jitter}
          checked={value.jitter}
          onChange={(jitter) => set({ jitter })}
        />
        <Choice
          type="checkbox"
          role="switch"
          data-ops-knob="respect"
          label={KNOBS_VI.retry.respect}
          checked={value.respect}
          onChange={(respect) => set({ respect })}
        />
      </Toy>

      <Toy legend={KNOBS_VI.breaker.legend}>
        <Choice
          type="checkbox"
          role="switch"
          data-ops-knob="breaker-on"
          label={KNOBS_VI.breaker.toggle}
          checked={value.breakerOn}
          onChange={(breakerOn) => set({ breakerOn })}
        />
        <Slider
          data-ops-knob="breaker-after"
          label={KNOBS_VI.breaker.after}
          min={RANGES.breaker_after.min}
          max={RANGES.breaker_after.max}
          value={value.breakerAfter}
          text={KNOBS_VI.breaker.afterUnit(value.breakerAfter)}
          disabled={!value.breakerOn}
          onChange={(breakerAfter) => set({ breakerAfter })}
        />
        <Slider
          data-ops-knob="breaker-open"
          label={KNOBS_VI.breaker.open}
          min={RANGES.breaker_open_s.min}
          max={RANGES.breaker_open_s.max}
          step={BREAKER_OPEN_STEP_S}
          value={value.breakerOpenS}
          text={KNOBS_VI.secondsUnit(value.breakerOpenS)}
          disabled={!value.breakerOn}
          onChange={(breakerOpenS) => set({ breakerOpenS })}
        />
      </Toy>

      <Toy legend={KNOBS_VI.fallback.legend}>
        <Choice
          type="checkbox"
          role="switch"
          data-ops-knob="fallback-on"
          label={KNOBS_VI.fallback.toggle}
          checked={value.fallbackOn}
          onChange={(on) => onChange(withFallback(value, on))}
        />
        <Slider
          data-ops-knob="min-time-left"
          label={KNOBS_VI.fallback.minLeft}
          min={RANGES.min_time_left_s.min}
          max={RANGES.min_time_left_s.max}
          value={value.minTimeLeftS}
          text={KNOBS_VI.fallback.minLeftUnit(value.minTimeLeftS)}
          disabled={!value.fallbackOn}
          onChange={(minTimeLeftS) => set({ minTimeLeftS })}
        />
      </Toy>

      <Toy legend={KNOBS_VI.queue.legend}>
        <Slider
          data-ops-knob="queue"
          label={KNOBS_VI.queue.value}
          min={RANGES.queue_max_wait_s.min}
          max={RANGES.queue_max_wait_s.max}
          value={value.queueMaxWaitS}
          text={KNOBS_VI.secondsUnit(value.queueMaxWaitS)}
          disabled={!value.respect}
          aria-describedby={value.respect ? undefined : queueNote}
          onChange={(queueMaxWaitS) => set({ queueMaxWaitS })}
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
