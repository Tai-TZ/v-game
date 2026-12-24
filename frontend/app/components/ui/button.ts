export type ButtonVariant = "primary" | "secondary" | "on-ink" | "quiet" | "inline" | "trailing";

// Not transition-colors: it animates outline-color too, so the focus ring faded in from the
// text colour.
// min-h-11, not h-11: a fixed height clips a label that wraps rather than growing the row around
// it. For a one-line label the rendered height is identical; a label that does wrap (a cramped
// column in the history strip, caught by an audit of B3) gets a taller button instead of
// overprinted glyphs.
const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md text-sm font-semibold transition-[color,background-color,border-color,translate] duration-150 active:translate-y-0.5 active:duration-75 motion-reduce:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0 aria-disabled:active:translate-y-0";

// Padding lives in the variant: an extra `px-3` cannot beat a base `px-5` in the generated CSS.
const variants: Record<ButtonVariant, string> = {
  primary:
    "px-5 border-2 border-b-4 border-brand-strong bg-brand text-on-brand hover:bg-brand-strong",
  secondary: "px-5 border-2 border-b-4 border-edge bg-surface text-fg hover:bg-subtle",
  "on-ink": "px-5 border-2 border-b-4 border-on-ink/60 text-on-ink hover:bg-on-ink/10",
  quiet: "px-5 text-brand hover:bg-brand-tint",
  /** Quiet, with its text on the column edge (the hover tint bleeds into the gutter). */
  inline: "-ml-3 px-3 text-brand hover:bg-brand-tint",
  /** Quiet, after a button: on a phone it can wrap onto a line of its own, and then starts it. */
  trailing: "-ml-3 px-3 text-brand hover:bg-brand-tint sm:ml-0 sm:px-5",
};

/** Class names for buttons and button-styled links, so both share one visual language. */
export function buttonClass(variant: ButtonVariant = "primary", extra = ""): string {
  return `${base} ${variants[variant]} ${extra}`.trim();
}
