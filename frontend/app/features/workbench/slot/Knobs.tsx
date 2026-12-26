import { useId, type ReactNode } from "react";

import { CHIP } from "~/components/ui/chip";
import { ChevronDownIcon, LockIcon } from "~/components/ui/icons";

import {
  domain,
  isLocked,
  paramNames,
  promptType,
  roundToStep,
  setParam,
  setPhrase,
  slotParams,
  type Bench,
  type Domain,
  type Env,
} from "../bench";
import { DESK_VI, fmt, fmtValue, LEVEL_COPY, TOY } from "../copy";
import { Prism } from "../Prism";
import type { BlockType, JsonValue } from "../schema";

interface KnobsProps {
  env: Env;
  bench: Bench;
  type: BlockType;
  onChange: (next: Bench) => void;
}

/** Everything an open slot lets the hand turn, then what the level holds still. */
export function Knobs({ env, bench, type, onChange }: KnobsProps) {
  const { level, blocks } = env;
  const locked = isLocked(level, type);
  const params = slotParams(env, bench, type);
  // Phễu has a knob for each of its two methods: only the one in use is on the bench.
  const unused = type === "fusion" ? (params.method === "alpha" ? "k" : "alpha") : null;
  const knobs = paramNames(blocks, type).flatMap((name) => {
    if (name === unused) return [];
    const value = params[name] ?? null;
    const d: Domain | null = locked ? { kind: "fixed", value } : domain(env, type, name);
    if (!d) return [];
    const knob = (
      <Control
        key={name}
        env={env}
        type={type}
        param={name}
        domain={d}
        value={value}
        inert={LEVEL_COPY[level.id]?.inertKnobs?.[name]}
        onValue={(next) => onChange(setParam(env, bench, type, name, next))}
      />
    );
    return [{ fixed: d.kind === "fixed", knob }];
  });
  const fixed = knobs.filter((one) => one.fixed);
  return (
    <div className="mt-3 space-y-4 empty:hidden">
      {knobs.map((one) => !one.fixed && one.knob)}
      {type === promptType(env) && !locked && <Prism env={env} bench={bench} onChange={onChange} />}
      {type === "pattern_guard" && <PhraseTray env={env} bench={bench} onChange={onChange} />}
      {type === "injection_classifier" && (
        <p data-precomputed="" className="max-w-prose text-xs text-fg-muted">
          {DESK_VI.precomputed}
        </p>
      )}
      {/* What the level holds still is worth one line, not one line per knob: the turning
          knobs are the game, the fixed ones are there for whoever wants to check. */}
      {fixed.length > 0 && (
        <details data-fixed-params={fixed.length} className="group">
          <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm text-fg-muted">
            <LockIcon className="size-3.5 shrink-0" />
            {fixed.length} thông số giữ cố định ở màn này
            <ChevronDownIcon />
          </summary>
          <div className="mt-1 space-y-2">{fixed.map((one) => one.knob)}</div>
        </details>
      )}
    </div>
  );
}

/** "Móc kéo · Số đoạn lấy về · top_k": the knob's own toy (never the slot's again), title, code. */
function ParamLabel({ env, type, param }: { env: Env; type: BlockType; param: string }) {
  const title = env.blocks[type].params.properties[param]?.title ?? param;
  const toy = TOY[type].params?.[param];
  return (
    <>
      {toy && toy !== TOY[type].name && toy !== title ? `${toy} · ${title}` : title} ·{" "}
      <code className="font-mono text-xs">{param}</code>
    </>
  );
}

