import { useEffect, useId, useRef, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";

import {
  FIELDS,
  MIN_WORDS,
  moveStation,
  PII_MODES,
  STORY_DATE,
  UPSERT_MODES,
  withStation,
  type Pipeline,
  type PiiMode,
  type Station,
  type StationKind,
  type UpsertMode,
} from "./config";
import type { Field } from "./content";
import { CONVEYOR_VI, FIELD_VI, PII_MODE_VI, STATION_VI, UPSERT_VI } from "./copy";

const SELECT = "mt-1 min-h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm";
const CHECK = "size-5 shrink-0 cursor-pointer accent-brand";

/** Which button of which station keeps focus once the move has rendered. */
interface Pending {
  kind: StationKind;
  dir: "up" | "down";
}

/**
 * The conveyor (intake-gate.md §5; design §3.8): the seven stations as an ordered list, top to
 * bottom in the order records meet them. Each is a fieldset with its on/off switch, its own knob
 * (Ô kiểm trường's fields, Cân's range, Kính PII's mode) and "Lên"/"Xuống" buttons that say which
 * station they move. Below the list, Công tắc ghi as two radios.
 *
 * A move keeps focus on the moved station's button: the same one, or the other one when the
 * station reached an end and that button is now disabled. A polite status says where it landed.
 * Every change goes to `onChange` as a whole new pipeline.
 */
export function Conveyor({
  pipeline,
  dropped,
  onChange,
}: {
  pipeline: Pipeline;
  /** Records each station dropped in the run on show, or null before a run. */
  dropped: Readonly<Partial<Record<StationKind, number>>> | null;
  onChange: (next: Pipeline) => void;
}): ReactElement {
  const buttons = useRef(new Map<string, HTMLButtonElement | null>());
  const pending = useRef<Pending | null>(null);
  const [said, setSaid] = useState("");
  const order = pipeline.order;
  const last = order.length - 1;

  useEffect(() => {
    const want = pending.current;
    pending.current = null;
    if (!want) return;
    const at = (dir: Pending["dir"]) => buttons.current.get(`${want.kind}:${dir}`);
    const first = at(want.dir);
    const target = first && !first.disabled ? first : at(want.dir === "up" ? "down" : "up");
    target?.focus();
  }, [order]);

  const move = (kind: StationKind, index: number, dir: Pending["dir"]) => {
    const to = dir === "up" ? index - 1 : index + 1;
    if (to < 0 || to > last) return;
    pending.current = { kind, dir };
    setSaid(CONVEYOR_VI.moved(STATION_VI[kind].name, to));
    onChange(moveStation(pipeline, kind, to));
  };
  const edit = (kind: StationKind, patch: Partial<Station>) =>
    onChange(withStation(pipeline, kind, patch));

  return (
    <div data-intake-conveyor="">
      <ol className="space-y-3">
        {order.map((station, index) => (
          <li key={station.kind} data-intake-station={station.kind} className="min-w-0">
            <StationCard
              station={station}
              index={index}
              first={index === 0}
              last={index === last}
              dropped={dropped ? (dropped[station.kind] ?? 0) : null}
              buttonRef={(dir, node) => {
                buttons.current.set(`${station.kind}:${dir}`, node);
              }}
              onMove={(dir) => move(station.kind, index, dir)}
              onEdit={(patch) => edit(station.kind, patch)}
            />
          </li>
        ))}
      </ol>
      <p role="status" data-intake-moved="" className="sr-only">
        {said}
      </p>
      <Upsert mode={pipeline.upsert} onChange={(upsert) => onChange({ ...pipeline, upsert })} />
    </div>
  );
}

function StationCard({
  station,
  index,
  first,
  last,
  dropped,
  buttonRef,
  onMove,
  onEdit,
}: {
  station: Station;
  index: number;
  first: boolean;
  last: boolean;
  dropped: number | null;
  buttonRef: (dir: Pending["dir"], node: HTMLButtonElement | null) => void;
  onMove: (dir: Pending["dir"]) => void;
  onEdit: (patch: Partial<Station>) => void;
}): ReactElement {
  const id = useId();
  const { name, does } = STATION_VI[station.kind];
  return (
    <fieldset
      aria-describedby={`${id}-does`}
      className={`min-w-0 rounded-md border bg-surface px-4 pt-1 pb-4 ${station.on ? "border-line-strong" : "border-line"}`}
    >
      <legend className="px-1 text-sm font-semibold">
        <span className="text-fg-muted tabular-nums">{CONVEYOR_VI.step(index)}</span>
        <span aria-hidden="true"> · </span>
        <span>{name}</span>
      </legend>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            data-intake-on={station.kind}
            checked={station.on}
            onChange={(event) => onEdit({ on: event.currentTarget.checked })}
            className={CHECK}
          />
          <span>
            {CONVEYOR_VI.on} <span className="sr-only">{name}</span>
          </span>
        </label>
        <div className="flex gap-2">
          <button
            ref={(node) => buttonRef("up", node)}
            type="button"
            data-intake-up={station.kind}
            aria-label={CONVEYOR_VI.upLabel(name)}
            disabled={first}
            onClick={() => onMove("up")}
            className={buttonClass("secondary", "motion-reduce:transition-none")}
          >
            {CONVEYOR_VI.up}
          </button>
          <button
            ref={(node) => buttonRef("down", node)}
            type="button"
            data-intake-down={station.kind}
            aria-label={CONVEYOR_VI.downLabel(name)}
            disabled={last}
            onClick={() => onMove("down")}
            className={buttonClass("secondary", "motion-reduce:transition-none")}
          >
            {CONVEYOR_VI.down}
          </button>
        </div>
      </div>
      <p id={`${id}-does`} className="mt-1 text-sm text-fg-muted">
        {does}
        {station.kind === "drop_expired" && ` ${CONVEYOR_VI.storyDate(STORY_DATE)}`}
      </p>
      <Knob station={station} onEdit={onEdit} />
      {dropped !== null && station.on && (
        <p data-intake-dropped={station.kind} className="mt-2 text-sm font-medium tabular-nums">
          {CONVEYOR_VI.dropped(dropped)}
        </p>
      )}
    </fieldset>
  );
}

/** The station's own control, when it has one. */
function Knob({
  station,
  onEdit,
}: {
  station: Station;
  onEdit: (patch: Partial<Station>) => void;
}): ReactElement | null {
  const id = useId();
  switch (station.kind) {
    case "required_fields": {
      const chosen = station.fields ?? [];
      const toggle = (field: Field, on: boolean) =>
        onEdit({ fields: FIELDS.filter((f) => (f === field ? on : chosen.includes(f))) });
      return (
        <fieldset className="mt-3 min-w-0">
          <legend className="text-sm font-medium">{CONVEYOR_VI.fields}</legend>
          <div className="mt-1 flex flex-wrap gap-x-5">
            {FIELDS.map((field) => (
              <label
                key={field}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm"
              >
                <input
                  type="checkbox"
                  data-intake-field={field}
                  checked={chosen.includes(field)}
                  onChange={(event) => toggle(field, event.currentTarget.checked)}
                  className={CHECK}
                />
                <span className="font-mono">{field}</span>
                <span className="-ml-1 text-fg-muted">({FIELD_VI[field]})</span>
              </label>
            ))}
          </div>
        </fieldset>
      );
    }
    case "min_words": {
      const min = station.min ?? 0;
      const text = CONVEYOR_VI.words(min);
      return (
        <div className="mt-3">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={`${id}-min`} className="text-sm font-medium">
              {CONVEYOR_VI.minWords}
            </label>
            {/* Not an <output>: that is a live region, and aria-valuetext already speaks it. */}
            <span
              aria-hidden="true"
              data-intake-min=""
              className="shrink-0 text-sm font-semibold tabular-nums"
            >
              {text}
            </span>
          </div>
          <input
            id={`${id}-min`}
            type="range"
            data-intake-field="min"
            min={MIN_WORDS.min}
            max={MIN_WORDS.max}
            step={MIN_WORDS.step}
            value={min}
            aria-valuetext={text}
            onChange={(event) => onEdit({ min: Number(event.currentTarget.value) })}
            className="h-11 w-full cursor-pointer accent-brand"
          />
        </div>
      );
    }
    case "pii":
      return (
        <div className="mt-3 sm:max-w-xs">
          <label htmlFor={`${id}-mode`} className="text-sm font-medium">
            {CONVEYOR_VI.piiMode}
          </label>
          <select
            id={`${id}-mode`}
            data-intake-field="mode"
            value={station.mode ?? "che"}
            onChange={(event) => onEdit({ mode: event.currentTarget.value as PiiMode })}
            className={SELECT}
          >
            {PII_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {PII_MODE_VI[mode]}
              </option>
            ))}
          </select>
        </div>
      );
    default:
      return null;
  }
}

/** Công tắc ghi: append, or overwrite by id. */
function Upsert({
  mode,
  onChange,
}: {
  mode: UpsertMode;
  onChange: (mode: UpsertMode) => void;
}): ReactElement {
  const id = useId();
  return (
    <fieldset
      data-intake-upsert=""
      className="mt-4 min-w-0 rounded-md border border-line-strong bg-surface px-4 pt-1 pb-3"
    >
      <legend className="px-1 text-sm font-semibold">{CONVEYOR_VI.upsertHeading}</legend>
      <div className="grid gap-x-6 sm:grid-cols-2">
        {UPSERT_MODES.map((m) => (
          <div key={m} className="min-w-0">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                type="radio"
                name={`${id}-upsert`}
                value={m}
                data-intake-upsert-mode={m}
                checked={mode === m}
                aria-describedby={`${id}-${m}`}
                onChange={() => onChange(m)}
                className={CHECK}
              />
              {UPSERT_VI[m]}
            </label>
            <p id={`${id}-${m}`} className="text-sm text-fg-muted">
              {CONVEYOR_VI.upsertNote[m]}
            </p>
          </div>
        ))}
      </div>
    </fieldset>
  );
}
