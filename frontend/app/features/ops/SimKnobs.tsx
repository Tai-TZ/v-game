import { useId, type ComponentPropsWithoutRef, type ReactElement, type ReactNode } from "react";

/** Anything else a native control takes, its test hook (`data-*`) included. */
type Native = Omit<ComponentPropsWithoutRef<"input">, "type" | "onChange" | "className">;

/** A group of knobs: one toy of the level, named. */
export function Toy({ legend, children }: { legend: string; children: ReactNode }): ReactElement {
  return (
    <fieldset className="min-w-0 vg-card px-4 pt-1 pb-3">
      <legend className="px-1 text-sm font-semibold">{legend}</legend>
      <div className="space-y-2">{children}</div>
    </fieldset>
  );
}

/** One choice: a radio, a checkbox, or a switch (`role="switch"`), with a line on what it does. */
export function Choice({
  type,
  label,
  note,
  onChange,
  ...input
}: Native & {
  type: "radio" | "checkbox";
  checked: boolean;
  label: string;
  note?: string;
  onChange: (checked: boolean) => void;
}): ReactElement {
  const id = useId();
  return (
    <div className="text-sm">
      <label
        className={`flex min-h-11 cursor-pointer items-center gap-3 ${note ? "font-semibold" : ""}`.trimEnd()}
      >
        <input
          type={type}
          aria-describedby={note ? id : undefined}
          onChange={(event) => onChange(event.target.checked)}
          className="size-5 shrink-0 accent-brand"
          {...input}
        />
        <span>{label}</span>
      </label>
      {note && (
        <p id={id} className="pb-1 pl-8 text-fg-muted">
          {note}
        </p>
      )}
    </div>
  );
}

/** A number: its name, the value in words beside it, and the slider under both. */
export function Slider({
  label,
  text,
  disabled = false,
  onChange,
  ...input
}: Native & {
  label: string;
  /** What the value means, shown beside the label and spoken as `aria-valuetext`. */
  text: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}): ReactElement {
  const id = useId();
  const tone = disabled ? "text-fg-muted" : "";
  return (
    <div className="text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className={tone}>
          {label}
        </label>
        {/* Not an <output>: that is a live region, and aria-valuetext already speaks it. */}
        <span
          aria-hidden="true"
          data-sim-value=""
          className={`shrink-0 font-semibold tabular-nums ${tone}`.trimEnd()}
        >
          {text}
        </span>
      </div>
      <input
        id={id}
        type="range"
        disabled={disabled}
        aria-valuetext={text}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-11 w-full cursor-pointer accent-brand disabled:cursor-not-allowed disabled:opacity-60"
        {...input}
      />
    </div>
  );
}