function Control({
  env,
  type,
  param,
  domain: d,
  value,
  inert,
  onValue,
}: {
  env: Env;
  type: BlockType;
  param: string;
  domain: Domain;
  value: JsonValue;
  /** Why this switch does nothing at this level: it is shown dimmed and disabled. */
  inert: string | undefined;
  onValue: (value: JsonValue) => void;
}) {
  const id = useId();
  const label = <ParamLabel env={env} type={type} param={param} />;
  switch (d.kind) {
    case "fixed":
      return (
        <p data-param={param} className="flex items-start gap-2 text-sm">
          <LockIcon className="mt-0.5 size-4 shrink-0 text-fg-muted" />
          <span>
            {label}: <strong>{fmtValue(param, d.value)}</strong> · cố định ở màn này
          </span>
        </p>
      );
    case "toggle":
      return (
        <div data-param={param}>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm has-disabled:cursor-not-allowed has-disabled:text-fg-muted">
            <input
              type="checkbox"
              role="switch"
              checked={value === true}
              disabled={inert !== undefined}
              aria-describedby={inert ? `${id}-inert` : undefined}
              onChange={(event) => onValue(event.target.checked)}
              className="size-5 shrink-0 accent-brand disabled:opacity-60"
            />
            <span>{label}</span>
          </label>
          {inert && (
            <p id={`${id}-inert`} className="max-w-prose text-xs text-fg-muted">
              {inert}
            </p>
          )}
        </div>
      );
    case "choice":
      // Lược dao: the sizes are numbers in a line, so the player turns a blade over them.
      if (param === "chunk_size") {
        return (
          <Blades param={param} label={label} options={d.options} at={value} onValue={onValue} />
        );
      }
      return (
        <fieldset data-param={param}>
          <legend className="text-sm font-semibold">{label}</legend>
          <div className="mt-2 flex flex-wrap gap-1">
            {d.options.map((option) => (
              <label key={JSON.stringify(option)} className="cursor-pointer">
                <input
                  type="radio"
                  name={id}
                  checked={option === value}
                  onChange={() => onValue(option)}
                  className="peer sr-only"
                />
                <span className={CHIP}>{fmtValue(param, option)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      );
    case "range": {
      const current = typeof value === "number" ? value : d.min;
      return (
        <Slider
          param={param}
          label={label}
          text={fmtValue(param, current)}
          min={d.min}
          max={d.max}
          step={d.step}
          value={current}
          onSlide={(at) => {
            const next = roundToStep(at, d.step);
            onValue(d.integer ? Math.round(next) : next);
          }}
        >
          <p className="text-xs text-fg-muted tabular-nums">
            {fmt(d.min)}–{fmt(d.max)}
          </p>
        </Slider>
      );
    }
  }
}

/** A knob on a line: its name, its value in words, the slider, and what the line runs over. */
function Slider({
  param,
  label,
  text,
  onSlide,
  children,
  ...line
}: {
  param: string;
  label: ReactNode;
  text: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onSlide: (value: number) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div data-param={param}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm">
          {label}
        </label>
        {/* Not an <output>: that is a live region, and aria-valuetext already speaks it. */}
        <span aria-hidden="true" className="text-sm font-semibold tabular-nums">
          {text}
        </span>
      </div>
      <input
        id={id}
        type="range"
        {...line}
        aria-valuetext={text}
        onChange={(event) => onSlide(Number(event.target.value))}
        // mt-1: the focus outline (2 px + 2 px offset) must not cover the label's diacritics.
        className="mt-1 h-11 w-full cursor-pointer accent-brand disabled:cursor-not-allowed"
      />
      {children}
    </div>
  );
}

/**
 * Lược dao on L2: a slider over the sizes the level offers, so the player turns the blade and
 * the value can only land on a stop. A native range keeps the arrow keys and the value the
 * screen reader announces; the stop is the step, so no size between two stops can happen.
 */
function Blades({
  param,
  label,
  options,
  at,
  onValue,
}: {
  param: string;
  label: ReactNode;
  options: readonly JsonValue[];
  at: JsonValue;
  onValue: (value: JsonValue) => void;
}) {
  const index = Math.max(0, options.indexOf(at));
  return (
    <Slider
      param={param}
      label={label}
      text={fmtValue(param, options[index] ?? null)}
      min={0}
      max={options.length - 1}
      step={1}
      value={index}
      onSlide={(stop) => onValue(options[stop] ?? null)}
    >
      {/* The stops, so the four places the blade can land are seen before it moves. Hidden
          from the reader: aria-valuetext already speaks the one it is on. */}
      <ol aria-hidden="true" className="flex justify-between text-xs text-fg-muted tabular-nums">
        {options.map((option, stop) => (
          <li
            key={JSON.stringify(option)}
            data-blade-stop={stop === index ? "on" : ""}
            className={stop === index ? "font-semibold text-fg" : undefined}
          >
            {typeof option === "number" ? fmt(option) : fmtValue(param, option)}
          </li>
        ))}
      </ol>
    </Slider>
  );
}

/**
 * Lưới cụm từ: the level's tray of phrases, each a chip the player presses into the net (no
 * typing, no regex: watchtower.md §3.2). A pressed chip is in the net; the count says how full.
 */
function PhraseTray({ env, bench, onChange }: Omit<KnobsProps, "type">) {
  const id = useId();
  const tray = env.level.phrase_tray;
  return (
    <div data-phrase-tray="" data-param="phrases">
      <p id={id} className="text-sm font-semibold">
        {DESK_VI.tray(bench.phrases.length, tray.length)}
      </p>
      <ul aria-labelledby={id} className="mt-2 flex flex-wrap gap-1">
        {tray.map((phrase) => {
          const on = bench.phrases.includes(phrase);
          return (
            <li key={phrase}>
              <button
                type="button"
                aria-pressed={on}
                data-phrase={phrase}
                onClick={() => onChange(setPhrase(env.level, bench, phrase, !on))}
                className="inline-flex min-h-11 items-center rounded-md border-2 border-edge bg-surface px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60 aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-on-brand"
              >
                {phrase}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-1 max-w-prose text-xs text-fg-muted">{DESK_VI.match}</p>
    </div>
  );
}
