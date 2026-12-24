/** On the button that holds a Tip. */
export const TIP_HOST = "group/tip relative";

/**
 * The name of an icon-only button, up at once under the mouse and under the keyboard's focus (a
 * native `title` waits, and never shows for the keyboard). A button's child, so the pointer can
 * move onto it without closing it. The button's own `aria-label` says the same to a screen
 * reader, so this is hidden from it; a button that is disabled has nothing to explain.
 */
export function Tip({
  hotkey,
  align = "end",
  children,
}: {
  /** The key that does the same, said after the name. */
  hotkey?: string;
  /**
   * The edge it lines up with: the button's right ("end"), or the label edge of an `inline` button
   * at the left of its column ("start"), whose own padding hangs outside that column.
   */
  align?: "start" | "end";
  children: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-tip=""
      className={`absolute bottom-full z-10 hidden pb-2 group-hover/tip:block group-focus-visible/tip:block group-disabled/tip:hidden ${
        align === "end" ? "right-0" : "left-3"
      }`}
    >
      <span className="block rounded-sm border border-line-strong bg-surface px-2 py-1 text-xs font-semibold whitespace-nowrap text-fg">
        {children}
        {hotkey && (
          <span className="font-normal text-fg-muted">
            {" · phím "}
            <kbd className="font-mono text-sm font-bold text-fg">{hotkey}</kbd>
          </span>
        )}
      </span>
    </span>
  );
}
